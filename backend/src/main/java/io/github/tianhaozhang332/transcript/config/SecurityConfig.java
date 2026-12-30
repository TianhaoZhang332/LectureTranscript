package io.github.tianhaozhang332.transcript.config;

import static org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher.pathPattern;

import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Clock;
import javax.sql.DataSource;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.provisioning.JdbcUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.context.request.async.WebAsyncUtils;

@Configuration
public class SecurityConfig {
  private static final RequestMatcher CAPTION_STREAM = pathPattern(HttpMethod.GET, "/api/lectures/{lectureId}/events");

  // On logout the emitter finishes an already authorized response. Only allow MVC to
  // complete that empty result, never to open a new stream or return another payload.
  private static boolean completingCaptionStream(HttpServletRequest request) {
    if (request.getDispatcherType() != DispatcherType.ASYNC || !CAPTION_STREAM.matches(request)) return false;
    var manager = WebAsyncUtils.getAsyncManager(request);
    return manager.hasConcurrentResult() && manager.getConcurrentResult() == null;
  }

  @Bean
  JdbcUserDetailsManager users(DataSource dataSource) {
    return new JdbcUserDetailsManager(dataSource);
  }

  @Bean
  PasswordEncoder passwordEncoder() {
    return PasswordEncoderFactories.createDelegatingPasswordEncoder();
  }

  @Bean
  SecurityFilterChain apiSecurity(HttpSecurity http,
      @Value("${app.limits.auth-per-minute:60}") int authLimit,
      @Value("${app.limits.tokens-per-minute:12}") int tokenLimit) throws Exception {
    return http
        .csrf(csrf -> csrf.spa())
        .addFilterBefore(new RequestLimitFilter(Clock.systemUTC(), authLimit, tokenLimit),
            UsernamePasswordAuthenticationFilter.class)
        .requestCache(cache -> cache.disable())
        .authorizeHttpRequests(auth -> auth
            .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
            .requestMatchers(SecurityConfig::completingCaptionStream).permitAll()
            .requestMatchers(HttpMethod.GET, "/api/auth/csrf", "/api/health").permitAll()
            .requestMatchers(HttpMethod.POST, "/api/auth/register", "/api/auth/login").permitAll()
            .requestMatchers("/api/admin/**").hasRole("ADMIN")
            .anyRequest().authenticated())
        .exceptionHandling(errors -> errors
            .authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
        .formLogin(login -> login
            .loginPage("/api/auth/login")
            .loginProcessingUrl("/api/auth/login")
            .successHandler((request, response, auth) -> response.setStatus(200))
            .failureHandler((request, response, error) -> response.setStatus(401)))
        .logout(logout -> logout
            .logoutUrl("/api/auth/logout")
            .deleteCookies("JSESSIONID")
            .logoutSuccessHandler((request, response, auth) -> response.setStatus(204)))
        .build();
  }
}
