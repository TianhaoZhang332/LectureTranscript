package io.github.tianhaozhang332.transcript.repository;

import java.time.Instant;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class AccountRepository {
  private final JdbcClient jdbc;

  public AccountRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public boolean needsBootstrap() {
    return jdbc.sql("SELECT EXISTS (SELECT 1 FROM users WHERE username = 'admin' AND password = '')")
        .query(Boolean.class).single();
  }

  public void activateAdmin(String encodedPassword) {
    jdbc.sql("""
        UPDATE users SET password = ?, enabled = true
        WHERE username = 'admin' AND password = '' AND NOT enabled
        """).param(encodedPassword).update();
  }

  public Instant createInvite(String hash, String creator) {
    return jdbc.sql("""
        INSERT INTO invite_codes (code_hash, created_by, expires_at)
        VALUES (?, ?, now() + interval '48 hours') RETURNING expires_at
        """).params(hash, creator).query((rs, row) -> rs.getTimestamp(1).toInstant()).single();
  }

  public boolean lockValidInvite(String hash) {
    return jdbc.sql("""
        SELECT id FROM invite_codes
        WHERE code_hash = ? AND used_at IS NULL AND expires_at > clock_timestamp()
        FOR UPDATE
        """).param(hash).query(Long.class).optional().isPresent();
  }

  public int consumeInvite(String hash, String username) {
    return jdbc.sql("""
        UPDATE invite_codes SET used_by = ?, used_at = clock_timestamp()
        WHERE code_hash = ? AND used_at IS NULL AND expires_at > clock_timestamp()
        """).params(username, hash).update();
  }
}
