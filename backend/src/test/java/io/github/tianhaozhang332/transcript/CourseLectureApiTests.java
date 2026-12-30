package io.github.tianhaozhang332.transcript;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@WithMockUser(username = "admin")
@Transactional
class CourseLectureApiTests extends IntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;

  private static final String COURSES = "/api/courses";
  private static final String LECTURES = COURSES + "/{courseId}/lectures";
  private static final String END = "/api/lectures/{lectureId}/end";

  @Test
  void courseAndLectureLifecycle() throws Exception {
    var semester = semesters.create("admin", "Fall", LocalDate.of(2026, 9, 1));
    String course = mvc.perform(post(COURSES).with(xsrf()).contentType(MediaType.APPLICATION_JSON)
            .content("""
                {"semesterId":%d,"code":"CS 577","name":"Algorithms","meetings":[]}
                """.formatted(semester.id())))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.semesterId").value(semester.id()))
        .andExpect(jsonPath("$.code").value("CS 577"))
        .andExpect(jsonPath("$.meetings", hasSize(0)))
        .andExpect(jsonPath("$.archived").value(false))
        .andExpect(jsonPath("$.name").value("Algorithms"))
        .andReturn().getResponse().getContentAsString();
    long courseId = mapper.readTree(course).required("id").longValue();
    mvc.perform(get(COURSES))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[?(@.id == " + courseId + ")]", hasSize(1)));
    mvc.perform(get(LECTURES, courseId))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$", hasSize(0)));

    long first = startLecture(courseId, "Greedy algorithms");
    long second = startLecture(courseId, "Dynamic programming");
    String endedAt = endLecture(first).required("endedAt").stringValue();
    assertEquals(endedAt, endLecture(first).required("endedAt").stringValue());

    mvc.perform(get(LECTURES, courseId))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$", hasSize(2)))
        .andExpect(jsonPath("$[0].id").value(second))
        .andExpect(jsonPath("$[1].id").value(first))
        .andExpect(jsonPath("$[1].endedAt").value(endedAt));
  }

  private long startLecture(long courseId, String title) throws Exception {
    String response = mvc.perform(post(LECTURES, courseId).with(xsrf()).contentType(MediaType.APPLICATION_JSON)
            .content(mapper.writeValueAsString(Map.of("title", title))))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.courseId").value(courseId))
        .andExpect(jsonPath("$.title").value(title))
        .andExpect(jsonPath("$.archived").value(false))
        .andExpect(jsonPath("$.startedAt").isString())
        .andExpect(jsonPath("$.endedAt").isEmpty())
        .andReturn().getResponse().getContentAsString();
    return mapper.readTree(response).required("id").longValue();
  }

  private JsonNode endLecture(long lectureId) throws Exception {
    String response = mvc.perform(post(END, lectureId).with(xsrf()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(lectureId))
        .andExpect(jsonPath("$.endedAt").isString())
        .andReturn().getResponse().getContentAsString();
    return mapper.readTree(response);
  }

  @Test
  void missingResourcesReturnNotFound() throws Exception {
    mvc.perform(get(LECTURES, -1)).andExpect(status().isNotFound());
    mvc.perform(post(LECTURES, -1).with(xsrf()).contentType(MediaType.APPLICATION_JSON)
        .content("{\"title\":\"Graphs\"}")).andExpect(status().isNotFound());
    mvc.perform(post(END, -1).with(xsrf())).andExpect(status().isNotFound());
  }

  @Test
  void missingNameAndBlankTitleReturnBadRequest() throws Exception {
    mvc.perform(post(COURSES).with(xsrf()).contentType(MediaType.APPLICATION_JSON).content("{}"))
        .andExpect(status().isBadRequest());
    mvc.perform(post(LECTURES, -1).with(xsrf()).contentType(MediaType.APPLICATION_JSON)
        .content("{\"title\":\"  \"}")).andExpect(status().isBadRequest());
  }
}
