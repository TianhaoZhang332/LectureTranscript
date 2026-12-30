package io.github.tianhaozhang332.transcript.model;

import io.github.tianhaozhang332.transcript.entity.LectureEntity;
import io.github.tianhaozhang332.transcript.entity.SegmentEntity;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

public record SegmentDto(Long id, UUID clientId, Instant startedAt, long offsetMs,
    String textEn, String textZh, String translationStatus, Long translationTargetId, Instant endedAt, long revision, String sentenceEn) {
  public SegmentDto(SegmentEntity s, LectureEntity l) {
    this(s.id(), s.clientId(), s.startedAt(), Duration.between(l.startedAt(), s.startedAt()).toMillis(),
        s.textEn(), s.textZh(), s.translationStatus(), s.translationTargetId(), s.endedAt(), s.revision(), s.translationInput());
  }
}
