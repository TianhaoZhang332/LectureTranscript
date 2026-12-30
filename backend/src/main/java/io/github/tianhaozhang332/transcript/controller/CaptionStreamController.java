package io.github.tianhaozhang332.transcript.controller;

import io.github.tianhaozhang332.transcript.service.CaptionStream;
import jakarta.servlet.http.HttpSession;
import java.security.Principal;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
public class CaptionStreamController {
  private final CaptionStream stream;

  public CaptionStreamController(CaptionStream stream) {
    this.stream = stream;
  }

  @GetMapping(value = "/api/lectures/{lectureId}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  public ResponseEntity<SseEmitter> events(Principal user, @PathVariable long lectureId, HttpSession session) {
    var emitter = stream.subscribe(user.getName(), lectureId, session);
    return ResponseEntity.ok().cacheControl(CacheControl.noStore().noTransform())
        .header("X-Accel-Buffering", "no").body(emitter);
  }
}
