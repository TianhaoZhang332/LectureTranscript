package io.github.tianhaozhang332.transcript.service;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

public final class Input {
  private Input() {}

  public static String text(String raw, String field, int maxLength) {
    String value = raw == null ? "" : raw.strip();
    if (value.isBlank() || value.indexOf(0) >= 0 || value.codePointCount(0, value.length()) > maxLength) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
          field + " must contain 1 to " + maxLength + " characters");
    }
    return value;
  }
}
