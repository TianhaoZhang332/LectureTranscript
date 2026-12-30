package io.github.tianhaozhang332.transcript.controller;

import io.github.tianhaozhang332.transcript.model.FinalSegment;
import io.github.tianhaozhang332.transcript.model.LectureDetailDto;
import io.github.tianhaozhang332.transcript.model.SegmentDto;
import io.github.tianhaozhang332.transcript.service.SegmentService;
import java.security.Principal;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/lectures/{lectureId}")
public class SegmentController {
  private final SegmentService service;

  public SegmentController(SegmentService service) {
    this.service = service;
  }

  public record Submission(List<FinalSegment> segments) {}
  public record Enqueued(int count) {}

  @PostMapping("/segments")
  public List<SegmentDto> submit(Principal user, @PathVariable Long lectureId, @RequestBody Submission request) {
    return service.submit(user.getName(), lectureId, request.segments());
  }

  @GetMapping
  public LectureDetailDto detail(Principal user, @PathVariable Long lectureId) {
    return service.detail(user.getName(), lectureId);
  }

  @GetMapping("/segments")
  public List<SegmentDto> lookup(Principal user, @PathVariable Long lectureId, @RequestParam List<UUID> clientIds) {
    return service.lookup(user.getName(), lectureId, clientIds);
  }

  @PostMapping("/translations")
  @ResponseStatus(HttpStatus.ACCEPTED)
  public Enqueued translate(Principal user, @PathVariable Long lectureId) {
    return new Enqueued(service.enqueueUntranslated(user.getName(), lectureId));
  }
}
