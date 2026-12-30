package io.github.tianhaozhang332.transcript.repository;

import io.github.tianhaozhang332.transcript.model.SearchHitDto;
import io.github.tianhaozhang332.transcript.model.SegmentDto;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class SearchRepository {
  private final JdbcClient jdbc;

  public SearchRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public List<SearchHitDto> find(String owner, String query, Long courseId, Long lectureId, int limit, int offset) {
    String literal = query.replace("!", "!!").replace("%", "!%").replace("_", "!_");
    return jdbc.sql("""
        SELECT c.id AS course_id, c.name AS course_name, l.id AS lecture_id, l.title,
               l.started_at AS lecture_start, s.id, s.client_id, s.started_at, s.text_en,
               s.text_zh, s.translation_status, s.translation_target_id, s.ended_at, s.revision, s.translation_input
        FROM segments s JOIN lectures l ON l.id = s.lecture_id JOIN courses c ON c.id = l.course_id
        WHERE c.owner = :owner
          AND (CAST(:course AS bigint) IS NULL OR c.id = :course)
          AND (CAST(:lecture AS bigint) IS NULL OR l.id = :lecture)
          AND (to_tsvector('english', s.text_en) @@ plainto_tsquery('english', :query)
               OR (s.text_en || E'\\n' || coalesce(s.text_zh, '')) ILIKE :pattern ESCAPE '!')
        ORDER BY l.started_at DESC, l.id DESC, s.started_at, s.id
        LIMIT :limit OFFSET :offset
        """).param("owner", owner).param("query", query).param("pattern", "%" + literal + "%")
        .param("course", courseId).param("lecture", lectureId).param("limit", limit).param("offset", offset)
        .query((rs, row) -> {
          var start = rs.getTimestamp("started_at").toInstant();
          var offsetMs = Duration.between(rs.getTimestamp("lecture_start").toInstant(), start).toMillis();
          var segment = new SegmentDto(rs.getLong("id"), rs.getObject("client_id", UUID.class),
              start, offsetMs, rs.getString("text_en"), rs.getString("text_zh"), rs.getString("translation_status"),
              rs.getObject("translation_target_id", Long.class),
              rs.getTimestamp("ended_at") == null ? null : rs.getTimestamp("ended_at").toInstant(),
              rs.getLong("revision"), rs.getString("translation_input"));
          return new SearchHitDto(rs.getLong("course_id"), rs.getString("course_name"),
              rs.getLong("lecture_id"), rs.getString("title"), segment);
        }).list();
  }
}
