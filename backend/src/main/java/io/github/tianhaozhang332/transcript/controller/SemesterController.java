package io.github.tianhaozhang332.transcript.controller;

import static io.github.tianhaozhang332.transcript.controller.ScheduleInput.*;

import io.github.tianhaozhang332.transcript.model.SemesterDto;
import io.github.tianhaozhang332.transcript.service.SemesterService;
import java.security.Principal;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api/semesters")
public class SemesterController {
  private final SemesterService semesters;

  public SemesterController(SemesterService semesters) {
    this.semesters = semesters;
  }

  @GetMapping
  public List<SemesterDto> list(Principal user) {
    return semesters.list(user.getName());
  }

  @PostMapping
  @ResponseStatus(HttpStatus.CREATED)
  public SemesterDto create(Principal user, @RequestBody JsonNode body) {
    fields(body, "name", "startDate");
    return semesters.create(user.getName(), text(body, "name", 50), startDate(body));
  }

  @PatchMapping("/{id}")
  public SemesterDto update(Principal user, @PathVariable Long id, @RequestBody JsonNode body) {
    fields(body, "name", "startDate", "active");
    Boolean active = flag(body, "active");
    if (Boolean.FALSE.equals(active)) throw badRequest("active can only be set to true");
    return semesters.update(user.getName(), id,
        body.has("name") ? text(body, "name", 50) : null,
        body.has("startDate") ? startDate(body) : null, Boolean.TRUE.equals(active));
  }

  @DeleteMapping("/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void delete(Principal user, @PathVariable Long id) {
    semesters.delete(user.getName(), id);
  }
}
