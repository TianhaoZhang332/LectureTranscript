package io.github.tianhaozhang332.transcript;

import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import jakarta.servlet.http.Cookie;
import java.util.UUID;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.testcontainers.postgresql.PostgreSQLContainer;

@SpringBootTest(classes = {BackendApplication.class, IntegrationTest.Database.class}, properties = {
    "app.bootstrap-admin-password=local-test-password",
    "assemblyai.api-key=",
    "app.translation.enabled=false"
})
@AutoConfigureMockMvc
abstract class IntegrationTest {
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
