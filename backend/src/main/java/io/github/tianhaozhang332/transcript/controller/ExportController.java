package io.github.tianhaozhang332.transcript.controller;

import io.github.tianhaozhang332.transcript.service.SegmentService;
import io.github.tianhaozhang332.transcript.service.TranscriptExport;
import java.nio.charset.StandardCharsets;
import java.security.Principal;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class ExportController {
  private final SegmentService service;

  public ExportController(SegmentService service) {
    this.service = service;
  }

  @GetMapping("/api/lectures/{lectureId}/export")
  public ResponseEntity<?> export(Principal user, @PathVariable Long lectureId,
      @RequestParam(defaultValue = "txt") String format) {
    var detail = service.detail(user.getName(), lectureId);
    var response = ResponseEntity.ok();
    switch (format) {
      case "txt", "srt", "json" -> response.header(HttpHeaders.CONTENT_DISPOSITION,
          "attachment; filename=\"lecture-" + lectureId + "." + format + "\"");
      default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Expected txt, srt or json");
    }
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
