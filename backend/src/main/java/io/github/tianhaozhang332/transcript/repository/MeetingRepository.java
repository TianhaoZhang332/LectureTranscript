package io.github.tianhaozhang332.transcript.repository;

import io.github.tianhaozhang332.transcript.model.MeetingDto;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class MeetingRepository {
  private final JdbcTemplate jdbc;

  public MeetingRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public Map<Long, List<MeetingDto>> byOwner(String owner) {
    var result = new HashMap<Long, List<MeetingDto>>();
    jdbc.query("""
        SELECT m.course_id, m.day, m.start_time, m.end_time
        FROM course_meetings m JOIN courses c ON c.id = m.course_id
        WHERE c.owner = ? ORDER BY m.course_id, m.id
        """, rs -> {
      result.computeIfAbsent(rs.getLong("course_id"), ignored -> new ArrayList<>()).add(meeting(rs));
    }, owner);
    return result;
  }

  public List<MeetingDto> list(Long courseId) {
    return jdbc.query("SELECT day, start_time, end_time FROM course_meetings WHERE course_id = ? ORDER BY id",
        (rs, row) -> meeting(rs), courseId);
  }

  private static MeetingDto meeting(ResultSet rs) throws SQLException {
    return new MeetingDto(rs.getInt("day"), rs.getObject("start_time", LocalTime.class),
        rs.getObject("end_time", LocalTime.class));
  }

  public void replace(Long courseId, List<MeetingDto> meetings) {
    jdbc.update("DELETE FROM course_meetings WHERE course_id = ?", courseId);
    insert(courseId, meetings);
  }

  public void insert(Long courseId, List<MeetingDto> meetings) {
    if (meetings.isEmpty()) return;
    jdbc.batchUpdate("INSERT INTO course_meetings (course_id, day, start_time, end_time) VALUES (?, ?, ?, ?)",
        meetings, 100, (statement, meeting) -> {
          statement.setLong(1, courseId);
          statement.setInt(2, meeting.day());
          statement.setObject(3, meeting.start());
          statement.setObject(4, meeting.end());
        });
  }
}
