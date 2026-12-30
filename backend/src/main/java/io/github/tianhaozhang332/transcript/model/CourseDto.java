package io.github.tianhaozhang332.transcript.model;

import io.github.tianhaozhang332.transcript.entity.CourseEntity;
import java.util.List;

public record CourseDto(Long id, Long semesterId, String code, String name,
                        List<MeetingDto> meetings, boolean archived) {
  public CourseDto(CourseEntity e, List<MeetingDto> meetings) {
    this(e.id(), e.semesterId(), e.code(), e.name(), meetings, e.archived());
  }
}
