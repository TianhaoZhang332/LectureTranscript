package io.github.tianhaozhang332.transcript.model;

import java.time.Instant;
import java.util.UUID;

public record FinalSegment(UUID clientId, Instant startedAt, String textEn, Boundary boundary, Instant endedAt) {
  public enum Boundary { AUTO, CONTINUE, PAUSE, FINAL }

  public FinalSegment {
    if (boundary == null) {
      boundary = Boundary.AUTO;
    }
  }

  public FinalSegment(UUID clientId, Instant startedAt, String textEn, Boundary boundary) {
    this(clientId, startedAt, textEn, boundary, null);
  }

  public FinalSegment(UUID clientId, Instant startedAt, String textEn) {
    this(clientId, startedAt, textEn, Boundary.AUTO);
  }
}
