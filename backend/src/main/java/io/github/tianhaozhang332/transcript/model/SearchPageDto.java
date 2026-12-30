package io.github.tianhaozhang332.transcript.model;

import java.util.List;

public record SearchPageDto(List<SearchHitDto> items, boolean hasMore) {}
