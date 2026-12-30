package io.github.tianhaozhang332.transcript;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import io.github.tianhaozhang332.transcript.model.FinalSegment;
import io.github.tianhaozhang332.transcript.model.LectureDto;
import io.github.tianhaozhang332.transcript.model.TermDto;
import io.github.tianhaozhang332.transcript.repository.SegmentRepository;
import io.github.tianhaozhang332.transcript.service.CourseService;
import io.github.tianhaozhang332.transcript.service.LectureService;
import io.github.tianhaozhang332.transcript.service.SegmentService;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.ObjectMapper;

@WithMockUser(username = "admin")
class TranscriptApiTests extends IntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired CourseService courses;
  @Autowired LectureService lectures;
  @Autowired SegmentService segments;
  @Autowired SegmentRepository repository;

  private LectureDto lecture;
  private String path;
  private String terms;

  @BeforeEach
  void start() {
    var course = courses.createCourse("admin", "CS 577");
    lecture = lectures.startLecture("admin", course.id(), "Greedy algorithms");
    path = "/api/lectures/" + lecture.id();
    terms = "/api/courses/" + course.id() + "/terms";
  }

  @Test
  void idempotentBatchesAreOrderedAndCanBePolledAfterReconnect() throws Exception {
    var later = sentence(14200, "Later");
    var first = sentence(230, " First ");
    submit(later, first, first).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(2)))
        .andExpect(jsonPath("$[0].textEn").value("First"))
        .andExpect(jsonPath("$[0].offsetMs").value(230))
        .andExpect(jsonPath("$[0].textZh").isEmpty())
        .andExpect(jsonPath("$[0].translationStatus").value("DISABLED"))
        .andExpect(jsonPath("$[1].offsetMs").value(14200));
    var id = segments.detail("admin", lecture.id()).segments().getFirst().id();
    submit(first).andExpect(status().isOk()).andExpect(jsonPath("$[0].id").value(id));
    mvc.perform(get(path)).andExpect(status().isOk()).andExpect(jsonPath("$.segments", hasSize(2)))
        .andExpect(jsonPath("$.lecture.title").value(lecture.title()));
    mvc.perform(get(path + "/segments").param("clientIds", later.clientId().toString()))
        .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
        .andExpect(jsonPath("$[0].clientId").value(later.clientId().toString()));
    mvc.perform(post(path + "/translations").with(xsrf())).andExpect(status().isServiceUnavailable());
  }

  @Test
  void clientIdMismatchRollsBackTheEntireBatch() throws Exception {
    var original = sentence(20, "Original");
    submit(original).andExpect(status().isOk());
    var changed = new FinalSegment(original.clientId(), original.startedAt(), "Changed");
    submit(sentence(12, "Not saved"), changed).andExpect(status().isConflict());
    submit(changed, original).andExpect(status().isConflict());
    var other = lectures.startLecture("admin", lecture.courseId(), "Other");
    var collision = new FinalSegment(original.clientId(), other.startedAt(), "Original");
    mvc.perform(submission("/api/lectures/" + other.id(), List.of(collision)))
        .andExpect(status().isConflict());
    assertEquals(0, segments.detail("admin", other.id()).segments().size());
    mvc.perform(get(path)).andExpect(jsonPath("$.segments", hasSize(1)))
        .andExpect(jsonPath("$.segments[0].textEn").value("Original"));
  }

  @Test
  void invalidBatchesAreRejected() throws Exception {
    submit().andExpect(status().isBadRequest());
    submit(sentence(-1, "before start")).andExpect(status().isBadRequest());
    submit(sentence(0, "   ")).andExpect(status().isBadRequest());
    submit(sentence(0, "a".repeat(4001))).andExpect(status().isBadRequest());
    submit(new FinalSegment(null, Instant.now(), "x")).andExpect(status().isBadRequest());
    submit(new FinalSegment(UUID.randomUUID(), null, "x")).andExpect(status().isBadRequest());
    submit(IntStream.range(0, 101).mapToObj(i -> sentence(i, "x")).toArray(FinalSegment[]::new))
        .andExpect(status().isBadRequest());
    mvc.perform(get(path + "/segments")).andExpect(status().isBadRequest());
    mvc.perform(get(path)).andExpect(jsonPath("$.segments", empty()));
  }

  @Test
  void finishAllowsBufferedSentencesAndUnchangedRetriesButNotLaterCaptions() throws Exception {
    var buffered = sentence(0, "Buffered");
    var ended = lectures.endLecture("admin", lecture.id());
    submit(buffered).andExpect(status().isOk());
    submit(buffered).andExpect(status().isOk());
    submit(new FinalSegment(UUID.randomUUID(), ended.endedAt().plusMillis(1), "After"))
        .andExpect(status().isConflict());
    mvc.perform(get(path)).andExpect(jsonPath("$.segments", hasSize(1)));
  }

  @Test
  void englishStemmingChineseSubstringLiteralWildcardsAndPaging() throws Exception {
    var saved = segments.submit("admin", lecture.id(), List.of(
        sentence(0, "We're scheduling activities"), sentence(100, "Schedule 50% of them")));
    repository.setDemoTranslation("调度算法是什么", saved.getFirst().id());
    mvc.perform(search("scheduled").param("limit", "1"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.items", hasSize(1)))
        .andExpect(jsonPath("$.items[0].lectureTitle").value(lecture.title()))
        .andExpect(jsonPath("$.items[0].segment.offsetMs").value(0))
        .andExpect(jsonPath("$.hasMore").value(true));
    mvc.perform(search("scheduled").param("limit", "1").param("offset", "1"))
        .andExpect(jsonPath("$.items[0].segment.offsetMs").value(100))
        .andExpect(jsonPath("$.hasMore").value(false));
    mvc.perform(search("算法")).andExpect(jsonPath("$.items", hasSize(1)));
    mvc.perform(search("%")).andExpect(jsonPath("$.items", hasSize(1)));
    mvc.perform(search("_")).andExpect(jsonPath("$.items", empty()));
    mvc.perform(search("Schedule").param("courseId", "-1")).andExpect(jsonPath("$.items", empty()));
    mvc.perform(search(" ")).andExpect(status().isBadRequest());
    mvc.perform(search("test").param("limit", "101")).andExpect(status().isBadRequest());
    mvc.perform(search("test").param("offset", "-1")).andExpect(status().isBadRequest());
  }

  @Test
  void glossaryIsAtomicBoundedAndClearable() throws Exception {
    replace(List.of(new TermDto(" Greedy ", " 贪心 "), new TermDto("DP", null)))
        .andExpect(status().isOk()).andExpect(jsonPath("$[0].textEn").value("Greedy"))
        .andExpect(jsonPath("$[0].textZh").value("贪心"));
    replace(List.of(new TermDto("a", null), new TermDto("A", null))).andExpect(status().isBadRequest());
    replace(List.of(new TermDto("a".repeat(51), null))).andExpect(status().isBadRequest());
    replace(List.of(new TermDto("x", "字".repeat(51)))).andExpect(status().isBadRequest());
    var many = IntStream.range(0, 101).mapToObj(i -> new TermDto("term" + i, null)).toList();
    replace(many).andExpect(status().isBadRequest());
    mvc.perform(get(terms)).andExpect(jsonPath("$", hasSize(2)));
    replace(many.subList(0, 100)).andExpect(status().isOk());
    mvc.perform(get(terms)).andExpect(jsonPath("$", hasSize(100)));
    replace(List.of()).andExpect(status().isOk());
    mvc.perform(get(terms)).andExpect(jsonPath("$", empty()));
  }

  @Test
  void ownerScopeIncludesReadWriteSearchTermsExportAndEnd() throws Exception {
    var item = sentence(0, "Private material");
    submit(item).andExpect(status().isOk());
    var outsider = user("someoneelse").roles("ADMIN");
    mvc.perform(get("/api/courses").with(outsider)).andExpect(jsonPath("$", empty()));
    mvc.perform(get("/api/courses/{id}/lectures", lecture.courseId()).with(outsider))
        .andExpect(status().isNotFound());
    mvc.perform(post("/api/courses/{id}/lectures", lecture.courseId()).with(outsider).with(xsrf())
        .contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"X\"}")).andExpect(status().isNotFound());
    mvc.perform(get(path).with(outsider)).andExpect(status().isNotFound());
    mvc.perform(get(path + "/export").with(outsider)).andExpect(status().isNotFound());
    mvc.perform(get(path + "/segments").param("clientIds", item.clientId().toString()).with(outsider))
        .andExpect(status().isNotFound());
    mvc.perform(submission(path, List.of(item)).with(outsider)).andExpect(status().isNotFound());
    mvc.perform(post(path + "/translations").with(outsider).with(xsrf())).andExpect(status().isNotFound());
    mvc.perform(get(terms).with(outsider)).andExpect(status().isNotFound());
    mvc.perform(put(terms).with(outsider).with(xsrf()).contentType(MediaType.APPLICATION_JSON).content("[]"))
        .andExpect(status().isNotFound());
    mvc.perform(get("/api/search").param("q", "Private").with(outsider))
        .andExpect(status().isOk()).andExpect(jsonPath("$.items", empty()));
    mvc.perform(post(path + "/end").with(outsider).with(xsrf())).andExpect(status().isNotFound());
    assertNull(lectures.requireLecture("admin", lecture.id()).endedAt());
  }

  @Test
  void exportsAreAttachmentsWithRelativeTimesAndOptionalTranslations() throws Exception {
    var saved = segments.submit("admin", lecture.id(), List.of(sentence(1200, "One"), sentence(2000, "Two")));
    repository.setDemoTranslation("一", saved.getFirst().id());
    mvc.perform(get(path + "/export")).andExpect(status().isOk())
        .andExpect(header().string("Content-Disposition", containsString("attachment")))
        .andExpect(content().string(containsString("[00:00:01.200] One\n一")));
    mvc.perform(get(path + "/export").param("format", "srt"))
        .andExpect(content().string(containsString("00:00:01,200 --> 00:00:02,000\r\nOne\r\n一")));
    mvc.perform(get(path + "/export").param("format", "json")).andExpect(jsonPath("$.segments", hasSize(2)));
    mvc.perform(get(path + "/export").param("format", "pdf")).andExpect(status().isBadRequest());
  }

  private ResultActions replace(List<TermDto> list) throws Exception {
    return mvc.perform(put(terms).with(xsrf()).contentType(MediaType.APPLICATION_JSON)
        .content(mapper.writeValueAsString(list)));
  }

  private MockHttpServletRequestBuilder search(String query) {
    return get("/api/search").param("q", query).param("lectureId", lecture.id().toString());
  }

  private FinalSegment sentence(long offset, String text) {
    return new FinalSegment(UUID.randomUUID(), lecture.startedAt().plusMillis(offset), text);
  }

  private MockHttpServletRequestBuilder submission(String base, List<FinalSegment> batch) {
    return post(base + "/segments").with(xsrf()).contentType(MediaType.APPLICATION_JSON)
        .content(mapper.writeValueAsString(Map.of("segments", batch)));
  }

  private ResultActions submit(FinalSegment... items) throws Exception {
    return mvc.perform(submission(path, List.of(items)));
  }
}
