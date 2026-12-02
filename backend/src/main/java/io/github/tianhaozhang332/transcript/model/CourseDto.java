package io.github.tianhaozhang332.transcript.model;

import io.github.tianhaozhang332.transcript.entity.CourseEntity;

public record CourseDto(Long id, String name) {
  public CourseDto(CourseEntity e) {
    this(e.id(), e.name());
  }
}
