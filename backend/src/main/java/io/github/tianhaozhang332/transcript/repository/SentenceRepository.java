package io.github.tianhaozhang332.transcript.repository;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class SentenceRepository {
  private final JdbcClient jdbc;

  public SentenceRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public record Predecessor(long id, Instant lastSpeechAt, String text, boolean incomplete) {}

  // Check the immediate predecessor first. Never jump over another sentence to reach an old fragment.
  public Optional<Predecessor> preceding(long lectureId, long id, Instant start) {
    return jdbc.sql("""
        SELECT id, coalesce(ended_at, started_at) AS last_speech_at,
               coalesce(translation_input, text_en) AS text, translation_status = 'INCOMPLETE' AS incomplete
        FROM segments WHERE lecture_id = ? AND (started_at, id) < (?, ?)
        ORDER BY started_at DESC, id DESC LIMIT 1
        """).params(lectureId, OffsetDateTime.ofInstant(start, ZoneOffset.UTC), id)
        .query((rs, row) -> new Predecessor(rs.getLong("id"), rs.getTimestamp("last_speech_at").toInstant(),
            rs.getString("text"), rs.getBoolean("incomplete"))).optional();
  }

  public void mergeInto(long lectureId, long previous, long target) {
    jdbc.sql("""
        UPDATE segments SET translation_status = 'MERGED', translation_target_id = ?, translation_input = NULL
        WHERE lecture_id = ? AND (id = ? OR translation_target_id = ?)
        """).params(target, lectureId, previous, previous).update();
  }

  public void prepare(long id, String input, boolean complete, boolean backfill) {
    jdbc.sql("""
        UPDATE segments SET translation_input = :input, translation_backfill = :backfill,
            translation_status = CASE WHEN :complete THEN 'PENDING' ELSE 'INCOMPLETE' END,
            translation_due_at = CASE WHEN :complete THEN now() END
        WHERE id = :id AND translation_status = 'DISABLED'
        """).param("input", input).param("complete", complete)
        .param("backfill", backfill).param("id", id).update();
  }
}
