package io.github.tianhaozhang332.transcript.controller;

import io.github.tianhaozhang332.transcript.model.TermDto;
import io.github.tianhaozhang332.transcript.service.GlossaryService;
import java.security.Principal;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/courses/{courseId}/terms")
public class GlossaryController {
  private final GlossaryService service;

  public GlossaryController(GlossaryService service) {
    this.service = service;
  }

  @GetMapping
  public List<TermDto> list(Principal user, @PathVariable Long courseId) {
    return service.list(user.getName(), courseId);
  }

  @PutMapping
  public List<TermDto> replace(Principal user, @PathVariable Long courseId, @RequestBody List<TermDto> terms) {
    return service.replace(user.getName(), courseId, terms);
  }
}
