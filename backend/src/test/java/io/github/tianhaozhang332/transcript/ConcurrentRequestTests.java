package io.github.tianhaozhang332.transcript;

import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.*;

import io.github.tianhaozhang332.transcript.model.FinalSegment;
import io.github.tianhaozhang332.transcript.model.SemesterDto;
import io.github.tianhaozhang332.transcript.service.*;
import java.time.LocalDate;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.function.IntFunction;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

class ConcurrentRequestTests extends IntegrationTest {
  @Autowired AccountService accounts;
  @Autowired LectureService lectures;
  @Autowired SegmentService segments;
  @Autowired TransactionTemplate transactions;
  @Autowired JdbcClient jdbc;

  @Test
  void anInviteCanOnlyBeRedeemedOnce() throws Exception {
    String invite = accounts.invite("admin").code();
    var results = race(2, i -> {
      try {
        accounts.register("u-" + UUID.randomUUID(), "local-test-password", invite);
        return true;
      } catch (ResponseStatusException ex) {
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
        return false;
      }
    });
    assertEquals(1, results.stream().filter(success -> success).count());
  }

  @Test
  void concurrentRetriesAndEndsReturnIdenticalRecords() throws Exception {
    var course = createCourse("Parallel");
    var lecture = lectures.startLecture("admin", course.id(), "Duplicate delivery");
    var batch = List.of(new FinalSegment(UUID.randomUUID(), lecture.startedAt(), "Hello"));
    var submissions = race(8, i -> segments.submit("admin", lecture.id(), batch));
    assertEquals(1, submissions.stream().distinct().count());
    assertEquals(1, segments.detail("admin", lecture.id()).segments().size());
    var ends = race(8, i -> lectures.endLecture("admin", lecture.id()).endedAt());
    assertNotNull(ends.getFirst());
    assertEquals(1, ends.stream().distinct().count());
  }

  @Test
  void concurrentStartsWithOneRequestIdReturnOneLectureButIntentionalStartsAreSeparate() throws Exception {
    var course = createCourse("Intentional lectures");
    UUID requestId = UUID.randomUUID();
    var results = race(8, i -> lectures.startLecture("admin", course.id(), "Parallel", requestId));
    assertEquals(1, results.stream().distinct().count());
    var original = results.getFirst();
    var second = lectures.startLecture("admin", course.id(), "Parallel", UUID.randomUUID());
    assertNotEquals(original.id(), second.id());
    assertEquals(2, lectures.getLectures("admin", course.id()).size());
    var changed = lectures.update("admin", original.id(), "Renamed", null);
    assertEquals(changed, lectures.startLecture("admin", course.id(), "Parallel", requestId));
    var ended = lectures.endLecture("admin", original.id());
    assertEquals(ended, lectures.startLecture("admin", course.id(), "Parallel", requestId));
  }

  @Test
  void simultaneousFirstSemestersSwitchesAndDeletionsNeverLoseTheActiveSemester() throws Exception {
    String owner = "u-" + UUID.randomUUID();
    accounts.register(owner, "local-test-password", accounts.invite("admin").code());
    LocalDate start = LocalDate.of(2027, 1, 1);
    var created = race(6, i -> semesters.create(owner, "Term " + i, start.plusMonths(i)));
    assertEquals(6, semesters.list(owner).size());
    assertEquals(1, semesters.list(owner).stream().filter(SemesterDto::active).count());
    race(6, i -> semesters.update(owner, created.get(i).id(), null, null, true));
    assertEquals(1, semesters.list(owner).stream().filter(SemesterDto::active).count());
    race(5, i -> {
      semesters.delete(owner, created.get(i).id());
      return true;
    });
    var remaining = semesters.list(owner);
    assertEquals(1, remaining.size());
    assertEquals(created.getLast().id(), remaining.getFirst().id());
    assertTrue(remaining.getFirst().active());
  }

  @Test
  void simultaneousPartialChangesKeepBothFieldsAndTheOriginalEndTime() throws Exception {
    var course = createCourse("Original");
    var lecture = lectures.startLecture("admin", course.id(), "Original");
    var ended = lectures.endLecture("admin", lecture.id());
    race(2, i -> lectures.update("admin", lecture.id(), i == 0 ? "Renamed" : null, i == 1 ? true : null));
    var result = segments.detail("admin", lecture.id()).lecture();
    assertEquals("Renamed", result.title());
    assertTrue(result.archived());
    assertEquals(ended.endedAt(), result.endedAt());
    race(2, i -> courses.update("admin", course.id(), new CourseService.Change(
        null, i == 0 ? "CS 700" : null, i == 1 ? "Renamed course" : null, null, null)));
    var updated = courses.getCourses("admin").stream().filter(c -> c.id().equals(course.id())).findFirst().orElseThrow();
    assertEquals("CS 700", updated.code());
    assertEquals("Renamed course", updated.name());
  }

  @Test
  void aNewLectureAndArchivingOrDeletingItsParentsCannotBothSucceed() throws Exception {
    for (String action : List.of("archive", "delete course", "delete semester")) {
      var course = createCourse("Race");
      var result = race(2, i -> status(() -> {
        if (i == 0) {
          lectures.startLecture("admin", course.id(), "In progress");
        } else if (action.equals("archive")) {
          courses.update("admin", course.id(), new CourseService.Change(null, null, null, null, true));
        } else if (action.equals("delete course")) {
          courses.delete("admin", course.id());
        } else {
          semesters.delete("admin", course.semesterId());
        }
      }));
      if (result.getFirst() == 200) {
        assertEquals(409, result.getLast());
        assertNull(lectures.getLectures("admin", course.id()).getFirst().endedAt());
      } else {
        assertEquals(action.equals("archive") ? 400 : 404, result.getFirst());
        assertEquals(200, result.getLast());
      }
    }
  }

  @Test
  void aDeleteBetweenTheDetailQueriesCannotReturnAnEmptyTranscript() throws Exception {
    var course = createCourse("Snapshot");
    var lecture = lectures.startLecture("admin", course.id(), "Review");
    var saved = segments.submit("admin", lecture.id(), List.of(
        new FinalSegment(UUID.randomUUID(), lecture.startedAt(), "Keep the whole transcript.")));
    lectures.endLecture("admin", lecture.id());
    try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
      var reading = transactions.execute(status -> {
        // Hold just the caption read until the reader has already fetched the lecture.
        jdbc.sql("LOCK TABLE segments IN ACCESS EXCLUSIVE MODE").update();
        var result = executor.submit(() -> segments.detail("admin", lecture.id()));
        await().atMost(5, TimeUnit.SECONDS).until(() -> jdbc.sql("""
            SELECT EXISTS (SELECT 1 FROM pg_locks WHERE relation = 'segments'::regclass
              AND mode = 'AccessShareLock' AND NOT granted)
            """).query(Boolean.class).single());
        lectures.delete("admin", lecture.id());
        return result;
      });
      assertEquals(saved, reading.get(5, TimeUnit.SECONDS).segments());
      assertThrows(NoSuchElementException.class, () -> segments.detail("admin", lecture.id()));
    }
  }

  @Test
  void aBufferedSegmentAndDeletionSerializeWithoutOrphans() throws Exception {
    var course = createCourse("Buffered after end");
    var lecture = lectures.startLecture("admin", course.id(), "Ended");
    lectures.endLecture("admin", lecture.id());
    var batch = List.of(new FinalSegment(UUID.randomUUID(), lecture.startedAt(), "Buffered."));
    var result = race(2, i -> status(() -> {
      if (i == 0) segments.submit("admin", lecture.id(), batch);
      else lectures.delete("admin", lecture.id());
    }));
    assertTrue(List.of(200, 404).contains(result.getFirst()));
    assertEquals(200, result.getLast());
    assertThrows(NoSuchElementException.class, () -> segments.submit("admin", lecture.id(), batch));
  }

  private static int status(Runnable action) {
    try {
      action.run();
      return 200;
    } catch (ResponseStatusException ex) {
      return ex.getStatusCode().value();
    } catch (NoSuchElementException ex) {
      return 404;
    }
  }

  private static <T> List<T> race(int count, IntFunction<T> action) throws Exception {
    var barrier = new CyclicBarrier(count);
    try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
      var futures = IntStream.range(0, count).mapToObj(i -> executor.submit(() -> {
        barrier.await(5, TimeUnit.SECONDS);
        return action.apply(i);
      })).toList();
      var results = new java.util.ArrayList<T>();
      for (var future : futures) {
        results.add(future.get(10, TimeUnit.SECONDS));
      }
      return results;
    }
  }
}
