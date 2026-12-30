package io.github.tianhaozhang332.transcript.repository;

import java.sql.ResultSet;
import java.time.Duration;
import java.util.function.Consumer;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class TranscriptExportRepository {
  private final JdbcTemplate jdbc;

  public TranscriptExportRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  // A lecture without captions still gets a title. Ties are resolved by insertion order.
  public record Row(long lectureId, String title, long offsetMs, String textEn, String textZh) {}

  public void forEachRow(String owner, Long courseId, Consumer<Row> accept) {
    jdbc.query(connection -> {
      var statement = connection.prepareStatement("""
          SELECT l.id, l.title, l.started_at, s.started_at AS caption_at, s.text_en, s.text_zh
          FROM courses c JOIN lectures l ON l.course_id = c.id LEFT JOIN segments s ON s.lecture_id = l.id
          WHERE c.owner = ? AND c.id = ?
          ORDER BY l.started_at, l.id, s.started_at, s.id
          """, ResultSet.TYPE_FORWARD_ONLY, ResultSet.CONCUR_READ_ONLY);
      statement.setString(1, owner);
      statement.setLong(2, courseId);
      // With autocommit off, PostgreSQL uses a cursor instead of collecting the entire export.
      statement.setFetchSize(128);
      return statement;
    }, rs -> {
      var start = rs.getTimestamp("caption_at");
      long offset = start == null ? 0 : Duration.between(rs.getTimestamp("started_at").toInstant(),
          start.toInstant()).toMillis();
      accept.accept(new Row(rs.getLong("id"), rs.getString("title"), offset,
          rs.getString("text_en"), rs.getString("text_zh")));
    });
  }
}
