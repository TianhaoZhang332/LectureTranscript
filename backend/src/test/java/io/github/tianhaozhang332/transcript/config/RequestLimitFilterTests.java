package io.github.tianhaozhang332.transcript.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

import java.time.Clock;
import java.time.Instant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

class RequestLimitFilterTests {
  private final Clock clock = mock(Clock.class);
  private final RequestLimitFilter filter = new RequestLimitFilter(clock, 1, 1);

  @AfterEach
  void clearContext() {
    SecurityContextHolder.clearContext();
  }

  @Test
  void authenticationWindowIsPerAddressAndResets() throws Exception {
    when(clock.instant()).thenReturn(Instant.ofEpochSecond(55));
    assertEquals(200, request("/api/auth/login", "192.0.2.1").getStatus());
    var limited = request("/api/auth/register", "192.0.2.1");
    assertEquals(429, limited.getStatus());
    assertEquals("5", limited.getHeader("Retry-After"));
    assertEquals(200, request("/api/auth/login", "192.0.2.2").getStatus());
    when(clock.instant()).thenReturn(Instant.ofEpochSecond(60));
    assertEquals(200, request("/api/auth/login", "192.0.2.1").getStatus());
  }

  @Test
  void sttQuotaIsByAccountNotAddressAndDoesNotAffectCaptions() throws Exception {
    when(clock.instant()).thenReturn(Instant.ofEpochSecond(55));
    var context = SecurityContextHolder.getContext();
    context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated("alice", null, java.util.List.of()));
    assertEquals(200, request("/api/stt/token", "192.0.2.1").getStatus());
    assertEquals(429, request("/api/stt/token", "192.0.2.2").getStatus());
    assertEquals(200, request("/api/lectures/1/segments", "192.0.2.2").getStatus());
    context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated("bob", null, java.util.List.of()));
    assertEquals(200, request("/api/stt/token", "192.0.2.1").getStatus());
  }

  private MockHttpServletResponse request(String path, String ip) throws Exception {
    var request = new MockHttpServletRequest("POST", path);
    request.setRemoteAddr(ip);
    var response = new MockHttpServletResponse();
    filter.doFilter(request, response, (req, res) -> {});
    return response;
  }
}
