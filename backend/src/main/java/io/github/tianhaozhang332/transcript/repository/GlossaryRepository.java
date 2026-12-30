package io.github.tianhaozhang332.transcript.repository;

import io.github.tianhaozhang332.transcript.model.TermDto;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class GlossaryRepository {
  private final JdbcTemplate jdbc;

  public GlossaryRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public List<TermDto> list(Long courseId) {
    return jdbc.query("SELECT text_en, text_zh FROM course_terms WHERE course_id = ? ORDER BY id",
        (rs, row) -> new TermDto(rs.getString("text_en"), rs.getString("text_zh")), courseId);
  }

  public void replace(Long courseId, List<TermDto> terms) {
    jdbc.update("DELETE FROM course_terms WHERE course_id = ?", courseId);
    jdbc.batchUpdate("INSERT INTO course_terms (course_id, text_en, text_zh) VALUES (?, ?, ?)",
        terms, 100, (statement, term) -> {
          statement.setLong(1, courseId);
          statement.setString(2, term.textEn());
          statement.setString(3, term.textZh());
        });
  }
}
