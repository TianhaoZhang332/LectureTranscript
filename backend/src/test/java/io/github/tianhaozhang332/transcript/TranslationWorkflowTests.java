package io.github.tianhaozhang332.transcript;

import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import io.github.tianhaozhang332.transcript.model.FinalSegment;
import io.github.tianhaozhang332.transcript.model.LectureDto;
import io.github.tianhaozhang332.transcript.model.SegmentDto;
import io.github.tianhaozhang332.transcript.model.TermDto;
import io.github.tianhaozhang332.transcript.repository.SegmentRepository;
import io.github.tianhaozhang332.transcript.repository.TranslationQueue;
import io.github.tianhaozhang332.transcript.service.*;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@TestPropertySource(properties = {"app.translation.enabled=true", "app.translation.poll-ms=60000",
    "app.translation.workers=3", "app.translation.max-fragment-gap-seconds=30"})
class TranslationWorkflowTests extends IntegrationTest {
  @Autowired LectureService lectures;
  @Autowired SegmentService service;
  @Autowired GlossaryService glossary;
  @Autowired SegmentRepository repository;
  @Autowired TranslationQueue queue;
  @Autowired TranslationWorker worker;
  @Autowired TransactionTemplate transactions;
  @Autowired JdbcClient jdbc;
  @MockitoBean Translator translator;

  private LectureDto lecture;
  private FinalSegment sentence;
  private List<TermDto> terms;

  @BeforeEach
  void setup() {
    var course = createCourse("Algorithms");
    lecture = lectures.startLecture("admin", course.id(), "Graphs");
    terms = glossary.replace("admin", course.id(), List.of(new TermDto("Graph", "图")));
    sentence = new FinalSegment(UUID.randomUUID(), lecture.startedAt(), "A graph.");
  }

  @Test
  void workerOnlySeesCommittedEnglishAndDoesNotRetranslateDuplicates() throws Exception {
    when(translator.translate("Algorithms", sentence.textEn(), terms)).thenReturn("一张图");
    assertEquals("PENDING", submit().translationStatus());
    await().atMost(Duration.ofSeconds(8)).untilAsserted(() -> assertEquals("一张图", saved().textZh()));
    assertEquals("COMPLETED", submit().translationStatus());
    assertEquals(0, service.enqueueUntranslated("admin", lecture.id()));
    verify(translator, times(1)).translate("Algorithms", sentence.textEn(), terms);
  }

  // The scheduler cannot see this test's uncommitted row, so retry times can be advanced deterministically.
  @Test
  @Transactional
  void failuresBackOffStopAndCanBeRequeued() throws Exception {
    when(translator.translate("Algorithms", sentence.textEn(), terms))
        .thenThrow(new IllegalStateException()).thenReturn("", "  ", "图");
    submit();
    for (int i = 1; i <= 3; i++) {
      worker.runOnce(true);
      assertEquals(i == 3 ? "FAILED" : "PENDING", saved().translationStatus());
      assertNull(saved().textZh());
      assertEquals(sentence.textEn(), saved().textEn());
      assertTrue(queue.claim(true).isEmpty());
      if (i < 3) {
        makeDue();
      }
    }
    assertEquals(1, service.enqueueUntranslated("admin", lecture.id()));
    assertEquals(0, service.enqueueUntranslated("admin", lecture.id()));
    worker.runOnce(true);
    assertEquals("图", saved().textZh());
  }

  @Test
  @Transactional
  void aStaleLeaseCannotOverwriteAnotherWorker() {
    submit();
    var stale = queue.claim(true).orElseThrow();
    assertTrue(queue.claim(true).isEmpty());
    makeDue();
    var current = queue.claim(true).orElseThrow();
    assertNotEquals(current.lease(), stale.lease());
    assertEquals(0, queue.complete(stale, "过期"));
    queue.fail(stale);
    assertEquals(1, queue.complete(current, "图"));
    assertEquals(0, queue.complete(stale, "过期"));
    assertEquals("图", saved().textZh());
  }

  @Test
  @Transactional
  void deletingMergedCaptionsWithALeasedTranslationMakesLateResultsHarmless() {
    var rows = service.submit("admin", lecture.id(), List.of(part(0, "We want to"), part(1, "visit every vertex.")));
    assertEquals(rows.getLast().id(), rows.getFirst().translationTargetId());
    var job = queue.claim(true).orElseThrow();
    lectures.endLecture("admin", lecture.id());
    courses.delete("admin", lecture.courseId());
    assertEquals(0, queue.complete(job, "遍历所有顶点。"));
    queue.fail(job);
    assertTrue(repository.findByLectureIdOrderByStartedAt(lecture.id()).isEmpty());
    assertTrue(queue.claim(true).isEmpty());
    verifyNoInteractions(translator);
  }

  @Test
  @Transactional
  void crashedFinalAttemptBecomesFailed() {
    submit();
    for (int i = 1; i <= 3; i++) {
      assertEquals(i, queue.claim(true).orElseThrow().attempt());
      makeDue();
    }
    assertTrue(queue.claim(true).isEmpty());
    assertEquals("FAILED", saved().translationStatus());
  }

  @Test
  @Transactional
  void existingEnglishIsOnlyBackfilledOnExplicitRequest() {
    repository.insertIfAbsent(lecture.id(), sentence.clientId(), sentence.startedAt(), sentence.textEn(), "AUTO");
    assertEquals("DISABLED", submit().translationStatus());
    assertTrue(queue.claim(true).isEmpty());
    assertEquals(1, service.enqueueUntranslated("admin", lecture.id()));
    assertEquals("PENDING", saved().translationStatus());
  }

  @Test
  @Transactional
  void threeTurnsProduceOneTranslationWithoutLosingOriginalsOrChargingForRetries() throws Exception {
    var first = part(0, "If the queue is empty.");
    var second = part(3, "we need to.");
    var last = part(5, "return zero.");
    assertEquals("INCOMPLETE", send(first).translationStatus());
    assertFalse(worker.runOnce(true));
    assertEquals("INCOMPLETE", send(second).translationStatus());
    assertEquals("INCOMPLETE", send(second).translationStatus());
    assertEquals(0, service.enqueueUntranslated("admin", lecture.id()));
    assertFalse(worker.runOnce(true));
    verifyNoInteractions(translator);
    var target = send(last);
    assertEquals("PENDING", target.translationStatus());
    String input = "If the queue is empty, we need to return zero.";
    when(translator.translate("Algorithms", input, terms)).thenReturn("如果队列为空，就返回零。");
    assertTrue(worker.runOnce(true));
    assertFalse(worker.runOnce(true));
    var rows = service.submit("admin", lecture.id(), List.of(last, first, second, first));
    assertEquals(List.of("MERGED", "MERGED", "COMPLETED"),
        rows.stream().map(SegmentDto::translationStatus).toList());
    assertEquals(List.of(first.textEn(), second.textEn(), last.textEn()),
        rows.stream().map(SegmentDto::textEn).toList());
    assertEquals(List.of(0L, 3000L, 5000L), rows.stream().map(SegmentDto::offsetMs).toList());
    for (var merged : rows.subList(0, 2)) {
      assertEquals(target.id(), merged.translationTargetId());
      assertNull(merged.textZh());
    }
    assertNull(rows.getLast().translationTargetId());
    assertEquals("如果队列为空，就返回零。", rows.getLast().textZh());
    assertEquals(0, service.enqueueUntranslated("admin", lecture.id()));
    assertFalse(worker.runOnce(true));
    verify(translator).translate("Algorithms", input, terms);
    verifyNoMoreInteractions(translator);
  }

  @Test
  @Transactional
  void honorsBoundaryHintsInReversedBatchAndRejectsConflictingReplay() {
    var first = new FinalSegment(UUID.randomUUID(), lecture.startedAt(), "This is a test.",
        FinalSegment.Boundary.CONTINUE);
    var next = new FinalSegment(UUID.randomUUID(), lecture.startedAt().plusSeconds(1),
        "of the system", FinalSegment.Boundary.FINAL);
    var two = service.submit("admin", lecture.id(), List.of(next, first));
    assertEquals(two.getLast().id(), two.getFirst().translationTargetId());
    assertEquals("This is a test of the system", queue.claim(true).orElseThrow().textEn());
    assertTrue(queue.claim(true).isEmpty());
    var changed = new FinalSegment(first.clientId(), first.startedAt(), first.textEn());
    var exception = assertThrows(ResponseStatusException.class, () -> send(changed));
    assertEquals(409, exception.getStatusCode().value());
  }

  @Test
  @Transactional
  void neverMergesAcrossLectureGapsOverflowOrAnInterveningSentence() {
    var other = lectures.startLecture("admin", lecture.courseId(), "Another lecture");
    send(part(0, "We should"));
    service.submit("admin", other.id(), List.of(
        new FinalSegment(UUID.randomUUID(), other.startedAt(), "New lecture.")));
    assertEquals("New lecture.", queue.claim(true).orElseThrow().textEn());
    send(part(31, "Fresh topic."));
    assertEquals("Fresh topic.", queue.claim(true).orElseThrow().textEn());
    send(part(32, "Next topic."));
    assertEquals("Next topic.", queue.claim(true).orElseThrow().textEn());
    send(part(33, "x".repeat(3999)));
    send(part(34, "Done."));
    assertEquals("Done.", queue.claim(true).orElseThrow().textEn());
    assertTrue(queue.claim(true).isEmpty());
    assertEquals("INCOMPLETE", saved().translationStatus());
  }

  @Test
  @Transactional
  void endingDoesNotForceAnUnfinishedSentenceToBeTranslated() {
    var fragment = part(0, "The reason is that.");
    send(fragment);
    lectures.endLecture("admin", lecture.id());
    assertEquals("INCOMPLETE", send(fragment).translationStatus());
    assertEquals(0, service.enqueueUntranslated("admin", lecture.id()));
    assertFalse(worker.runOnce(true));
    verifyNoInteractions(translator);
  }

  @Test
  @Transactional
  void timedPausesUseTheLastWordAndPreserveTheSentenceOnReplay() {
    var start = lecture.startedAt();
    var prefix = new FinalSegment(UUID.randomUUID(), start, "If the queue is empty",
        FinalSegment.Boundary.PAUSE, start.plusSeconds(32));
    var incomplete = send(prefix);
    assertEquals("INCOMPLETE", incomplete.translationStatus());
    assertEquals(prefix.endedAt(), incomplete.endedAt());
    assertTrue(queue.claim(true).isEmpty());
    var rest = new FinalSegment(UUID.randomUUID(), start.plusSeconds(33), "return zero",
        FinalSegment.Boundary.PAUSE, start.plusSeconds(34));
    var target = send(rest);
    assertEquals("If the queue is empty, return zero", target.sentenceEn());
    assertEquals(target.sentenceEn(), queue.claim(true).orElseThrow().textEn());
    var merged = send(prefix);
    assertEquals("MERGED", merged.translationStatus());
    assertEquals(target.id(), merged.translationTargetId());
    assertTrue(merged.revision() > incomplete.revision());
    assertTrue(queue.claim(true).isEmpty());
    var changed = new FinalSegment(prefix.clientId(), start, prefix.textEn(), prefix.boundary(), start);
    var exception = assertThrows(ResponseStatusException.class, () -> send(changed));
    assertEquals(409, exception.getStatusCode().value());
  }

  @Test
  @Transactional
  void backfillUsesTheSameBoundariesAndLiveWorkHasPriority() {
    for (var part : List.of(part(0, "This is"), part(1, "a graph."), part(2, "We need to."))) {
      repository.insertIfAbsent(lecture.id(), part.clientId(), part.startedAt(), part.textEn(), "AUTO");
    }
    assertEquals(1, service.enqueueUntranslated("admin", lecture.id()));
    assertEquals(0, service.enqueueUntranslated("admin", lecture.id()));
    send(part(4, "visit the root."));
    assertEquals("We need to visit the root.", queue.claim(true).orElseThrow().textEn());
    assertEquals("This is a graph.", queue.claim(true).orElseThrow().textEn());
    assertTrue(queue.claim(true).isEmpty());
  }

  @Test
  void threeWorkersStartBeforeTheNextScheduledScanAndDrainTheBatch() throws Exception {
    var started = new CountDownLatch(3);
    var finish = new CountDownLatch(1);
    when(translator.translate(eq("Algorithms"), anyString(), eq(terms))).thenAnswer(call -> {
      started.countDown();
      assertTrue(finish.await(10, TimeUnit.SECONDS));
      return "已完成";
    });
    var batch = List.of(part(0, "One."), part(1, "Two."), part(2, "Three."), part(3, "Four."));
    try {
      service.submit("admin", lecture.id(), batch);
      assertTrue(started.await(4, TimeUnit.SECONDS));
      var rows = service.detail("admin", lecture.id()).segments();
      assertEquals(3, rows.stream().filter(row -> "PROCESSING".equals(row.translationStatus())).count());
      assertEquals(1, rows.stream().filter(row -> "PENDING".equals(row.translationStatus())).count());
    } finally {
      finish.countDown();
    }
    await().atMost(Duration.ofSeconds(5)).until(() -> service.detail("admin", lecture.id()).segments()
        .stream().allMatch(row -> "已完成".equals(row.textZh())));
    verify(translator, times(4)).translate(eq("Algorithms"), anyString(), eq(terms));
  }

  @Test
  void liveCaptionDoesNotWaitForSlowBackfillRequestsToFinish() throws Exception {
    var backfillsStarted = new CountDownLatch(2);
    var finish = new CountDownLatch(1);
    when(translator.translate(eq("Algorithms"), anyString(), eq(terms))).thenAnswer(call -> {
      if (call.<String>getArgument(1).startsWith("Old")) {
        backfillsStarted.countDown();
        assertTrue(finish.await(10, TimeUnit.SECONDS));
      }
      return "已完成";
    });
    for (int i = 0; i < 4; i++) {
      repository.insertIfAbsent(lecture.id(), UUID.randomUUID(), lecture.startedAt().plusSeconds(i),
          "Old example " + i + ".", "AUTO");
    }
    var live = part(5, "Live example.");
    try {
      assertEquals(4, service.enqueueUntranslated("admin", lecture.id()));
      assertTrue(backfillsStarted.await(4, TimeUnit.SECONDS));
      send(live);
      await().atMost(Duration.ofSeconds(4)).until(() -> "已完成".equals(
          service.lookup("admin", lecture.id(), List.of(live.clientId())).getFirst().textZh()));
      assertEquals(2, service.detail("admin", lecture.id()).segments().stream()
          .filter(row -> "PROCESSING".equals(row.translationStatus())).count());
    } finally {
      finish.countDown();
    }
    await().atMost(Duration.ofSeconds(5)).until(() -> service.detail("admin", lecture.id()).segments()
        .stream().allMatch(row -> "已完成".equals(row.textZh())));
    verify(translator, times(5)).translate(eq("Algorithms"), anyString(), eq(terms));
  }

  @Test
  void rollingBackTheLastTurnLeavesThePreviousFragmentIntact() {
    send(part(0, "We want to."));
    transactions.executeWithoutResult(status -> {
      assertEquals("PENDING", send(part(1, "visit every vertex.")).translationStatus());
      status.setRollbackOnly();
    });
    assertEquals(1, service.detail("admin", lecture.id()).segments().size());
    assertEquals("INCOMPLETE", saved().translationStatus());
    assertTrue(queue.claim(true).isEmpty());
    verifyNoInteractions(translator);
  }

  @Test
  void sequentialLiveDispatchDoesNotDependOnPolling() throws Exception {
    // Include validation, SQL, commit, job claim and glossary lookup. Exclude provider/network time.
    int samples = 50;
    var started = new ArrayBlockingQueue<Long>(samples);
    var timings = new ArrayList<Long>();
    when(translator.translate(eq("Algorithms"), anyString(), eq(terms))).thenAnswer(call -> {
      started.add(System.nanoTime());
      return "已翻译";
    });
    for (int i = 0; i < samples; i++) {
      var caption = part(i, "Example number " + i + ".");
      long begin = System.nanoTime();
      send(caption);
      var time = started.poll(4, TimeUnit.SECONDS);
      assertNotNull(time, "New commits should wake a worker without the 60-second rescue scan");
      timings.add(time - begin);
    }
    await().atMost(Duration.ofSeconds(5)).until(() -> service.detail("admin", lecture.id()).segments()
        .stream().allMatch(row -> "已翻译".equals(row.textZh())));
    verify(translator, times(samples)).translate(eq("Algorithms"), anyString(), eq(terms));
    timings.sort(Comparator.naturalOrder());
    System.out.printf(java.util.Locale.ROOT, "submit-to-translator (n=%d) p50=%.2fms p95=%.2fms%n",
        samples, timings.get(24) / 1e6, timings.get(47) / 1e6);
  }

  private FinalSegment part(int offset, String text) {
    return new FinalSegment(UUID.randomUUID(), lecture.startedAt().plusSeconds(offset), text);
  }

  private SegmentDto send(FinalSegment part) {
    return service.submit("admin", lecture.id(), List.of(part)).getFirst();
  }

  private SegmentDto submit() {
    return service.submit("admin", lecture.id(), List.of(sentence)).getFirst();
  }

  private SegmentDto saved() {
    return service.detail("admin", lecture.id()).segments().getFirst();
  }

  private void makeDue() {
    jdbc.sql("UPDATE segments SET translation_due_at = now() - interval '1 second' WHERE client_id = ?")
        .param(sentence.clientId()).update();
  }
}
