package io.github.tianhaozhang332.transcript.model;

import io.github.tianhaozhang332.transcript.entity.LectureEntity;
import java.time.Instant;

public record LectureDto(Long id, Long courseId, String title, Instant startedAt, Instant endedAt,
                         boolean archived) {
  public LectureDto(LectureEntity e) {
    this(e.id(), e.courseId(), e.title(), e.startedAt(), e.endedAt(), e.archived());
  }
}
