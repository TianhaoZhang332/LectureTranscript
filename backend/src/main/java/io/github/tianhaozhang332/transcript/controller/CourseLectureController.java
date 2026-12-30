package io.github.tianhaozhang332.transcript.controller;

import io.github.tianhaozhang332.transcript.model.CourseDto;
import io.github.tianhaozhang332.transcript.model.LectureDto;
import io.github.tianhaozhang332.transcript.service.CourseService;
import io.github.tianhaozhang332.transcript.service.Input;
import io.github.tianhaozhang332.transcript.service.LectureService;
import java.security.Principal;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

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
  public CourseDto createCourse(Principal user, @RequestBody CreateCourseRequest request) {
    return courseService.createCourse(user.getName(), Input.text(request.name(), "name", 200));
  }

  @GetMapping("/courses")
  public List<CourseDto> listCourses(Principal user) {
    return courseService.getCourses(user.getName());
  }

  @GetMapping("/courses/{courseId}/lectures")
  public List<LectureDto> listLectures(Principal user, @PathVariable Long courseId) {
    return courseService.getLectures(user.getName(), courseId);
  }

  @PostMapping("/courses/{courseId}/lectures")
  @ResponseStatus(HttpStatus.CREATED)
  public LectureDto startLecture(Principal user, @PathVariable Long courseId,
      @RequestBody StartLectureRequest request) {
    return lectureService.startLecture(user.getName(), courseId, Input.text(request.title(), "title", 200));
  }

  @PostMapping("/lectures/{lectureId}/end")
  public LectureDto endLecture(Principal user, @PathVariable Long lectureId) {
    return lectureService.endLecture(user.getName(), lectureId);
  }
}
