package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.entity.SemesterEntity;
import io.github.tianhaozhang332.transcript.model.SemesterDto;
import io.github.tianhaozhang332.transcript.repository.CourseRepository;
import io.github.tianhaozhang332.transcript.repository.SemesterRepository;
import java.time.LocalDate;
import java.util.List;
import java.util.NoSuchElementException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SemesterService {
  private final SemesterRepository semesters;
  private final CourseRepository courses;
  private final LectureService lectures;

  public SemesterService(SemesterRepository semesters, CourseRepository courses, LectureService lectures) {
    this.semesters = semesters;
    this.courses = courses;
    this.lectures = lectures;
  }

  public List<SemesterDto> list(String owner) {
    return semesters.findByOwnerOrderByStartDateDescIdDesc(owner).stream().map(SemesterDto::new).toList();
  }

  @Transactional
  public SemesterDto create(String owner, String name, LocalDate startDate) {
    lockOwner(owner);
    semesters.clearActive(owner);
    return new SemesterDto(semesters.save(new SemesterEntity(null, owner, name, startDate, true, null)));
  }

  @Transactional
  public SemesterDto update(String owner, Long id, String name, LocalDate startDate, boolean activate) {
    lockOwner(owner);
    var current = lockSemester(owner, id);
    if (activate && !current.active()) {
      semesters.clearActive(owner);
    }
    return new SemesterDto(semesters.save(new SemesterEntity(id, owner,
        name == null ? current.name() : name, startDate == null ? current.startDate() : startDate,
        activate || current.active(), current.createdAt())));
  }

  @Transactional
  public void delete(String owner, Long id) {
    lockOwner(owner);
    var current = lockSemester(owner, id);
    // Lock in ID order, then check in a fresh statement so even a just-committed start is visible.
    lectures.requireEnded(courses.lockInSemester(id, owner));
    semesters.deleteById(id);
    if (current.active()) {
      semesters.activateLatest(owner);
    }
  }

  SemesterEntity lockSemester(String owner, Long id) {
    return semesters.lockOwned(id, owner).orElseThrow(() -> new NoSuchElementException("Semester not found"));
  }

  private void lockOwner(String owner) {
    semesters.lockOwner(owner).orElseThrow(() -> new NoSuchElementException("Account not found"));
  }
}
