package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.entity.CourseEntity;
import io.github.tianhaozhang332.transcript.model.CourseDto;
import io.github.tianhaozhang332.transcript.model.LectureDto;
import io.github.tianhaozhang332.transcript.repository.CourseRepository;
import io.github.tianhaozhang332.transcript.repository.LectureRepository;
import java.util.List;
import java.util.NoSuchElementException;
import org.springframework.stereotype.Service;

@Service
public class CourseService {

  private final CourseRepository courseRepository;
  private final LectureRepository lectureRepository;

  public CourseService(CourseRepository courseRepository, LectureRepository lectureRepository) {
    this.courseRepository = courseRepository;
    this.lectureRepository = lectureRepository;
  }

  public CourseDto createCourse(String name) {
    CourseEntity saved = courseRepository.save(new CourseEntity(null, name, null));
    return new CourseDto(saved);
  }

  public List<CourseDto> getCourses() {
    return courseRepository.findAll().stream().map(CourseDto::new).toList();
  }

  public List<LectureDto> getLectures(Long courseId) {
    if (!courseRepository.existsById(courseId)) {
      throw new NoSuchElementException("Course not found: " + courseId);
    }
    return lectureRepository.findByCourseIdOrderByStartedAtDesc(courseId)
        .stream().map(LectureDto::new).toList();
  }
}