package io.github.tianhaozhang332.transcript;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import io.github.tianhaozhang332.transcript.model.LectureDto;
import io.github.tianhaozhang332.transcript.service.LectureService;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@WithMockUser("reader")
@Transactional
class LectureWorkflowApiTests extends IntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired LectureService lectures;
  @Autowired ObjectMapper mapper;
  private long course;
  private long another;

  @BeforeEach
  void prepare() {
    jdbc.sql("INSERT INTO users VALUES ('reader', '', true)").update();
    var semester = semesters.create("reader", "Winter", LocalDate.of(2026, 12, 1));
    course = courses.createCourse("reader", semester.id(), "CS", "Algorithms", List.of()).id();
    another = courses.createCourse("reader", semester.id(), "MATH", "Calculus", List.of()).id();
  }

  @Test
  void ongoingIncludesBothLecturesAndArchivedPaginationSurvivesRemovalOfTheCursor() throws Exception {
    var early = archive(course, "Early");
    var middle = archive(another, "Middle");
    var last = archive(course, "Last");
    var first = lectures.startLecture("reader", course, "A");
    var second = lectures.startLecture("reader", course, "B");
    lectures.endLecture("reader", lectures.startLecture("reader", another, "Past").id());
    var hidden = createCourse("Owned by admin");
    lectures.startLecture("admin", hidden.id(), "Other");
    var ended = lectures.endLecture("admin", lectures.startLecture("admin", hidden.id(), "Private").id());
    lectures.update("admin", ended.id(), null, true);

    mvc.perform(get("/api/lectures?status=ongoing")).andExpect(status().isOk())
        .andExpect(jsonPath("$.items", hasSize(2))).andExpect(jsonPath("$.hasMore").value(false))
        .andExpect(jsonPath("$.items[0].id").value(second.id())).andExpect(jsonPath("$.items[1].id").value(first.id()));
    mvc.perform(get("/api/lectures?status=archived&limit=2")).andExpect(status().isOk())
        .andExpect(jsonPath("$.items", hasSize(2))).andExpect(jsonPath("$.hasMore").value(true))
        .andExpect(jsonPath("$.items[0].id").value(last.id())).andExpect(jsonPath("$.items[1].id").value(middle.id()));
    lectures.delete("reader", middle.id());
    mvc.perform(get("/api/lectures?status=archived&limit=2&beforeId=" + middle.id()))
        .andExpect(jsonPath("$.items", hasSize(1))).andExpect(jsonPath("$.hasMore").value(false))
        .andExpect(jsonPath("$.items[0].id").value(early.id()));
    mvc.perform(get("/api/lectures?status=archived").with(user("empty")))
        .andExpect(jsonPath("$.items", empty())).andExpect(jsonPath("$.hasMore").value(false));
  }

  @Test
  void validatesStatusAndPagination() throws Exception {
    for (var params : List.of("", "?status=before", "?status=ongoing&limit=3", "?status=ongoing&beforeId=4",
        "?status=archived&limit=0", "?status=archived&limit=101", "?status=archived&beforeId=-1")) {
      mvc.perform(get("/api/lectures" + params)).andExpect(status().isBadRequest());
    }
    mvc.perform(get("/api/lectures?status=ongoing").with(anonymous())).andExpect(status().isUnauthorized());
  }

  @Test
  void validatesStartIdAndScopesRetriesToAnOwnedCourse() throws Exception {
    String path = "/api/courses/" + course + "/lectures";
    for (var value : List.of("null", "1", "\"123\"", "\"1-2-3-4-5\"")) {
      mvc.perform(post(path).with(xsrf()).contentType(MediaType.APPLICATION_JSON)
          .content("{\"title\":\"Live\",\"requestId\":" + value + "}")).andExpect(status().isBadRequest());
    }
    var request = "{\"title\":\"Live\",\"requestId\":\"" + UUID.randomUUID() + "\"}";
    var first = mvc.perform(post(path).with(xsrf()).contentType(MediaType.APPLICATION_JSON).content(request))
        .andExpect(status().isCreated()).andExpect(jsonPath("$.requestId").doesNotExist())
        .andReturn().getResponse().getContentAsByteArray();
    var lecture = mapper.readValue(first, LectureDto.class);
    mvc.perform(post(path).with(xsrf()).contentType(MediaType.APPLICATION_JSON).content(request))
        .andExpect(status().isCreated()).andExpect(jsonPath("$.id").value(lecture.id()));
    mvc.perform(post(path).with(user("someone")).with(xsrf()).contentType(MediaType.APPLICATION_JSON).content(request))
        .andExpect(status().isNotFound());
    mvc.perform(post("/api/courses/" + another + "/lectures").with(xsrf())
        .contentType(MediaType.APPLICATION_JSON).content(request)).andExpect(status().isCreated());
    assertEquals(1, lectures.getLectures("reader", course).size());
    assertEquals(1, lectures.getLectures("reader", another).size());
  }

  @Test
  void checkAndTokenOnlyAllowOngoingOwnedTargets() throws Exception {
    var lecture = lectures.startLecture("reader", course, "Live");
    String state = "/api/lectures/" + lecture.id() + "/status";
    String token = "/api/stt/token?lectureId=" + lecture.id();
    mvc.perform(get(state)).andExpect(status().isOk()).andExpect(jsonPath("$.endedAt").isEmpty())
        .andExpect(jsonPath("$.segments").doesNotExist());
    mvc.perform(get(state).with(user("other"))).andExpect(status().isNotFound());
    mvc.perform(post(token).with(xsrf()).with(user("other"))).andExpect(status().isNotFound());
    mvc.perform(post(token).with(xsrf())).andExpect(status().isServiceUnavailable());
    lectures.endLecture("reader", lecture.id());
    mvc.perform(get(state)).andExpect(jsonPath("$.endedAt").isString());
    mvc.perform(post(token).with(xsrf())).andExpect(status().isBadRequest());
    lectures.delete("reader", lecture.id());
    mvc.perform(post(token).with(xsrf())).andExpect(status().isNotFound());
    mvc.perform(get(state)).andExpect(status().isNotFound());
  }

  @Test
  void streamedCourseTextMatchesSeparateDownloadsWithEmptyArchivedAndLongLectures() throws Exception {
    var first = archive(course, "章节一");
    var empty = archive(course, "Empty");
    var last = lectures.startLecture("reader", course, "Ongoing");
    jdbc.sql("""
        INSERT INTO segments(lecture_id, client_id, started_at, text_en, text_zh, translation_status)
        SELECT id, gen_random_uuid(), started_at + (n % 77) * interval '1 second',
               'Line ' || n, CASE WHEN n % 2 = 0 THEN '翻译' END,
               CASE WHEN n % 2 = 0 THEN 'COMPLETED' ELSE 'DISABLED' END
        FROM lectures, generate_series(1, 341) n WHERE id IN (:first, :last)
        """).param("first", first.id()).param("last", last.id()).update();
    String text = download(first) + "\n\n" + download(empty) + "\n\n" + download(last);
    String path = "/api/courses/" + course + "/export";
    mvc.perform(get(path)).andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
        .andExpect(header().string("Content-Disposition", containsString("course-" + course + ".txt")))
        .andExpect(content().string(text));
    mvc.perform(get("/api/courses/" + another + "/export")).andExpect(status().isOk()).andExpect(content().string(""));
    mvc.perform(get(path).with(user("other"))).andExpect(status().isNotFound());
    mvc.perform(get(path).with(anonymous())).andExpect(status().isUnauthorized());
    mvc.perform(get(path + "?format=srt")).andExpect(status().isBadRequest());
    mvc.perform(get("/api/lectures/999999/export?format=unsupported")).andExpect(status().isBadRequest());
  }

  private LectureDto archive(long id, String name) {
    var lecture = lectures.startLecture("reader", id, name);
    lectures.endLecture("reader", lecture.id());
    return lectures.update("reader", lecture.id(), null, true);
  }

  private String download(LectureDto lecture) throws Exception {
    return mvc.perform(get("/api/lectures/" + lecture.id() + "/export"))
        .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
  }
}
