package io.github.tianhaozhang332.transcript.model;

import java.util.List;

public record LecturePageDto(List<LectureDto> items, boolean hasMore) {}
