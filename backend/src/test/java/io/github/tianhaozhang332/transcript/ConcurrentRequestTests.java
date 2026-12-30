package io.github.tianhaozhang332.transcript;

import static org.junit.jupiter.api.Assertions.*;

import io.github.tianhaozhang332.transcript.model.FinalSegment;
import io.github.tianhaozhang332.transcript.service.*;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.function.Supplier;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

class ConcurrentRequestTests extends IntegrationTest {
  @Autowired AccountService accounts;
  @Autowired CourseService courses;
  @Autowired LectureService lectures;
  @Autowired SegmentService segments;

  @Test
  void anInviteCanOnlyBeRedeemedOnce() throws Exception {
    String invite = accounts.invite("admin").code();
    var results = race(2, () -> {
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
    var course = courses.createCourse("admin", "Parallel");
    var lecture = lectures.startLecture("admin", course.id(), "Duplicate delivery");
    var batch = List.of(new FinalSegment(UUID.randomUUID(), lecture.startedAt(), "Hello"));
    var submissions = race(8, () -> segments.submit("admin", lecture.id(), batch));
    assertEquals(1, submissions.stream().distinct().count());
    assertEquals(1, segments.detail("admin", lecture.id()).segments().size());
    var ends = race(8, () -> lectures.endLecture("admin", lecture.id()).endedAt());
    assertNotNull(ends.getFirst());
    assertEquals(1, ends.stream().distinct().count());
  }

  private static <T> List<T> race(int count, Supplier<T> action) throws Exception {
    var barrier = new CyclicBarrier(count);
    try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
      var futures = IntStream.range(0, count).mapToObj(i -> executor.submit(() -> {
        barrier.await(5, TimeUnit.SECONDS);
        return action.get();
      })).toList();
      var results = new java.util.ArrayList<T>();
      for (var future : futures) {
        results.add(future.get(10, TimeUnit.SECONDS));
      }
      return results;
    }
  }
}
