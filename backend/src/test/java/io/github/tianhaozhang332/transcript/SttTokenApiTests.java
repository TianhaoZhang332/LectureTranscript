package io.github.tianhaozhang332.transcript;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.sun.net.httpserver.HttpServer;
import io.github.tianhaozhang332.transcript.controller.SttController;
import io.github.tianhaozhang332.transcript.service.LectureService;
import io.github.tianhaozhang332.transcript.service.SttTokenService;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class SttTokenApiTests {
  private HttpServer upstream;
  private static final String PATH = "/api/stt/token";

  @BeforeEach
  void startServer() throws Exception {
    upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.start();
  }

  @AfterEach
  void stopServer() {
    upstream.stop(0);
  }

  private MockMvc api(String key) {
    String url = "http://127.0.0.1:" + upstream.getAddress().getPort() + "/v3/token";
    return MockMvcBuilders.standaloneSetup(new SttController(new SttTokenService(key, url),
        org.mockito.Mockito.mock(LectureService.class))).build();
  }

  private void upstreamResponds(int status, String body) {
    upstream.createContext("/v3/token", exchange -> {
      try (exchange) {
        boolean valid = exchange.getRequestMethod().equals("GET")
            && "test-key".equals(exchange.getRequestHeaders().getFirst("Authorization"))
            && "expires_in_seconds=60&max_session_duration_seconds=10800"
                .equals(exchange.getRequestURI().getRawQuery());
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(valid ? status : 400, bytes.length);
        exchange.getResponseBody().write(bytes);
      }
    });
  }

  @Test
  void returnsOnlyTemporaryTokenAndDisablesCaching() throws Exception {
    upstreamResponds(200, "{\"token\":\"temporary\",\"extra\":true}");
    api("test-key").perform(post(PATH)).andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "no-store"))
        .andExpect(content().json("{\"token\":\"temporary\"}", org.springframework.test.json.JsonCompareMode.STRICT));
  }

  @Test
  void missingKeyReturnsUnavailable() throws Exception {
    api("").perform(post(PATH)).andExpect(status().isServiceUnavailable());
  }

  @Test
  void upstreamFailureReturnsBadGateway() throws Exception {
    upstreamResponds(401, "{\"error\":\"invalid credentials\"}");
    api("test-key").perform(post(PATH)).andExpect(status().isBadGateway());
  }

  @Test
  void emptyTokenReturnsBadGateway() throws Exception {
    upstreamResponds(200, "{\"token\":\"\"}");
    api("test-key").perform(post(PATH)).andExpect(status().isBadGateway());
  }
}
