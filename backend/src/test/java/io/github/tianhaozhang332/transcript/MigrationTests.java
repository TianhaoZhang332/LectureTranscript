package io.github.tianhaozhang332.transcript;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

class MigrationTests extends IntegrationTest {
  @Autowired DataSource dataSource;
  @Autowired JdbcClient jdbc;

  @Test
  void populatedV1RetainsOwnershipTimestampsEnglishAndExistingTranslations() {
    String schema = "legacy";
    Flyway.configure().dataSource(dataSource).schemas(schema).target("1").load().migrate();
    jdbc.sql("INSERT INTO legacy.courses (name) VALUES ('Existing course')").update();
    jdbc.sql("""
        INSERT INTO legacy.lectures (course_id, title, started_at)
        VALUES (1, 'Existing lecture', '2026-01-01T12:00:00Z')
        """).update();
    jdbc.sql("""
        INSERT INTO legacy.segments (lecture_id, client_id, started_at, text_en, text_zh)
        VALUES (1, gen_random_uuid(), '2026-01-01T12:00:05Z', 'Graph', '图'),
               (1, gen_random_uuid(), '2026-01-01T12:00:10Z', 'Tree', NULL)
        """).update();

    Flyway.configure().dataSource(dataSource).schemas(schema).load().migrate();

    assertEquals("admin", jdbc.sql("SELECT owner FROM legacy.courses").query(String.class).single());
    assertFalse(jdbc.sql("SELECT enabled FROM legacy.users WHERE username = 'admin'")
        .query(Boolean.class).single());
    assertEquals(List.of("COMPLETED", "DISABLED"),
        jdbc.sql("SELECT translation_status FROM legacy.segments ORDER BY id").query(String.class).list());
    assertEquals("图", jdbc.sql("SELECT text_zh FROM legacy.segments WHERE text_en = 'Graph'")
        .query(String.class).single());
    assertEquals(10, jdbc.sql("""
        SELECT extract(epoch FROM s.started_at - l.started_at)::int
        FROM legacy.segments s JOIN legacy.lectures l ON l.id = s.lecture_id WHERE text_en = 'Tree'
        """).query(Integer.class).single());
  }
}
