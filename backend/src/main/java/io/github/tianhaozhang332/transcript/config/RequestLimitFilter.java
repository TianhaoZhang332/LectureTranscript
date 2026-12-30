package io.github.tianhaozhang332.transcript.config;

import static org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher.pathPattern;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Clock;
import java.util.HashMap;
import java.util.Map;
import org.springframework.http.HttpMethod;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.filter.OncePerRequestFilter;

/** Single-instance limits for password checks and paid STT sessions. */
final class RequestLimitFilter extends OncePerRequestFilter {
  private static final RequestMatcher LOGIN = pathPattern(HttpMethod.POST, "/api/auth/login");
  private static final RequestMatcher SIGNUP = pathPattern(HttpMethod.POST, "/api/auth/register");
  private static final RequestMatcher TOKEN = pathPattern(HttpMethod.POST, "/api/stt/token");
  private final Clock clock;
  private final int authLimit;
  private final int tokenLimit;
  private final Map<String, Integer> counts = new HashMap<>();
  private long minute;

  RequestLimitFilter(Clock clock, int authLimit, int tokenLimit) {
    this.clock = clock;
    this.authLimit = authLimit;
    this.tokenLimit = tokenLimit;
  }

  @Override
  protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    int retryAfter = 0;
    if (LOGIN.matches(request) || SIGNUP.matches(request)) {
      retryAfter = check("ip:" + request.getRemoteAddr(), authLimit);
    } else if (TOKEN.matches(request)) {
      var auth = SecurityContextHolder.getContext().getAuthentication();
      if (auth != null && auth.isAuthenticated()) {
        retryAfter = check("stt:" + auth.getName(), tokenLimit);
      }
    }
    if (retryAfter > 0) {
      response.setStatus(429);
      response.setHeader("Retry-After", Integer.toString(retryAfter));
      return;
    }
    chain.doFilter(request, response);
  }

  private synchronized int check(String key, int limit) {
    long now = clock.instant().getEpochSecond();
    if (minute != now / 60) {
      counts.clear();
      minute = now / 60;
    }
    int count = counts.getOrDefault(key, 0);
    if (count >= limit || (count == 0 && counts.size() >= 10000)) {
      return (int) (60 - now % 60);
    }
    counts.put(key, count + 1);
    return 0;
  }
}
