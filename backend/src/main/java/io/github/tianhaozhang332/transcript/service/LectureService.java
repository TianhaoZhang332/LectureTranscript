package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.entity.LectureEntity;
import io.github.tianhaozhang332.transcript.model.LectureDto;
import io.github.tianhaozhang332.transcript.repository.CourseRepository;
import io.github.tianhaozhang332.transcript.repository.LectureRepository;
import java.time.Instant;
import java.util.NoSuchElementException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class LectureService {
  private final CourseRepository courseRepository;
  private final LectureRepository lectureRepository;

  public LectureService(CourseRepository courseRepository, LectureRepository lectureRepository) {
    this.courseRepository = courseRepository;
    this.lectureRepository = lectureRepository;
  }

  public LectureDto startLecture(Long courseId, String title) {
    if (!courseRepository.existsById(courseId)) {
      throw new NoSuchElementException("Course not found: " + courseId);
    }
    LectureEntity lecture = new LectureEntity(null, courseId, title, Instant.now(), null, null);
    return new LectureDto(lectureRepository.save(lecture));
  }

  @Transactional
  public LectureDto endLecture(Long lectureId) {
    lectureRepository.endIfActive(lectureId);
    LectureEntity lecture = lectureRepository.findById(lectureId)
        .orElseThrow(() -> new NoSuchElementException("Lecture not found: " + lectureId));
    return new LectureDto(lecture);
  }
}
