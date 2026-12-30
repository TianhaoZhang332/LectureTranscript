package io.github.tianhaozhang332.transcript.controller;

import static io.github.tianhaozhang332.transcript.controller.ScheduleInput.*;

import io.github.tianhaozhang332.transcript.model.CourseDto;
import io.github.tianhaozhang332.transcript.model.LectureDto;
import io.github.tianhaozhang332.transcript.model.LecturePageDto;
import io.github.tianhaozhang332.transcript.service.CourseService;
import io.github.tianhaozhang332.transcript.service.LectureService;
import java.security.Principal;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api")
public class CourseLectureController {
  private final CourseService courseService;
  private final LectureService lectureService;

  public CourseLectureController(CourseService courseService, LectureService lectureService) {
    this.courseService = courseService;
    this.lectureService = lectureService;
  }

  @PostMapping("/courses")
  @ResponseStatus(HttpStatus.CREATED)
  public CourseDto createCourse(Principal user, @RequestBody JsonNode body) {
    fields(body, "semesterId", "code", "name", "meetings");
    return courseService.createCourse(user.getName(), semesterId(body),
        text(body, "code", 30), text(body, "name", 200), meetings(body));
  }

  @PatchMapping("/courses/{courseId}")
  public CourseDto updateCourse(Principal user, @PathVariable Long courseId, @RequestBody JsonNode body) {
    fields(body, "semesterId", "code", "name", "meetings", "archived");
    return courseService.update(user.getName(), courseId, new CourseService.Change(
        body.has("semesterId") ? semesterId(body) : null,
        body.has("code") ? text(body, "code", 30) : null,
        body.has("name") ? text(body, "name", 200) : null,
        body.has("meetings") ? meetings(body) : null, flag(body, "archived")));
  }

  @DeleteMapping("/courses/{courseId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteCourse(Principal user, @PathVariable Long courseId) {
    courseService.delete(user.getName(), courseId);
  }

  @GetMapping("/courses")
  public List<CourseDto> listCourses(Principal user) {
    return courseService.getCourses(user.getName());
  }

  @GetMapping("/courses/{courseId}/lectures")
  public List<LectureDto> listLectures(Principal user, @PathVariable Long courseId) {
    return lectureService.getLectures(user.getName(), courseId);
  }

  @PostMapping("/courses/{courseId}/lectures")
  @ResponseStatus(HttpStatus.CREATED)
  public LectureDto startLecture(Principal user, @PathVariable Long courseId,
      @RequestBody JsonNode body) {
    fields(body, "title", "requestId");
    return lectureService.startLecture(user.getName(), courseId, text(body, "title", 200), requestId(body));
  }

  @GetMapping("/lectures")
  public LecturePageDto listByStatus(Principal user, @RequestParam String status,
      @RequestParam(required = false) Long beforeId, @RequestParam(required = false) Integer limit) {
    if ("ongoing".equals(status) && beforeId == null && limit == null) {
      return lectureService.ongoing(user.getName());
    }
    if (!"archived".equals(status)) throw badRequest("Expected ongoing or paged archived lectures");
    if (beforeId != null && beforeId < 1 || limit != null && (limit < 1 || limit > 100)) {
      throw badRequest("Expected a positive cursor and a limit from 1 to 100");
    }
    return lectureService.archived(user.getName(), beforeId == null ? Long.MAX_VALUE : beforeId,
        limit == null ? 50 : limit);
  }

  @GetMapping("/lectures/{lectureId}/status")
  public LectureDto status(Principal user, @PathVariable Long lectureId) {
    return new LectureDto(lectureService.requireLecture(user.getName(), lectureId));
  }

  @PatchMapping("/lectures/{lectureId}")
  public LectureDto updateLecture(Principal user, @PathVariable Long lectureId, @RequestBody JsonNode body) {
    fields(body, "title", "archived");
    return lectureService.update(user.getName(), lectureId,
        body.has("title") ? text(body, "title", 200) : null, flag(body, "archived"));
  }

  @DeleteMapping("/lectures/{lectureId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void deleteLecture(Principal user, @PathVariable Long lectureId) {
    lectureService.delete(user.getName(), lectureId);
  }

  @PostMapping("/lectures/{lectureId}/end")
  public LectureDto endLecture(Principal user, @PathVariable Long lectureId) {
    return lectureService.endLecture(user.getName(), lectureId);
  }
}
