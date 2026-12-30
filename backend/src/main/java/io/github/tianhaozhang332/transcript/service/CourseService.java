package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.entity.CourseEntity;
import io.github.tianhaozhang332.transcript.model.CourseDto;
import io.github.tianhaozhang332.transcript.model.MeetingDto;
import io.github.tianhaozhang332.transcript.repository.CourseRepository;
import io.github.tianhaozhang332.transcript.repository.MeetingRepository;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CourseService {
  private final CourseRepository courses;
  private final MeetingRepository meetings;
  private final SemesterService semesters;
  private final LectureService lectures;

  public CourseService(CourseRepository courses, MeetingRepository meetings, SemesterService semesters,
      LectureService lectures) {
    this.courses = courses;
    this.meetings = meetings;
    this.semesters = semesters;
    this.lectures = lectures;
  }

  public record Change(Long semesterId, String code, String name, List<MeetingDto> meetings, Boolean archived) {}

  @Transactional
  public CourseDto createCourse(String owner, Long semesterId, String code, String name, List<MeetingDto> times) {
    semesters.lockSemester(owner, semesterId);
    var course = courses.save(new CourseEntity(null, owner, semesterId, code, name, false, null));
    meetings.insert(course.id(), times);
    return new CourseDto(course, times);
  }

  // Both bulk queries see the same course versions even during a concurrent schedule edit.
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public List<CourseDto> getCourses(String owner) {
    var rows = courses.findByOwnerOrderByIdDesc(owner);
    if (rows.isEmpty()) return List.of();
    var schedule = meetings.byOwner(owner);
    return rows.stream().map(c -> new CourseDto(c, schedule.getOrDefault(c.id(), List.of()))).toList();
  }

  @Transactional
  public CourseDto update(String owner, Long id, Change change) {
    // Lock the destination before the course, in the same order as semester deletion.
    if (change.semesterId() != null) {
      semesters.lockSemester(owner, change.semesterId());
    }
    var current = courses.lockOrThrow(id, owner);
    if (Boolean.TRUE.equals(change.archived())) {
      lectures.requireEnded(List.of(id));
    }
    var updated = courses.save(new CourseEntity(id, owner,
        change.semesterId() == null ? current.semesterId() : change.semesterId(),
        change.code() == null ? current.code() : change.code(),
        change.name() == null ? current.name() : change.name(),
        change.archived() == null ? current.archived() : change.archived(), current.createdAt()));
    if (change.meetings() != null) {
      meetings.replace(id, change.meetings());
    }
    return new CourseDto(updated, change.meetings() == null ? meetings.list(id) : change.meetings());
  }

  @Transactional
  public void delete(String owner, Long id) {
    courses.lockOrThrow(id, owner);
    lectures.requireEnded(List.of(id));
    courses.deleteById(id);
  }
}
