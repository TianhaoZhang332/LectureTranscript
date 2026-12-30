package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.model.InviteDto;
import io.github.tianhaozhang332.transcript.repository.AccountRepository;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.provisioning.JdbcUserDetailsManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Order(0)
public class AccountService implements ApplicationRunner {
  private static final Logger log = LoggerFactory.getLogger(AccountService.class);
  private final SecureRandom random = new SecureRandom();
  private final AccountRepository accounts;
  private final JdbcUserDetailsManager users;
  private final PasswordEncoder encoder;
  private final String bootstrapPassword;
  private final boolean requireAdmin;

  public AccountService(AccountRepository accounts, JdbcUserDetailsManager users, PasswordEncoder encoder,
      @Value("${app.bootstrap-admin-password}") String bootstrapPassword,
      @Value("${app.require-admin:false}") boolean requireAdmin) {
    this.accounts = accounts;
    this.users = users;
    this.encoder = encoder;
    this.bootstrapPassword = bootstrapPassword;
    this.requireAdmin = requireAdmin;
  }

  @Override
  public void run(ApplicationArguments args) {
    if (!accounts.needsBootstrap()) {
      return;
    }
    if (bootstrapPassword.isBlank()) {
      if (requireAdmin) {
        throw new IllegalStateException("Set BOOTSTRAP_ADMIN_PASSWORD for first startup");
      }
      log.warn("Admin is inactive. Set BOOTSTRAP_ADMIN_PASSWORD for first startup.");
      return;
    }
    validatePassword(bootstrapPassword);
    accounts.activateAdmin(encoder.encode(bootstrapPassword));
  }

  public InviteDto invite(String creator) {
    byte[] bytes = new byte[32];
    random.nextBytes(bytes);
    String code = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    return new InviteDto(code, accounts.createInvite(hash(code), creator));
  }

  @Transactional
  public void register(String username, String password, String inviteCode) {
    if (username == null || !username.matches("[a-z0-9][a-z0-9._-]{2,49}")) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid username");
    }
    validatePassword(password);
    if (inviteCode == null || !inviteCode.matches("[A-Za-z0-9_-]{43}")) {
      throw invalidInvite();
    }
    String hash = hash(inviteCode);
    if (!accounts.lockValidInvite(hash)) {
      throw invalidInvite();
    }
    try {
      users.createUser(User.withUsername(username).password(encoder.encode(password)).roles("USER").build());
    } catch (DuplicateKeyException ex) {
      throw new ResponseStatusException(HttpStatus.CONFLICT, "Username already taken");
    }
    if (accounts.consumeInvite(hash, username) != 1) {
      throw invalidInvite();
    }
  }

  private static ResponseStatusException invalidInvite() {
    return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invite is invalid or expired");
  }

  private static void validatePassword(String password) {
    if (password == null || password.isBlank() || password.codePointCount(0, password.length()) < 12
        || password.getBytes(StandardCharsets.UTF_8).length > 72 || password.indexOf(0) >= 0) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
          "Password must have at least 12 characters and at most 72 UTF-8 bytes");
    }
  }

  private static String hash(String code) {
    try {
      return HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256")
          .digest(code.getBytes(StandardCharsets.US_ASCII)));
    } catch (java.security.NoSuchAlgorithmException impossible) {
      throw new IllegalStateException(impossible);
    }
  }
}
