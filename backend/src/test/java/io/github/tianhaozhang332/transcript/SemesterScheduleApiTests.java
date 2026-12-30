package io.github.tianhaozhang332.transcript;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@WithMockUser("student")
@Transactional
class SemesterScheduleApiTests extends IntegrationTest {
  private static final String SEMESTERS = "/api/semesters";
  private static final String COURSES = "/api/courses";
  private static final String LECTURES = "/api/lectures";
  private static final List<?> TIMES = List.of(
      Map.of("day", 1, "start", "09:30", "end", "10:20"),
      Map.of("day", 1, "start", "15:00", "end", "16:15"),
      Map.of("day", 7, "start", "00:00", "end", "23:59"));

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired JdbcClient jdbc;

  @BeforeEach
  void users() {
    jdbc.sql("INSERT INTO users VALUES ('student', '', false), ('other', '', false)").update();
  }

  @Test
  void firstSemesterSwitchEditAndDeleteKeepExactlyOneActiveSemester() throws Exception {
    mvc.perform(get(SEMESTERS)).andExpect(status().isOk()).andExpect(jsonPath("$", empty()));
    long first = semester("2027-01-19");
    long latest = semester("2027-09-01");
    long third = semester("2027-06-01");
    assertActive(third);
    send(patch(SEMESTERS + "/" + first), Map.of("name", "  春季 ", "startDate", "2027-01-20"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("春季"))
        .andExpect(jsonPath("$.active").value(false));
    send(patch(SEMESTERS + "/" + first), Map.of("active", true))
        .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("春季"))
        .andExpect(jsonPath("$.startDate").value("2027-01-20"));
    assertActive(first);
    remove(SEMESTERS + "/" + third);
    assertActive(first);
    remove(SEMESTERS + "/" + first);
    assertActive(latest);
    remove(SEMESTERS + "/" + latest);
    mvc.perform(get(SEMESTERS)).andExpect(jsonPath("$", empty()));
  }

  @Test
  void activeDeletionUsesStartDateThenIdInsteadOfInsertionOrder() throws Exception {
    semester("2027-09-01");
    long latest = semester("2027-09-01");
    semester("2027-01-19");
    long active = semester("2026-06-01");
    remove(SEMESTERS + "/" + active);
    assertActive(latest);
  }

  @Test
  void courseMovesAndPartialPatchesPreserveUnspecifiedFieldsAndReplaceTheWholeSchedule() throws Exception {
    long old = semester("2027-01-19");
    long id = course(old);
    long other = course(old);
    long destination = semester("2027-06-01");
    String path = COURSES + "/" + id;
    send(patch(path), Map.of("name", "  Graphs  ", "semesterId", destination))
        .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Graphs"))
        .andExpect(jsonPath("$.code").value("CS 577")).andExpect(jsonPath("$.semesterId").value(destination))
        .andExpect(jsonPath("$.meetings[0].start").value("09:30"));
    send(patch(path), Map.of("code", " CS 700 ", "meetings", TIMES.subList(1, 2)))
        .andExpect(status().isOk()).andExpect(jsonPath("$.meetings", hasSize(1)));
    mvc.perform(get(COURSES)).andExpect(jsonPath("$", hasSize(2)))
        .andExpect(jsonPath("$[0].id").value(other)).andExpect(jsonPath("$[0].meetings", hasSize(3)))
        .andExpect(jsonPath("$[0].meetings[0].start").value("09:30"))
        .andExpect(jsonPath("$[0].meetings[1].start").value("15:00"))
        .andExpect(jsonPath("$[0].meetings[2].end").value("23:59"))
        .andExpect(jsonPath("$[1].code").value("CS 700"))
        .andExpect(jsonPath("$[1].meetings[0].end").value("16:15"));
    send(patch(path), Map.of("meetings", List.of())).andExpect(status().isOk());
    remove(SEMESTERS + "/" + old);
    mvc.perform(get(COURSES)).andExpect(jsonPath("$", hasSize(1)))
        .andExpect(jsonPath("$[0].id").value(id)).andExpect(jsonPath("$[0].meetings", empty()));
  }

  @Test
  void unfinishedLecturesBlockArchivingAndDeletionButAllowRenaming() throws Exception {
    long semester = semester("2027-01-19");
    long course = course(semester);
    String path = COURSES + "/" + course;
    String lecture = LECTURES + "/" + start(course).get("id").longValue();
    send(patch(lecture), Map.of("title", "  New title  ")).andExpect(status().isOk())
        .andExpect(jsonPath("$.title").value("New title")).andExpect(jsonPath("$.archived").value(false));
    send(patch(lecture), Map.of("archived", true, "title", "Rejected")).andExpect(status().isConflict());
    send(patch(path), Map.of("archived", true, "meetings", List.of())).andExpect(status().isConflict());
    for (String resource : List.of(lecture, path, SEMESTERS + "/" + semester)) {
      mvc.perform(delete(resource).with(xsrf())).andExpect(status().isConflict());
    }
    assertActive(semester);
    mvc.perform(get(COURSES)).andExpect(jsonPath("$[0].archived").value(false))
        .andExpect(jsonPath("$[0].meetings", hasSize(3)));
    mvc.perform(get(lecture)).andExpect(jsonPath("$.lecture.title").value("New title"))
        .andExpect(jsonPath("$.lecture.archived").value(false));
  }

  @Test
  void archivedItemsRemainReadableAndSearchableAndCanBeRestoredIndependently() throws Exception {
    long course = course(semester("2027-01-19"));
    String path = COURSES + "/" + course;
    var first = start(course);
    String lecture = LECTURES + "/" + first.get("id").longValue();
    send(post(lecture + "/segments"), caption(first)).andExpect(status().isOk());
    mvc.perform(post(lecture + "/end").with(xsrf())).andExpect(status().isOk());
    send(patch(lecture), Map.of("archived", true)).andExpect(status().isOk())
        .andExpect(jsonPath("$.archived").value(true)).andExpect(jsonPath("$.endedAt").isString());
    String second = LECTURES + "/" + start(course).get("id").longValue();
    mvc.perform(post(second + "/end").with(xsrf())).andExpect(status().isOk());
    send(patch(path), Map.of("archived", true)).andExpect(status().isOk());
    mvc.perform(get(COURSES)).andExpect(jsonPath("$[0].archived").value(true));
    mvc.perform(get(path + "/lectures")).andExpect(jsonPath("$", hasSize(2)))
        .andExpect(jsonPath("$[0].archived").value(false)).andExpect(jsonPath("$[1].archived").value(true));
    mvc.perform(get(lecture)).andExpect(jsonPath("$.lecture.archived").value(true));
    mvc.perform(get(lecture + "/export")).andExpect(content().string(containsString("Shortest paths")));
    mvc.perform(get("/api/search").param("q", "Shortest")).andExpect(jsonPath("$.items", hasSize(1)));
    send(post(path + "/lectures"), Map.of("title", "Blocked")).andExpect(status().isBadRequest());
    send(patch(path), Map.of("archived", false)).andExpect(status().isOk());
    mvc.perform(get(lecture)).andExpect(jsonPath("$.lecture.archived").value(true));
    send(patch(lecture), Map.of("archived", false)).andExpect(jsonPath("$.archived").value(false));
    start(course);
  }

  @Test
  void deletingAtEachLevelCascadesOnlyToItsDescendantsAndLateSubmissionsGet404() throws Exception {
    long semester = semester("2027-01-19");
    long first = course(semester);
    long second = course(semester);
    var lecture = start(first);
    String path = LECTURES + "/" + lecture.get("id").longValue();
    var batch = caption(lecture);
    send(post(path + "/segments"), batch).andExpect(status().isOk());
    mvc.perform(post(path + "/end").with(xsrf())).andExpect(status().isOk());
    remove(path);
    send(post(path + "/segments"), batch).andExpect(status().isNotFound());
    mvc.perform(get(path + "/export")).andExpect(status().isNotFound());
    mvc.perform(get(COURSES + "/" + first + "/lectures")).andExpect(jsonPath("$", empty()));

    for (long id : List.of(first, second)) {
      send(put(COURSES + "/" + id + "/terms"), List.of(Map.of("textEn", "Graph"))).andExpect(status().isOk());
      var item = start(id);
      String target = LECTURES + "/" + item.get("id").longValue();
      send(post(target + "/segments"), caption(item)).andExpect(status().isOk());
      mvc.perform(post(target + "/end").with(xsrf())).andExpect(status().isOk());
    }
    remove(COURSES + "/" + first);
    assertNoChildren(first);
    mvc.perform(get("/api/search").param("q", "Shortest")).andExpect(jsonPath("$.items", hasSize(1)))
        .andExpect(jsonPath("$.items[0].courseId").value(second));
    mvc.perform(get(COURSES + "/" + second + "/terms")).andExpect(jsonPath("$", hasSize(1)));
    send(patch(COURSES + "/" + second), Map.of("archived", true)).andExpect(status().isOk());
    remove(SEMESTERS + "/" + semester);
    assertNoChildren(second);
    mvc.perform(get(COURSES)).andExpect(jsonPath("$", empty()));
    mvc.perform(get("/api/search").param("q", "Shortest")).andExpect(jsonPath("$.items", empty()));
  }

  @Test
  void evenAdministratorsCannotMutateAnotherOwnersResourcesOrMoveCoursesAcrossOwners() throws Exception {
    long semester = semester("2027-01-19");
    long course = course(semester);
    long lecture = start(course).get("id").longValue();
    var outsider = user("other").roles("ADMIN");
    var foreign = semesters.create("other", "Foreign", LocalDate.of(2027, 9, 1));
    mvc.perform(get(SEMESTERS).with(outsider)).andExpect(jsonPath("$", hasSize(1)))
        .andExpect(jsonPath("$[0].id").value(foreign.id()));
    mvc.perform(get(COURSES).with(outsider)).andExpect(jsonPath("$", empty()));
    send(post(COURSES).with(outsider), courseBody(semester)).andExpect(status().isNotFound());
    send(patch(COURSES + "/" + course), Map.of("semesterId", foreign.id())).andExpect(status().isNotFound());
    send(patch(SEMESTERS + "/" + semester).with(outsider), Map.of("active", true)).andExpect(status().isNotFound());
    send(patch(COURSES + "/" + course).with(outsider), Map.of("archived", true)).andExpect(status().isNotFound());
    send(patch(LECTURES + "/" + lecture).with(outsider), Map.of("title", "No")).andExpect(status().isNotFound());
    for (String path : List.of(SEMESTERS + "/" + semester, COURSES + "/" + course, LECTURES + "/" + lecture)) {
      mvc.perform(delete(path).with(outsider).with(xsrf())).andExpect(status().isNotFound());
    }
    assertActive(semester);
    mvc.perform(get(COURSES)).andExpect(jsonPath("$[0].semesterId").value(semester));
    mvc.perform(get(LECTURES + "/" + lecture)).andExpect(jsonPath("$.lecture.title").value("Week1.1"));
  }

  @Test
  void newRoutesRequireACurrentSessionAndCsrf() throws Exception {
    mvc.perform(get(SEMESTERS).with(anonymous())).andExpect(status().isUnauthorized());
    mvc.perform(post(SEMESTERS).with(anonymous()).with(xsrf())).andExpect(status().isUnauthorized());
    mvc.perform(post(SEMESTERS)).andExpect(status().isForbidden());
    for (String path : List.of(SEMESTERS + "/1", COURSES + "/1", LECTURES + "/1")) {
      mvc.perform(patch(path)).andExpect(status().isForbidden());
      mvc.perform(delete(path)).andExpect(status().isForbidden());
      mvc.perform(delete(path).with(anonymous()).with(xsrf())).andExpect(status().isUnauthorized());
    }
  }

  private Map<String, ?> caption(JsonNode lecture) {
    return Map.of("segments", List.of(Map.of("clientId", UUID.randomUUID(),
        "startedAt", lecture.get("startedAt").stringValue(), "textEn", "Shortest paths")));
  }

  private void assertNoChildren(long id) {
    assertEquals(0, jdbc.sql("""
        SELECT (SELECT count(*) FROM course_terms WHERE course_id = :id)
             + (SELECT count(*) FROM course_meetings WHERE course_id = :id)
             + (SELECT count(*) FROM lectures WHERE course_id = :id)
        """).param("id", id).query(Integer.class).single());
  }

  @Test
  void invalidDatesTextTypesAndExplicitNullsAreNotTreatedAsOmissions() throws Exception {
    for (String date : List.of("2027-02-29", "2027-9-1", "2027-09-01T00:00Z", "0000-01-01")) {
      send(post(SEMESTERS), Map.of("name", "Fall", "startDate", date)).andExpect(status().isBadRequest());
    }
    long semester = semester("2028-02-29");
    long course = course(semester);
    String lecture = LECTURES + "/" + start(course).get("id").longValue();
    for (String json : List.of("{\"active\":false}", "{\"active\":\"true\"}", "{\"name\":null}",
        "{\"startDate\":null}", "{\"name\":\"  \"}", "{\"active\":null}", "{\"owner\":\"other\"}")) {
      invalidPatch(SEMESTERS + "/" + semester, json);
    }
    send(patch(SEMESTERS + "/" + semester), Map.of("name", "字".repeat(51))).andExpect(status().isBadRequest());
    send(post(COURSES), Map.of("name", "Incomplete")).andExpect(status().isBadRequest());
    for (String json : List.of("{\"semesterId\":null}", "{\"semesterId\":1.5}", "{\"code\":\"  \"}",
        "{\"name\":false}", "{\"meetings\":null}", "{\"archived\":0}", "{\"archived\":null}")) {
      invalidPatch(COURSES + "/" + course, json);
    }
    send(patch(COURSES + "/" + course), Map.of("code", "x".repeat(31))).andExpect(status().isBadRequest());
    send(patch(COURSES + "/" + course), Map.of("name", "x".repeat(201))).andExpect(status().isBadRequest());
    send(patch(lecture), Map.of("title", "x".repeat(201))).andExpect(status().isBadRequest());
    send(patch(lecture), Map.of("title", "   ")).andExpect(status().isBadRequest());
    invalidPatch(lecture, "{\"archived\":null}");
    invalidPatch(lecture, "{\"title\":null}");
    assertActive(semester);
  }

  @Test
  void textLimitsCountUnicodeCharactersAfterTrimming() throws Exception {
    long semester = semester("2027-01-01");
    String symbol = "📚";
    send(patch(SEMESTERS + "/" + semester), Map.of("name", "  " + symbol.repeat(50) + "  "))
        .andExpect(status().isOk()).andExpect(jsonPath("$.name").value(symbol.repeat(50)));
    long course = course(semester);
    send(patch(COURSES + "/" + course), Map.of("code", symbol.repeat(30), "name", symbol.repeat(200)))
        .andExpect(status().isOk()).andExpect(jsonPath("$.code").value(symbol.repeat(30)));
    send(patch(COURSES + "/" + course), Map.of("code", symbol.repeat(31))).andExpect(status().isBadRequest());
  }

  @Test
  void invalidMeetingsCannotPartiallyClearOrReplaceTheExistingSchedule() throws Exception {
    String path = COURSES + "/" + course(semester("2027-01-01"));
    for (Object day : List.of(0, 8, 1.5, "3", 4294967297L)) {
      var bad = Map.of("day", day, "start", "08:00", "end", "09:00");
      send(patch(path), Map.of("meetings", List.of(TIMES.getFirst(), bad))).andExpect(status().isBadRequest());
    }
    for (String start : List.of("9:00", "09:00:00", "09:00Z", "24:00", "08:60", "10:00", "10:01")) {
      var bad = Map.of("day", 6, "start", start, "end", "10:00");
      send(patch(path), Map.of("name", "Changed", "meetings", List.of(bad))).andExpect(status().isBadRequest());
    }
    invalidPatch(path, "{\"meetings\":[null]}");
    invalidPatch(path, "{\"meetings\":[{}]}");
    mvc.perform(get(COURSES)).andExpect(jsonPath("$[0].name").value("Algorithms"))
        .andExpect(jsonPath("$[0].meetings", hasSize(3)));
  }

  private void invalidPatch(String path, String json) throws Exception {
    mvc.perform(patch(path).with(xsrf()).contentType(APPLICATION_JSON).content(json))
        .andExpect(status().isBadRequest());
  }

  private void assertActive(long expected) throws Exception {
    mvc.perform(get(SEMESTERS)).andExpect(jsonPath("$[?(@.active == true)].id", contains((int) expected)));
  }

  private long semester(String date) throws Exception {
    return read(send(post(SEMESTERS), Map.of("name", "  学期  ", "startDate", date))
        .andExpect(status().isCreated()).andExpect(jsonPath("$.name").value("学期"))
        .andExpect(jsonPath("$.startDate").value(date)).andExpect(jsonPath("$.active").value(true))
        .andExpect(jsonPath("$.owner").doesNotExist())).get("id").longValue();
  }

  private long course(long semester) throws Exception {
    return read(send(post(COURSES), courseBody(semester)).andExpect(status().isCreated())
        .andExpect(jsonPath("$.code").value("CS 577")).andExpect(jsonPath("$.name").value("Algorithms"))
        .andExpect(jsonPath("$.meetings[0].start").value("09:30"))
        .andExpect(jsonPath("$.owner").doesNotExist())).get("id").longValue();
  }

  private Map<String, ?> courseBody(long semester) {
    return Map.of("semesterId", semester, "code", " CS 577 ", "name", " Algorithms ", "meetings", TIMES);
  }

  private JsonNode start(long course) throws Exception {
    return read(send(post(COURSES + "/" + course + "/lectures"), Map.of("title", "Week1.1"))
        .andExpect(status().isCreated()));
  }

  private ResultActions send(MockHttpServletRequestBuilder request, Object body) throws Exception {
    return mvc.perform(request.with(xsrf()).contentType(APPLICATION_JSON).content(mapper.writeValueAsBytes(body)));
  }

  private JsonNode read(ResultActions actions) throws Exception {
    return mapper.readTree(actions.andReturn().getResponse().getContentAsByteArray());
  }

  private void remove(String path) throws Exception {
    mvc.perform(delete(path).with(xsrf())).andExpect(status().isNoContent()).andExpect(content().string(""));
  }
}
