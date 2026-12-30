package io.github.tianhaozhang332.transcript.controller;

import io.github.tianhaozhang332.transcript.model.SearchPageDto;
import io.github.tianhaozhang332.transcript.service.SearchService;
import java.security.Principal;
import org.springframework.web.bind.annotation.*;

@RestController
public class SearchController {
  private final SearchService service;

  public SearchController(SearchService service) {
    this.service = service;
  }

  @GetMapping("/api/search")
  public SearchPageDto search(Principal user, @RequestParam String q,
      @RequestParam(required = false) Long courseId, @RequestParam(required = false) Long lectureId,
      @RequestParam(defaultValue = "20") int limit, @RequestParam(defaultValue = "0") int offset) {
    return service.search(user.getName(), q, courseId, lectureId, limit, offset);
  }
}
