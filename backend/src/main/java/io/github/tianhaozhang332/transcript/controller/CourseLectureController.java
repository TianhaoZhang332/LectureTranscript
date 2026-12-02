package io.github.tianhaozhang332.transcript.controller;

import io.github.tianhaozhang332.transcript.model.CourseDto;
import io.github.tianhaozhang332.transcript.model.LectureDto;
import io.github.tianhaozhang332.transcript.service.CourseService;
import io.github.tianhaozhang332.transcript.service.LectureService;
import java.util.List;
import java.util.NoSuchElementException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class CourseLectureController {
  private final CourseService courseService;
  private final LectureService lectureService;

  public CourseLectureController(CourseService courseService, LectureService lectureService) {
    this.courseService = courseService;
    this.lectureService = lectureService;
  }

  public record CreateCourseRequest(String name) {}
  public record StartLectureRequest(String title) {}

  @PostMapping("/courses")
  @ResponseStatus(HttpStatus.CREATED)
  public CourseDto createCourse(@RequestBody CreateCourseRequest request) {
    return courseService.createCourse(requiredText(request.name(), "name"));
  }

  @GetMapping("/courses")
  public List<CourseDto> listCourses() {
    return courseService.getCourses();
  }

  @GetMapping("/courses/{courseId}/lectures")
  public List<LectureDto> listLectures(@PathVariable Long courseId) {
    return courseService.getLectures(courseId);
  }

  @PostMapping("/courses/{courseId}/lectures")
  @ResponseStatus(HttpStatus.CREATED)
  public LectureDto startLecture(@PathVariable Long courseId, @RequestBody StartLectureRequest request) {
    return lectureService.startLecture(courseId, requiredText(request.title(), "title"));
  }

  @PostMapping("/lectures/{lectureId}/end")
  public LectureDto endLecture(@PathVariable Long lectureId) {
    return lectureService.endLecture(lectureId);
  }

  @ExceptionHandler(NoSuchElementException.class)
  public ProblemDetail handleNotFound(NoSuchElementException exception) {
    return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, exception.getMessage());
  }

  private static String requiredText(String value, String field) {
    if (value == null || value.isBlank()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, field + " is required");
    }
    return value.strip();
  }
}
