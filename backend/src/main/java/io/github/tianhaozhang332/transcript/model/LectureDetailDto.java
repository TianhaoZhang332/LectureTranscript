package io.github.tianhaozhang332.transcript.model;

import io.github.tianhaozhang332.transcript.entity.LectureEntity;
import java.util.List;

public record LectureDetailDto(LectureDto lecture, List<SegmentDto> segments) {
  public LectureDetailDto(LectureEntity e, List<SegmentDto> segments) {
    this(new LectureDto(e), segments);
  }
}
