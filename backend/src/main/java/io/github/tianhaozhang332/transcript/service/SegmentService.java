package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.entity.LectureEntity;
import io.github.tianhaozhang332.transcript.entity.SegmentEntity;
import io.github.tianhaozhang332.transcript.model.FinalSegment;
import io.github.tianhaozhang332.transcript.model.LectureDetailDto;
import io.github.tianhaozhang332.transcript.model.SegmentDto;
import io.github.tianhaozhang332.transcript.repository.SegmentRepository;
import io.github.tianhaozhang332.transcript.repository.SentenceRepository;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class SegmentService {
  private final LectureService lectures;
  private final SegmentRepository segments;
  private final SentenceRepository sentences;
  private final ApplicationEventPublisher events;
  private final boolean translationEnabled;
  private final int maxGapSeconds;

  public SegmentService(LectureService lectures, SegmentRepository segments, SentenceRepository sentences,
      ApplicationEventPublisher events, Optional<TranslationDispatcher> dispatcher,
      @Value("${app.translation.max-fragment-gap-seconds:30}") int maxGapSeconds) {
    this.lectures = lectures;
    this.segments = segments;
    this.sentences = sentences;
    this.events = events;
    this.translationEnabled = dispatcher.isPresent();
    if (maxGapSeconds < 0) {
      throw new IllegalArgumentException("Fragment gap must not be negative");
    }
    this.maxGapSeconds = maxGapSeconds;
  }

  @Transactional
  public List<SegmentDto> submit(String owner, Long lectureId, List<FinalSegment> batch) {
    LectureEntity lecture = lectures.lockLecture(owner, lectureId);
    validateSize(batch);
    var unique = new LinkedHashMap<UUID, FinalSegment>();
    Instant latest = Instant.now().plusSeconds(60);
    for (FinalSegment raw : batch) {
      if (raw == null || raw.clientId() == null || raw.startedAt() == null) {
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "clientId and startedAt are required");
      }
      Instant start = raw.startedAt().truncatedTo(ChronoUnit.MICROS);
      if (start.isBefore(lecture.startedAt()) || start.isAfter(latest)) {
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid caption start time");
      }
      Instant end = raw.endedAt() == null ? null : raw.endedAt().truncatedTo(ChronoUnit.MICROS);
      if (end != null && (end.isBefore(start) || end.isAfter(latest))) {
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid caption end time");
      }
      FinalSegment item = new FinalSegment(raw.clientId(), start,
          Input.text(raw.textEn(), "textEn", 4000), raw.boundary(), end);
      var previous = unique.putIfAbsent(item.clientId(), item);
      if (previous != null && !previous.equals(item)) {
        throw conflict();
      }
    }

    var inserted = new HashSet<UUID>();
    for (FinalSegment item : unique.values()) {
      int added = segments.insertIfAbsent(lectureId, item.clientId(), item.startedAt(),
          item.textEn(), item.boundary().name(), item.endedAt());
      if (added == 1) {
        inserted.add(item.clientId());
      }
      // Buffered sentences may arrive after end. Unchanged retries always remain safe.
      if (added == 1 && lecture.endedAt() != null && item.startedAt().isAfter(lecture.endedAt())) {
        throw new ResponseStatusException(HttpStatus.CONFLICT, "Caption is after the end of this lecture");
      }
    }

    List<SegmentEntity> saved = segments.findSubmitted(lectureId, unique.keySet());
    if (saved.size() != unique.size()) {
      throw conflict();
    }
    for (SegmentEntity row : saved) {
      FinalSegment item = unique.get(row.clientId());
      if (!item.textEn().equals(row.textEn()) || !item.startedAt().equals(row.startedAt())
          || !item.boundary().name().equals(row.boundaryHint()) || !Objects.equals(item.endedAt(), row.endedAt())) {
        throw conflict();
      }
    }
    if (translationEnabled && !inserted.isEmpty()) {
      int count = 0;
      // findSubmitted orders by the original audio time, even for a reversed offline batch.
      for (SegmentEntity row : saved) {
        if (inserted.contains(row.clientId()) && prepare(row, false)) {
          count++;
        }
      }
      notifyWorkers(count);
      saved = segments.findSubmitted(lectureId, unique.keySet());
    }
    return toDtos(lecture, saved);
  }

  private boolean prepare(SegmentEntity row, boolean backfill) {
    String input = null;
    var previous = sentences.preceding(row.lectureId(), row.id(), row.startedAt())
        .filter(p -> !row.startedAt().isAfter(p.lastSpeechAt().plusSeconds(maxGapSeconds)));
    if (previous.isPresent() && previous.get().incomplete()) {
      var fragment = previous.get();
      String joined = SentenceBoundary.join(fragment.text(), row.textEn());
      if (joined.codePointCount(0, joined.length()) <= 4000) {
        sentences.mergeInto(row.lectureId(), fragment.id(), row.id());
        input = joined;
      }
    }
    boolean complete = SentenceBoundary.complete(input == null ? row.textEn() : input,
        FinalSegment.Boundary.valueOf(row.boundaryHint()),
        previous.filter(p -> !p.incomplete()).map(SentenceRepository.Predecessor::text).orElse(""));
    sentences.prepare(row.id(), input, complete, backfill);
    return complete;
  }

  private void notifyWorkers(int count) {
    if (count > 0) {
      events.publishEvent(new TranslationDispatcher.Queued(count));
    }
  }

  // A concurrent cascade must not leave a valid lecture header with missing captions in review or export.
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public LectureDetailDto detail(String owner, Long lectureId) {
    LectureEntity lecture = lectures.requireLecture(owner, lectureId);
    return new LectureDetailDto(lecture,
        toDtos(lecture, segments.findByLectureIdOrderByStartedAt(lectureId)));
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public List<SegmentDto> lookup(String owner, Long lectureId, List<UUID> clientIds) {
    LectureEntity lecture = lectures.requireLecture(owner, lectureId);
    validateSize(clientIds);
    if (clientIds.stream().anyMatch(Objects::isNull)) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid clientId");
    }
    return toDtos(lecture, segments.findSubmitted(lectureId, clientIds));
  }

  @Transactional
  public int enqueueUntranslated(String owner, Long lectureId) {
    lectures.lockLecture(owner, lectureId);
    if (!translationEnabled) {
      throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Translation is disabled");
    }
    int count = segments.retryFailed(lectureId);
    for (SegmentEntity row : segments.disabledForLecture(lectureId)) {
      if (prepare(row, true)) {
        count++;
      }
    }
    notifyWorkers(count);
    return count;
  }

  private static void validateSize(List<?> items) {
    if (items == null || items.isEmpty() || items.size() > 100) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Expected 1 to 100 items");
    }
  }

  private static ResponseStatusException conflict() {
    return new ResponseStatusException(HttpStatus.CONFLICT, "This clientId is already in use");
  }

  private static List<SegmentDto> toDtos(LectureEntity lecture, List<SegmentEntity> rows) {
    return rows.stream().map(row -> new SegmentDto(row, lecture)).toList();
  }
}
