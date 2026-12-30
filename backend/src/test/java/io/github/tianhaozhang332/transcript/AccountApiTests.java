package io.github.tianhaozhang332.transcript;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import io.github.tianhaozhang332.transcript.service.AccountService;
import jakarta.servlet.http.Cookie;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.ObjectMapper;

class AccountApiTests extends IntegrationTest {
  private static final String LOGIN = "/api/auth/login";
  private static final String ME = "/api/auth/me";
  private static final String INVITES = "/api/admin/invites";
  private static final String PASSWORD = "local-test-password";

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper mapper;
  @Autowired JdbcClient jdbc;
  @Autowired AccountService accounts;

  @Test
  void anonymousAccessAndCsrfAreEnforced() throws Exception {
    mvc.perform(get("/api/health")).andExpect(status().isOk());
    mvc.perform(get("/api/courses")).andExpect(status().isUnauthorized());
    mvc.perform(get(ME)).andExpect(status().isUnauthorized());
    mvc.perform(post("/api/stt/token").with(xsrf())).andExpect(status().isUnauthorized());
    mvc.perform(post(LOGIN).param("username", "admin").param("password", PASSWORD))
        .andExpect(status().isForbidden());
    mvc.perform(post(INVITES).with(user("admin").roles("ADMIN"))).andExpect(status().isForbidden());
    mvc.perform(post(LOGIN).with(xsrf()).param("username", "admin").param("password", "wrong"))
        .andExpect(status().isUnauthorized());
    mvc.perform(post("/api/stt/token").with(user("admin")).with(xsrf())).andExpect(status().isServiceUnavailable());
  }

  @Test
  void spaCookieLoginRegistrationAndLogout() throws Exception {
    Cookie token = mvc.perform(get("/api/auth/csrf")).andExpect(status().isNoContent())
        .andExpect(cookie().exists("XSRF-TOKEN")).andReturn().getResponse().getCookie("XSRF-TOKEN");
    assertNotNull(token);
    assertFalse(token.isHttpOnly());
    var login = mvc.perform(post(LOGIN).cookie(token).header("X-XSRF-TOKEN", token.getValue())
            .param("username", "admin").param("password", PASSWORD))
        .andExpect(status().isOk()).andReturn();
    var session = (MockHttpSession) login.getRequest().getSession(false);
    assertNotNull(session);
    mvc.perform(get(ME).session(session)).andExpect(status().isOk())
        .andExpect(jsonPath("$.username").value("admin")).andExpect(jsonPath("$.admin").value(true));
    var result = mvc.perform(post(INVITES).session(session).with(xsrf()))
        .andExpect(status().isCreated()).andExpect(jsonPath("$.expiresAt").isString())
        .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")))
        .andReturn();
    String code = mapper.readTree(result.getResponse().getContentAsString()).get("code").asString();
    String username = randomUsername();
    mvc.perform(register(username, PASSWORD, code)).andExpect(status().isCreated());
    mvc.perform(register(randomUsername(), PASSWORD, code)).andExpect(status().isBadRequest());
    var encoded = jdbc.sql("SELECT password FROM users WHERE username = ?").param(username)
        .query(String.class).single();
    assertTrue(encoded.startsWith("{bcrypt}"));
    var member = (MockHttpSession) mvc.perform(post(LOGIN).with(xsrf())
            .param("username", username).param("password", PASSWORD))
        .andExpect(status().isOk()).andReturn().getRequest().getSession(false);
    assertNotNull(member);
    mvc.perform(get(ME).session(member)).andExpect(jsonPath("$.admin").value(false));
    mvc.perform(post(INVITES).session(member).with(xsrf())).andExpect(status().isForbidden());
    mvc.perform(post("/api/auth/logout").session(member).with(xsrf())).andExpect(status().isNoContent());
    assertTrue(member.isInvalid());
  }

  @Test
  void invalidOrDuplicateRegistrationDoesNotBurnTheInvite() throws Exception {
    String code = accounts.invite("admin").code();
    mvc.perform(register("not valid", PASSWORD, code)).andExpect(status().isBadRequest());
    mvc.perform(register(randomUsername(), "short", code)).andExpect(status().isBadRequest());
    mvc.perform(register(randomUsername(), "学".repeat(25), code)).andExpect(status().isBadRequest());
    mvc.perform(register("admin", PASSWORD, code)).andExpect(status().isConflict());
    mvc.perform(register(randomUsername(), PASSWORD, code)).andExpect(status().isCreated());
  }

  @Test
  void expiredAndUnknownInvitesAreRejected() throws Exception {
    String code = accounts.invite("admin").code();
    jdbc.sql("UPDATE invite_codes SET expires_at = now() - interval '1 hour' WHERE used_at IS NULL").update();
    mvc.perform(register(randomUsername(), PASSWORD, code)).andExpect(status().isBadRequest());
    mvc.perform(register(randomUsername(), PASSWORD, "a".repeat(43))).andExpect(status().isBadRequest());
  }

  private MockHttpServletRequestBuilder register(String username, String password, String code) {
    return post("/api/auth/register").with(xsrf()).contentType(MediaType.APPLICATION_JSON)
        .content(mapper.writeValueAsString(Map.of("username", username, "password", password, "inviteCode", code)));
  }

  private static String randomUsername() {
    return "u-" + UUID.randomUUID();
  }
}
