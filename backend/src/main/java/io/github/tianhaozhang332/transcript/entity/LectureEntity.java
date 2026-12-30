package io.github.tianhaozhang332.transcript.entity;

import java.time.Instant;
import java.util.UUID;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.ReadOnlyProperty;
import org.springframework.data.relational.core.mapping.Table;

@Table("lectures")
public record LectureEntity(
    @Id Long id,
    Long courseId,
    String title,
    Instant startedAt,
    Instant endedAt,
    boolean archived,
    UUID startRequestId,
    @ReadOnlyProperty Instant createdAt
) {}
