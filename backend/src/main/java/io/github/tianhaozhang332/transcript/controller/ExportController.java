package io.github.tianhaozhang332.transcript.controller;

import io.github.tianhaozhang332.transcript.service.CourseExportService;
import io.github.tianhaozhang332.transcript.service.SegmentService;
import io.github.tianhaozhang332.transcript.service.TranscriptExport;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.Principal;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class ExportController {
  private final SegmentService service;
  private final CourseExportService courses;

  public ExportController(SegmentService service, CourseExportService courses) {
    this.service = service;
    this.courses = courses;
  }

  @GetMapping("/api/courses/{courseId}/export")
  public void exportCourse(Principal user, @PathVariable Long courseId,
      @RequestParam(defaultValue = "txt") String format, HttpServletResponse response) throws IOException {
    if (!"txt".equals(format)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Expected txt");
    response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    response.setHeader(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"course-" + courseId + ".txt\"");
    response.setContentType("text/plain;charset=UTF-8");
    courses.writeText(user.getName(), courseId, response.getOutputStream());
  }

  @GetMapping("/api/lectures/{lectureId}/export")
  public ResponseEntity<?> export(Principal user, @PathVariable Long lectureId,
      @RequestParam(defaultValue = "txt") String format) {
    var response = ResponseEntity.ok().cacheControl(CacheControl.noStore());
    switch (format) {
      case "txt", "srt", "json" -> response.header(HttpHeaders.CONTENT_DISPOSITION,
          "attachment; filename=\"lecture-" + lectureId + "." + format + "\"");
      default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Expected txt, srt or json");
    }
    var detail = service.detail(user.getName(), lectureId);
    if ("json".equals(format)) {
      return response.contentType(MediaType.APPLICATION_JSON).body(detail);
    }
    boolean srt = "srt".equals(format);
    MediaType type = srt ? new MediaType("application", "x-subrip", StandardCharsets.UTF_8)
        : new MediaType("text", "plain", StandardCharsets.UTF_8);
    return response.contentType(type)
        .body(srt ? TranscriptExport.subtitles(detail) : TranscriptExport.text(detail));
  }
}
