package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.entity.LectureEntity;
import io.github.tianhaozhang332.transcript.model.LectureDto;
import io.github.tianhaozhang332.transcript.model.LecturePageDto;
import io.github.tianhaozhang332.transcript.repository.CourseRepository;
import io.github.tianhaozhang332.transcript.repository.LectureRepository;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class LectureService {
  private final CourseRepository courses;
  private final LectureRepository lectures;

  public LectureService(CourseRepository courses, LectureRepository lectures) {
    this.courses = courses;
    this.lectures = lectures;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public List<LectureDto> getLectures(String owner, Long courseId) {
    if (!courses.existsByIdAndOwner(courseId, owner)) {
      throw new NoSuchElementException("Course not found");
    }
    return lectures.findByCourseIdOrderByStartedAtDesc(courseId).stream().map(LectureDto::new).toList();
  }

  public LecturePageDto ongoing(String owner) {
    return new LecturePageDto(lectures.ongoing(owner).stream().map(LectureDto::new).toList(), false);
  }

  public LecturePageDto archived(String owner, long beforeId, int limit) {
    var rows = lectures.archivedBefore(owner, beforeId, limit + 1);
    return new LecturePageDto(rows.stream().limit(limit).map(LectureDto::new).toList(), rows.size() > limit);
  }

  @Transactional
  public LectureDto startLecture(String owner, Long courseId, String title) {
    return startLecture(owner, courseId, title, null);
  }

  @Transactional
  public LectureDto startLecture(String owner, Long courseId, String title, UUID requestId) {
    var course = courses.lockOrThrow(courseId, owner);
    // The lock serializes retries before lookup, including concurrent first attempts.
    if (requestId != null) {
      var existing = lectures.findByCourseIdAndStartRequestId(courseId, requestId);
      if (existing.isPresent()) return new LectureDto(existing.get());
    }
    if (course.archived()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Restore the course before starting a lecture");
    }
    Instant start = Instant.now().truncatedTo(ChronoUnit.MILLIS);
    return new LectureDto(lectures.save(new LectureEntity(null, courseId, title, start, null, false, requestId, null)));
  }

  @Transactional
  public LectureDto update(String owner, Long id, String title, Boolean archived) {
    var current = lockLecture(owner, id);
    if (Boolean.TRUE.equals(archived) && current.endedAt() == null) {
      throw unfinished();
    }
    return new LectureDto(lectures.save(new LectureEntity(id, current.courseId(),
        title == null ? current.title() : title, current.startedAt(), current.endedAt(),
        archived == null ? current.archived() : archived, current.startRequestId(), current.createdAt())));
  }

  @Transactional
  public void delete(String owner, Long id) {
    if (lockLecture(owner, id).endedAt() == null) {
      throw unfinished();
    }
    lectures.deleteById(id);
  }

  // The caller holds the course locks, which are also taken when starting a lecture.
  void requireEnded(List<Long> courseIds) {
    if (!courseIds.isEmpty() && lectures.hasUnfinished(courseIds)) {
      throw unfinished();
    }
  }

  private static ResponseStatusException unfinished() {
    return new ResponseStatusException(HttpStatus.CONFLICT, "End ongoing lectures first");
  }

  @Transactional
  public LectureDto endLecture(String owner, Long lectureId) {
    lectures.endIfActive(lectureId, owner);
    return new LectureDto(requireLecture(owner, lectureId));
  }

  public LectureEntity requireLecture(String owner, Long id) {
    return lectures.findOwned(id, owner).orElseThrow(() -> new NoSuchElementException("Lecture not found"));
  }

  public LectureEntity lockLecture(String owner, Long id) {
    return lectures.lockOwned(id, owner).orElseThrow(() -> new NoSuchElementException("Lecture not found"));
  }
}
