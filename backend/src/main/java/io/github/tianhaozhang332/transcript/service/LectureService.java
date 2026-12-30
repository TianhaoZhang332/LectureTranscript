package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.entity.LectureEntity;
import io.github.tianhaozhang332.transcript.model.LectureDto;
import io.github.tianhaozhang332.transcript.repository.LectureRepository;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.NoSuchElementException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class LectureService {
  private final CourseService courses;
  private final LectureRepository lectures;

  public LectureService(CourseService courses, LectureRepository lectures) {
    this.courses = courses;
    this.lectures = lectures;
  }

  public LectureDto startLecture(String owner, Long courseId, String title) {
    courses.requireCourse(owner, courseId);
    Instant start = Instant.now().truncatedTo(ChronoUnit.MILLIS);
    return new LectureDto(lectures.save(new LectureEntity(null, courseId, title, start, null, null)));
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
