package io.github.tianhaozhang332.transcript.model;

import io.github.tianhaozhang332.transcript.entity.LectureEntity;
import io.github.tianhaozhang332.transcript.entity.SegmentEntity;
import java.time.Duration;
import java.time.Instant;

public record SegmentDto(Long id, Instant startedAt, long offsetMs, String textEn, String textZh) {
  public SegmentDto(SegmentEntity s, LectureEntity l) {
    this(
        s.id(),
        s.startedAt(),
        Duration.between(l.startedAt(), s.startedAt()).toMillis(),
        s.textEn(),
        s.textZh());
  }
}
