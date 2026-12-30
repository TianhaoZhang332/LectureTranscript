package io.github.tianhaozhang332.transcript.model;

public record SearchHitDto(Long courseId, String courseName, Long lectureId, String lectureTitle,
    SegmentDto segment) {}
