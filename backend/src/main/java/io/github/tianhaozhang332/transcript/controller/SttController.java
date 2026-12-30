package io.github.tianhaozhang332.transcript.controller;

import io.github.tianhaozhang332.transcript.service.LectureService;
import io.github.tianhaozhang332.transcript.service.SttTokenService;
import java.security.Principal;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class SttController {
  private final SttTokenService service;
  private final LectureService lectures;

  public SttController(SttTokenService service, LectureService lectures) {
    this.service = service;
    this.lectures = lectures;
  }

  @PostMapping("/api/stt/token")
  public ResponseEntity<SttTokenService.TokenResponse> issueToken(Principal user,
      @RequestParam(required = false) Long lectureId) {
    // Keep the legacy token endpoint usable, but recheck the live page's target before calling upstream.
    if (lectureId != null && lectures.requireLecture(user.getName(), lectureId).endedAt() != null) {
      throw ScheduleInput.badRequest("Lecture has already ended");
    }
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.issueToken());
  }
}
