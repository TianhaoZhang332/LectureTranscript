package io.github.tianhaozhang332.transcript;

import io.github.tianhaozhang332.transcript.model.CourseDto;
import io.github.tianhaozhang332.transcript.service.CourseService;
import io.github.tianhaozhang332.transcript.service.SemesterService;
import jakarta.servlet.http.Cookie;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest(classes = {BackendApplication.class, IntegrationTest.Database.class}, properties = {
    "app.bootstrap-admin-password=local-test-password",
    "assemblyai.api-key=",
    "app.translation.enabled=false"
})
@AutoConfigureMockMvc
abstract class IntegrationTest {
  @Autowired SemesterService semesters;
  @Autowired CourseService courses;

  CourseDto createCourse(String name) {
    var semester = semesters.create("admin", "Test semester", LocalDate.of(2026, 9, 1));
    return courses.createCourse("admin", semester.id(), "CS 577", name, List.of());
  }

  static RequestPostProcessor xsrf() {
    return request -> {
      String token = UUID.randomUUID().toString();
      request.setCookies(new Cookie("XSRF-TOKEN", token));
      request.addHeader("X-XSRF-TOKEN", token);
      return request;
    };
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class Database {
    @Bean
    @ServiceConnection
    PostgreSQLContainer postgres() {
      return new PostgreSQLContainer("postgres:18-alpine");
    }
  }
}
