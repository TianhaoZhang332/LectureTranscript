package io.github.tianhaozhang332.transcript.model;

import com.fasterxml.jackson.annotation.JsonFormat;
import java.time.LocalTime;

public record MeetingDto(
    int day,
    @JsonFormat(pattern = "HH:mm") LocalTime start,
    @JsonFormat(pattern = "HH:mm") LocalTime end
) {}
