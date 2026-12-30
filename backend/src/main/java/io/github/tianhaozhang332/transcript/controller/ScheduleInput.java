package io.github.tianhaozhang332.transcript.controller;

import io.github.tianhaozhang332.transcript.model.MeetingDto;
import io.github.tianhaozhang332.transcript.service.Input;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;

/** Only omitted PATCH fields mean "unchanged". Reject nulls and implicit JSON type conversions. */
final class ScheduleInput {
  private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("HH:mm")
      .withResolverStyle(ResolverStyle.STRICT);

  private ScheduleInput() {}

  static void fields(JsonNode body, String... allowed) {
    if (!body.isObject() || body.isEmpty() || !Set.of(allowed).containsAll(body.propertyNames())) {
      throw badRequest("Expected an object with fields from " + String.join(", ", allowed));
    }
  }

  static String text(JsonNode body, String field, int maxLength) {
    return Input.text(string(body, field), field, maxLength);
  }

  private static String string(JsonNode body, String field) {
    var value = body.path(field);
    if (!value.isString()) throw badRequest(field + " must be a string");
    return value.stringValue();
  }

  static Boolean flag(JsonNode body, String field) {
    if (!body.has(field)) return null;
    var value = body.get(field);
    if (!value.isBoolean()) throw badRequest(field + " must be a boolean");
    return value.booleanValue();
  }

  static UUID requestId(JsonNode body) {
    if (!body.has("requestId")) return null;
    String value = string(body, "requestId");
    try {
      var id = UUID.fromString(value);
      if (id.toString().equalsIgnoreCase(value)) return id;
    } catch (IllegalArgumentException ignored) {
      // Reject both malformed UUIDs and abbreviated representations.
    }
    throw badRequest("requestId must be a UUID");
  }

  static LocalDate startDate(JsonNode body) {
    String date = string(body, "startDate");
    if (date.length() != 10 || date.startsWith("0000")) throw badRequest("startDate must be YYYY-MM-DD");
    try {
      return LocalDate.parse(date);
    } catch (DateTimeParseException invalid) {
      throw badRequest("startDate must be a valid YYYY-MM-DD date");
    }
  }

  static long semesterId(JsonNode body) {
    var id = body.path("semesterId");
    if (!id.isIntegralNumber() || !id.canConvertToLong()) throw badRequest("semesterId must be an integer");
    return id.longValue();
  }

  static List<MeetingDto> meetings(JsonNode body) {
    var values = body.path("meetings");
    if (!values.isArray()) throw badRequest("meetings must be an array");
    var meetings = new ArrayList<MeetingDto>();
    for (var item : values) {
      fields(item, "day", "start", "end");
      var day = item.path("day");
      if (!day.isIntegralNumber() || !day.canConvertToInt() || day.intValue() < 1 || day.intValue() > 7) {
        throw badRequest("day must be an integer between 1 and 7");
      }
      var start = time(item, "start");
      var end = time(item, "end");
      if (!end.isAfter(start)) throw badRequest("end must be later than start");
      meetings.add(new MeetingDto(day.intValue(), start, end));
    }
    return meetings;
  }

  private static LocalTime time(JsonNode item, String field) {
    try {
      return LocalTime.parse(string(item, field), CLOCK);
    } catch (DateTimeParseException invalid) {
      throw badRequest(field + " must be HH:mm");
    }
  }

  static ResponseStatusException badRequest(String detail) {
    return new ResponseStatusException(HttpStatus.BAD_REQUEST, detail);
  }
}
