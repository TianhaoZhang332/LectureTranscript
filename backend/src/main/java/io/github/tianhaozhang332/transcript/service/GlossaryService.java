package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.model.TermDto;
import io.github.tianhaozhang332.transcript.repository.CourseRepository;
import io.github.tianhaozhang332.transcript.repository.GlossaryRepository;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.NoSuchElementException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class GlossaryService {
  private final CourseRepository courses;
  private final GlossaryRepository glossary;

  public GlossaryService(CourseRepository courses, GlossaryRepository glossary) {
    this.courses = courses;
    this.glossary = glossary;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public List<TermDto> list(String owner, Long courseId) {
    if (!courses.existsByIdAndOwner(courseId, owner)) {
      throw new NoSuchElementException("Course not found");
    }
    return glossary.list(courseId);
  }

  @Transactional
  public List<TermDto> replace(String owner, Long courseId, List<TermDto> terms) {
    courses.lockOrThrow(courseId, owner);
    if (terms.size() > 100) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "At most 100 terms per course");
    }
    var seen = new HashSet<String>();
    var normalized = new ArrayList<TermDto>();
    for (TermDto term : terms) {
      if (term == null) {
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Missing term");
      }
      String en = Input.text(term.textEn(), "textEn", 50);
      String zh = term.textZh() == null || term.textZh().isBlank()
          ? null : Input.text(term.textZh(), "textZh", 50);
      if (!seen.add(en.toLowerCase(Locale.ROOT))) {
        throw duplicate();
      }
      normalized.add(new TermDto(en, zh));
    }
    try {
      glossary.replace(courseId, normalized);
    } catch (DuplicateKeyException ex) {
      throw duplicate();
    }
    return normalized;
  }

  private static ResponseStatusException duplicate() {
    return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Duplicate English term");
  }
}
