package io.github.tianhaozhang332.transcript.repository;

import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class TranslationQueue {
  private static final int MAX_ATTEMPTS = 3;
  private final JdbcClient jdbc;

  public TranslationQueue(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public record Job(long segmentId, long courseId, String courseName, String textEn, UUID lease, int attempt) {}

  // One statement both claims and commits the lease. No transaction spans a provider request.
  public Optional<Job> claim(boolean allowBackfill) {
    return jdbc.sql("""
        WITH expired AS (
          UPDATE segments SET translation_status = 'FAILED',
              translation_due_at = NULL, translation_lease = NULL
          WHERE translation_due_at <= now() AND translation_attempts >= :max
        ), candidate AS (
          SELECT id FROM segments
          WHERE translation_due_at <= now() AND translation_attempts < :max
          AND (:allowBackfill OR NOT translation_backfill)
          ORDER BY translation_backfill, translation_due_at, id
          LIMIT 1 FOR UPDATE SKIP LOCKED
        )
        UPDATE segments s SET translation_status = 'PROCESSING',
            translation_attempts = s.translation_attempts + 1,
            translation_lease = :lease, translation_due_at = now() + interval '2 minutes'
        FROM candidate, lectures l JOIN courses c ON c.id = l.course_id
        WHERE s.id = candidate.id AND l.id = s.lecture_id
        RETURNING s.id, l.course_id, c.name AS course_name,
                  coalesce(s.translation_input, s.text_en) AS text_en, s.translation_lease, s.translation_attempts
        """).param("max", MAX_ATTEMPTS).param("lease", UUID.randomUUID())
        .param("allowBackfill", allowBackfill)
        .query((rs, row) -> new Job(rs.getLong("id"), rs.getLong("course_id"),
            rs.getString("course_name"), rs.getString("text_en"),
            rs.getObject("translation_lease", UUID.class), rs.getInt("translation_attempts")))
        .optional();
  }

  public int complete(Job job, String textZh) {
    return jdbc.sql("""
        UPDATE segments SET text_zh = ?, translation_status = 'COMPLETED',
            translation_due_at = NULL, translation_lease = NULL
        WHERE id = ? AND translation_lease = ?
        """).params(textZh, job.segmentId(), job.lease()).update();
  }

  public void fail(Job job) {
    jdbc.sql("""
        UPDATE segments SET translation_lease = NULL,
            translation_status = CASE WHEN translation_attempts >= :max THEN 'FAILED' ELSE 'PENDING' END,
            translation_due_at = CASE
              WHEN translation_attempts >= :max THEN NULL
              WHEN translation_attempts = 1 THEN now() + interval '10 seconds'
              ELSE now() + interval '1 minute' END
        WHERE id = :id AND translation_lease = :lease
        """).param("max", MAX_ATTEMPTS).param("id", job.segmentId()).param("lease", job.lease()).update();
  }
}
