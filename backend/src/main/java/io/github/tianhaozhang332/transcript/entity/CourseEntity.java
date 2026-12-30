package io.github.tianhaozhang332.transcript.entity;

import java.time.Instant;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.ReadOnlyProperty;
import org.springframework.data.relational.core.mapping.Table;

@Table("courses")
public record CourseEntity(
    @Id Long id,
    String name,
    String owner,
    @ReadOnlyProperty Instant createdAt
) {}
