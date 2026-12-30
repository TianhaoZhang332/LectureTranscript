package io.github.tianhaozhang332.transcript;

import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import io.github.tianhaozhang332.transcript.model.FinalSegment;
import io.github.tianhaozhang332.transcript.model.LectureDto;
import io.github.tianhaozhang332.transcript.repository.SegmentRepository;
import io.github.tianhaozhang332.transcript.service.LectureService;
import io.github.tianhaozhang332.transcript.service.SegmentService;
import jakarta.servlet.DispatcherType;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.support.TransactionTemplate;

class CaptionStreamApiTests extends IntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired LectureService lectures;
  @Autowired SegmentService segments;
  @Autowired SegmentRepository repository;
  @Autowired TransactionTemplate transactions;

  private LectureDto lecture;
  private String path;

  @BeforeEach
  void prepare() {
    var course = createCourse("Stream test");
    lecture = lectures.startLecture("admin", course.id(), "Live lecture");
    path = "/api/lectures/" + lecture.id() + "/events";
  }

  @Test
  void subscriptionRequiresAnAuthenticatedOwner() throws Exception {
    mvc.perform(get(path).accept(MediaType.TEXT_EVENT_STREAM)).andExpect(status().isUnauthorized());
    mvc.perform(get(path).with(user("other")).accept(MediaType.TEXT_EVENT_STREAM))
        .andExpect(status().isNotFound());
  }

  @Test
  void logoutFinishesTheOpenStreamWithoutReauthorizingOrExposingLaterChanges() throws Exception {
    var login = mvc.perform(post("/api/auth/login").with(xsrf())
            .param("username", "admin").param("password", "local-test-password"))
        .andExpect(status().isOk()).andReturn();
    var session = (MockHttpSession) login.getRequest().getSession(false);
    var open = mvc.perform(get(path).session(session).accept(MediaType.TEXT_EVENT_STREAM))
        .andExpect(request().asyncStarted()).andReturn();
    await().atMost(Duration.ofSeconds(4)).until(() -> body(open).contains("event:ready"));
    mvc.perform(post("/api/auth/logout").session(session).with(xsrf())).andExpect(status().isNoContent());
    assertTrue(session.isInvalid());
    save(lecture, "After logout.");
    open.getAsyncResult(4000);
    mvc.perform(asyncDispatch(open)).andExpect(status().isOk());
    assertFalse(body(open).contains("After logout."));
    mvc.perform(get(path)).andExpect(status().isUnauthorized());
    mvc.perform(get(path).with(request -> {
      request.setDispatcherType(DispatcherType.ASYNC);
      return request;
    })).andExpect(status().isUnauthorized());
  }

  @Test
  void streamLimitIsLocalToTheSessionAndAllTabsReceiveTheSameCommittedRow() throws Exception {
    var full = new MockHttpSession();
    var other = new MockHttpSession();
    var consumers = new ArrayList<MvcResult>();
    try {
      for (int i = 0; i < 8; i++) {
        consumers.add(subscribe(full));
      }
      mvc.perform(get(path).with(user("admin")).session(full).accept(MediaType.TEXT_EVENT_STREAM))
          .andExpect(status().isTooManyRequests());
      consumers.add(subscribe(other));
      save(lecture, "One update for all tabs.");
      await().atMost(Duration.ofSeconds(4)).until(() ->
          consumers.stream().allMatch(stream -> body(stream).contains("One update for all tabs.")));
    } finally {
      full.invalidate();
      other.invalidate();
      save(lecture, "After session expiry.");
      for (var stream : consumers) {
        stream.getAsyncResult(4000);
        assertFalse(body(stream).contains("After session expiry."));
      }
    }
  }

  private MvcResult subscribe(MockHttpSession session) throws Exception {
    return mvc.perform(get(path).with(user("admin")).session(session).accept(MediaType.TEXT_EVENT_STREAM))
        .andExpect(status().isOk()).andExpect(request().asyncStarted())
        .andExpect(header().string("X-Accel-Buffering", "no")).andReturn();
  }

  @Test
  void pushesOnlyCommittedRowsForTheSubscribedLectureAndStopsOnLogout() throws Exception {
    var session = new MockHttpSession();
    var stream = subscribe(session);
    await().atMost(Duration.ofSeconds(4)).until(() -> body(stream).contains("event:ready"));
    assertTrue(stream.getResponse().getHeader("Cache-Control").contains("no-store"));
    var other = lectures.startLecture("admin", lecture.courseId(), "Different lecture");
    save(other, "Hidden.");
    transactions.executeWithoutResult(status -> {
      save(lecture, "Rolled back.");
      status.setRollbackOnly();
    });
    var id = save(lecture, "Binary search.");
    await().atMost(Duration.ofSeconds(4)).until(() -> body(stream).contains("Binary search."));
    assertEquals(1, repository.setDemoTranslation("二分查找。", id));
    await().atMost(Duration.ofSeconds(4)).until(() -> body(stream).contains("二分查找。"));
    String data = body(stream);
    assertTrue(data.contains("event:segments"));
    assertTrue(data.contains("\"revision\":2"));
    assertTrue(data.contains("\"translationStatus\":\"COMPLETED\""));
    assertFalse(data.contains("Hidden.") || data.contains("Rolled back."));
    session.invalidate();
    save(lecture, "After logout.");
    stream.getAsyncResult(4000);
    assertFalse(body(stream).contains("After logout."));
  }

  @Test
  void committedEndAndDeletionReachBothDevicesButRolledBackChangesDoNot() throws Exception {
    var first = subscribe(new MockHttpSession());
    var second = subscribe(new MockHttpSession());
    await().atMost(Duration.ofSeconds(4)).until(() -> body(first).contains("event:ready") && body(second).contains("event:ready"));
    transactions.executeWithoutResult(status -> {
      lectures.update("admin", lecture.id(), "Rolled back", null);
      lectures.endLecture("admin", lecture.id());
      lectures.delete("admin", lecture.id());
      status.setRollbackOnly();
    });
    lectures.update("admin", lecture.id(), "Committed", null);
    await().atMost(Duration.ofSeconds(4)).until(() -> body(first).contains("Committed"));
    lectures.endLecture("admin", lecture.id());
    for (var stream : List.of(first, second)) {
      await().atMost(Duration.ofSeconds(4)).until(() -> body(stream).contains("\"endedAt\":\""));
      assertTrue(body(stream).contains("event:lecture"));
      assertFalse(body(stream).contains("Rolled back") || body(stream).contains("event:deleted"));
    }
    lectures.delete("admin", lecture.id());
    for (var stream : List.of(first, second)) {
      stream.getAsyncResult(4000);
      assertTrue(body(stream).contains("event:deleted"));
      assertTrue(body(stream).contains("data:" + lecture.id()));
    }
  }

  @Test
  void deletingASemesterNotifiesSubscribersOfCascadedLectureDeletes() throws Exception {
    lectures.endLecture("admin", lecture.id());
    var stream = subscribe(new MockHttpSession());
    var course = courses.getCourses("admin").stream()
        .filter(c -> c.id().equals(lecture.courseId())).findFirst().orElseThrow();
    semesters.delete("admin", course.semesterId());
    stream.getAsyncResult(4000);
    assertTrue(body(stream).contains("event:deleted"));
  }

  @Test
  void rejectsInvalidEndOfSpeechTimes() throws Exception {
    for (int offset : new int[]{-1, 180}) {
      var text = """
          {"segments":[{"clientId":"%s","startedAt":"%s","endedAt":"%s","textEn":"Test.","boundary":"PAUSE"}]}
          """.formatted(UUID.randomUUID(), lecture.startedAt(), lecture.startedAt().plusSeconds(offset));
      mvc.perform(post("/api/lectures/" + lecture.id() + "/segments").with(user("admin")).with(xsrf())
          .contentType(MediaType.APPLICATION_JSON).content(text)).andExpect(status().isBadRequest());
    }
    assertTrue(segments.detail("admin", lecture.id()).segments().isEmpty());
  }

  private Long save(LectureDto target, String text) {
    var caption = new FinalSegment(UUID.randomUUID(), target.startedAt(), text);
    return segments.submit("admin", target.id(), List.of(caption)).getFirst().id();
  }

  private String body(MvcResult result) {
    return new String(result.getResponse().getContentAsByteArray(), StandardCharsets.UTF_8);
  }
}
