package io.github.tianhaozhang332.transcript;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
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
    assertTrue(jdbc.sql("""
        SELECT s.owner = 'admin' AND s.active AND s.start_date = DATE '2026-01-01'
        FROM legacy.courses c JOIN legacy.semesters s ON s.id = c.semester_id
        """).query(Boolean.class).single());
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

  @Test
  void populatedV6CreatesOnlyOwnedSemestersAndPrefersTheEarliestLectureOverCourseDates() {
    String schema = "before_semesters";
    Flyway.configure().dataSource(dataSource).schemas(schema).target("6").load().migrate();
    jdbc.sql("""
        INSERT INTO before_semesters.users VALUES ('second', '', false), ('empty', '', false);
        INSERT INTO before_semesters.courses (owner, name, created_at) VALUES
          ('admin', 'First', '2024-01-01T00:00Z'), ('admin', 'Second', '2025-02-01T00:00Z'),
          ('second', 'Third', '2026-02-01T00:00Z'), ('second', 'Fourth', '2026-01-01T00:00Z');
        INSERT INTO before_semesters.lectures (course_id, title, started_at, ended_at) VALUES
          (1, 'Now', '2026-09-10T12:00Z', NULL),
          (2, 'Earlier', '2026-09-02T23:30-05:00', '2026-09-03T05:00Z');
        INSERT INTO before_semesters.course_terms (course_id, text_en, text_zh) VALUES (2, 'tree', '树');
        INSERT INTO before_semesters.segments (lecture_id, client_id, started_at, text_en, text_zh, translation_status)
          VALUES (2, gen_random_uuid(), '2026-09-03T04:31Z', 'Tree', '树', 'COMPLETED')
        """).update();

    Flyway.configure().dataSource(dataSource).schemas(schema).load().migrate();

    assertEquals(List.of("admin:2026-09-03:true", "second:2026-01-01:true"), jdbc.sql("""
        SELECT owner || ':' || start_date || ':' || active FROM before_semesters.semesters ORDER BY owner
        """).query(String.class).list());
    assertEquals(4, jdbc.sql("""
        SELECT count(*) FROM before_semesters.courses c JOIN before_semesters.semesters s
        ON c.semester_id = s.id AND c.owner = s.owner WHERE c.code = '' AND NOT c.archived
        """).query(Integer.class).single());
    assertEquals(0, jdbc.sql("SELECT count(*) FROM before_semesters.course_meetings").query(Integer.class).single());
    assertEquals(2, jdbc.sql("SELECT count(*) FROM before_semesters.lectures WHERE NOT archived")
        .query(Integer.class).single());
    assertEquals("树", jdbc.sql("""
        SELECT s.text_zh FROM before_semesters.segments s
        JOIN before_semesters.lectures l ON s.lecture_id = l.id
        JOIN before_semesters.course_terms t ON l.course_id = t.course_id AND s.text_zh = t.text_zh
        """).query(String.class).single());
    assertThrows(DataIntegrityViolationException.class, () -> jdbc.sql("""
        UPDATE before_semesters.courses SET semester_id =
          (SELECT id FROM before_semesters.semesters WHERE owner = 'second') WHERE owner = 'admin'
        """).update());
    assertThrows(DataIntegrityViolationException.class, () -> jdbc.sql("""
        INSERT INTO before_semesters.semesters (owner, name, start_date, active)
        VALUES ('admin', 'Duplicate', CURRENT_DATE, true)
        """).update());
  }
}
