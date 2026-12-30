package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.entity.LectureEntity;
import io.github.tianhaozhang332.transcript.model.LectureDto;
import io.github.tianhaozhang332.transcript.model.SegmentDto;
import io.github.tianhaozhang332.transcript.repository.LectureRepository;
import io.github.tianhaozhang332.transcript.repository.SegmentRepository;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CopyOnWriteArraySet;
import java.util.concurrent.TimeUnit;
import org.postgresql.PGConnection;
import org.postgresql.PGNotification;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** One PostgreSQL LISTEN connection per application, independent of the JDBC request pool. */
@Service
public final class CaptionStream {
  private static final Logger log = LoggerFactory.getLogger(CaptionStream.class);
  private final JdbcConnectionDetails database;
  private final LectureRepository lectures;
  private final SegmentRepository segments;
  private final CopyOnWriteArraySet<Subscription> subscribers = new CopyOnWriteArraySet<>();
  private volatile boolean connected;
  private volatile boolean stopping;
  private Thread listener;

  public CaptionStream(JdbcConnectionDetails database, LectureRepository lectures, SegmentRepository segments) {
    this.database = database;
    this.lectures = lectures;
    this.segments = segments;
  }

  @PostConstruct
  void start() {
    listener = Thread.ofPlatform().name("caption-notifications").daemon().start(this::listen);
  }

  public SseEmitter subscribe(String owner, long lectureId, HttpSession session) {
    var lecture = lectures.findOwned(lectureId, owner)
        .orElseThrow(() -> new NoSuchElementException("Lecture not found"));
    var stream = new Subscription(owner, lecture, session);
    synchronized (subscribers) {
      if (!connected || stopping) {
        throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Stream reconnecting");
      }
      if (subscribers.stream().filter(s -> s.session.getId().equals(session.getId())).count() >= 8) {
        throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Too many streams");
      }
      subscribers.add(stream);
    }
    stream.sender.start();
    return stream.emitter;
  }

  private void listen() {
    while (!stopping) {
      try (var connection = DriverManager.getConnection(database.getJdbcUrl(), database.getUsername(),
          database.getPassword()); var statement = connection.createStatement()) {
        statement.execute("LISTEN lecturelive_lectures");
        statement.execute("LISTEN lecturelive_segments");
        PGConnection postgres = connection.unwrap(PGConnection.class);
        connected = true;
        while (!stopping) {
          // Blocks on the socket. No SELECT queries until a committed change needs a subscriber.
          var changes = postgres.getNotifications(1000);
          if (changes != null && changes.length > 0 && !subscribers.isEmpty()) {
            deliver(changes);
          }
        }
      } catch (SQLException | RuntimeException failure) {
        if (!stopping) {
          log.warn("Caption notifications interrupted ({}), reconnecting", failure.getClass().getSimpleName());
        }
      } finally {
        // Events during a lost LISTEN connection cannot be replayed. Clients resync on every ready.
        disconnectAll();
      }
      if (!stopping) {
        try {
          Thread.sleep(1000);
        } catch (InterruptedException interrupted) {
          return;
        }
      }
    }
  }

  private void deliver(PGNotification[] notifications) {
    var ids = new HashMap<Long, LinkedHashSet<Long>>();
    var changedLectures = new LinkedHashSet<Long>();
    for (var notice : notifications) {
      try {
        if ("lecturelive_lectures".equals(notice.getName())) {
          changedLectures.add(Long.parseLong(notice.getParameter()));
          continue;
        }
        String[] key = notice.getParameter().split(":", 2);
        if (key.length != 2) continue;
        long lecture = Long.parseLong(key[0]);
        long segment = Long.parseLong(key[1]);
        ids.computeIfAbsent(lecture, ignored -> new LinkedHashSet<>()).add(segment);
      } catch (NumberFormatException ignored) {
        // A malformed notification cannot identify a row.
      }
    }
    for (long lectureId : changedLectures) {
      var recipients = subscribers.stream().filter(s -> s.lecture.id().equals(lectureId)).toList();
      if (recipients.isEmpty()) continue;
      var event = lectures.findOwned(lectureId, recipients.getFirst().owner)
          .map(row -> new Event("lecture", new LectureDto(row)))
          .orElseGet(() -> new Event("deleted", lectureId));
      recipients.forEach(s -> s.offer(event));
    }
    ids.forEach((lectureId, changed) -> {
      var recipients = subscribers.stream().filter(s -> s.lecture.id().equals(lectureId)).toList();
      if (recipients.isEmpty()) return;
      var lecture = recipients.getFirst().lecture;
      var batch = new ArrayList<>(changed);
      for (int from = 0; from < batch.size(); from += 100) {
        var part = batch.subList(from, Math.min(from + 100, batch.size()));
        var rows = segments.findChanged(lectureId, part).stream().map(s -> new SegmentDto(s, lecture)).toList();
        if (!rows.isEmpty()) {
          var event = new Event("segments", rows);
          recipients.forEach(s -> s.offer(event));
        }
      }
    });
  }

  private void disconnectAll() {
    synchronized (subscribers) {
      connected = false;
      subscribers.forEach(Subscription::cancel);
    }
  }

  @PreDestroy
  void stop() throws InterruptedException {
    stopping = true;
    disconnectAll();
    listener.interrupt();
    listener.join(2000);
  }

  private record Event(String name, Object data) {}

  /** Slow browsers never block a translation worker or the database listener. */
  private final class Subscription {
    private final String owner;
    private final LectureEntity lecture;
    private final HttpSession session;
    private final SseEmitter emitter = new SseEmitter(TimeUnit.MINUTES.toMillis(30));
    private final ArrayBlockingQueue<Event> waiting = new ArrayBlockingQueue<>(32);
    private final Thread sender = Thread.ofVirtual().name("caption-stream").unstarted(this::send);
    private volatile boolean closed;

    Subscription(String owner, LectureEntity lecture, HttpSession session) {
      this.owner = owner;
      this.lecture = lecture;
      this.session = session;
      emitter.onCompletion(this::cancel);
      emitter.onTimeout(this::cancel);
      emitter.onError(error -> cancel());
    }

    void offer(Event event) {
      if (!waiting.offer(event)) {
        // Reconnect for a fresh snapshot instead of losing updates silently.
        cancel();
      }
    }

    void cancel() {
      closed = true;
      subscribers.remove(this);
      if (Thread.currentThread() != sender) sender.interrupt();
    }

    void send() {
      try {
        if (!closed) {
          emitter.send(SseEmitter.event().name("ready").reconnectTime(1000).data(lecture.id()));
        }
        while (!closed) {
          var event = waiting.poll(15, TimeUnit.SECONDS);
          // Invalidated sessions throw here, including logout in a different tab.
          try {
            session.getCreationTime();
          } catch (IllegalStateException invalidated) {
            break;
          }
          if (closed) break;
          if (event == null) {
            emitter.send(SseEmitter.event().comment("keepalive"));
          } else {
            emitter.send(SseEmitter.event().name(event.name()).data(event.data()));
            if ("deleted".equals(event.name())) break;
          }
        }
      } catch (IOException | IllegalStateException disconnected) {
        // The servlet container owns async cleanup after a send error.
        return;
      } catch (InterruptedException stopped) {
        // The subscription was cancelled.
      } finally {
        cancel();
      }
      try {
        emitter.complete();
      } catch (IllegalStateException alreadyCompleted) {
        // The container can finish the async request while the sender is waking up.
      }
    }
  }
}
