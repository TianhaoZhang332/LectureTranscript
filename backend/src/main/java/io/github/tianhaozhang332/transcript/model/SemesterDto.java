package io.github.tianhaozhang332.transcript.model;

import io.github.tianhaozhang332.transcript.entity.SemesterEntity;
import java.time.LocalDate;

public record SemesterDto(Long id, String name, LocalDate startDate, boolean active) {
  public SemesterDto(SemesterEntity e) {
    this(e.id(), e.name(), e.startDate(), e.active());
  }
}
