package io.github.tianhaozhang332.transcript.entity;

import java.time.Instant;
import java.time.LocalDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.ReadOnlyProperty;
import org.springframework.data.relational.core.mapping.Table;

@Table("semesters")
public record SemesterEntity(
    @Id Long id,
    String owner,
    String name,
    LocalDate startDate,
    boolean active,
    @ReadOnlyProperty Instant createdAt
) {}
