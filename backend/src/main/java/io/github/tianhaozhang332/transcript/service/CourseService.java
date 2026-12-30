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
  private final CourseRepository courses;
  private final LectureRepository lectures;

  public CourseService(CourseRepository courses, LectureRepository lectures) {
    this.courses = courses;
    this.lectures = lectures;
  }

  public CourseDto createCourse(String owner, String name) {
    return new CourseDto(courses.save(new CourseEntity(null, name, owner, null)));
  }

  public List<CourseDto> getCourses(String owner) {
    return courses.findByOwnerOrderByIdDesc(owner).stream().map(CourseDto::new).toList();
  }

  public List<LectureDto> getLectures(String owner, Long courseId) {
    requireCourse(owner, courseId);
    return lectures.findByCourseIdOrderByStartedAtDesc(courseId)
        .stream().map(LectureDto::new).toList();
  }

  public void requireCourse(String owner, Long id) {
    if (!courses.existsByIdAndOwner(id, owner)) {
      throw new NoSuchElementException("Course not found");
    }
  }
}
