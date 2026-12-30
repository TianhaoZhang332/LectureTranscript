package io.github.tianhaozhang332.transcript.entity;

import java.time.Instant;
import java.util.UUID;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.ReadOnlyProperty;
import org.springframework.data.relational.core.mapping.Table;

@Table("segments")
public record SegmentEntity(
    @Id Long id,
    Long lectureId,
    UUID clientId,
    Instant startedAt,
    String textEn,
    String textZh,
    @ReadOnlyProperty String translationStatus,
    @ReadOnlyProperty String boundaryHint,
    @ReadOnlyProperty Long translationTargetId,
    @ReadOnlyProperty String translationInput,
    @ReadOnlyProperty Instant endedAt,
    @ReadOnlyProperty long revision,
    @ReadOnlyProperty Instant createdAt
) {}
