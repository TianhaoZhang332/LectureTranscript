package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.model.LectureDetailDto;
import io.github.tianhaozhang332.transcript.model.SegmentDto;
import java.time.Duration;
import java.util.Locale;

public final class TranscriptExport {
  private TranscriptExport() {}

  public static String text(LectureDetailDto detail) {
    var out = new StringBuilder();
    out.append(detail.lecture().title()).append("\n\n");
    for (SegmentDto row : detail.segments()) {
      out.append(textRow(row.offsetMs(), row.textEn(), row.textZh()));
    }
    return out.toString();
  }

  static String textRow(long offsetMs, String textEn, String textZh) {
    return "[" + time(offsetMs, '.') + "] " + textEn + "\n" + (textZh == null ? "" : textZh + "\n") + "\n";
  }

  public static String subtitles(LectureDetailDto detail) {
    var out = new StringBuilder();
    var rows = detail.segments();
    var lecture = detail.lecture();
    long end = lecture.endedAt() == null ? Long.MAX_VALUE
        : Duration.between(lecture.startedAt(), lecture.endedAt()).toMillis();
    for (int i = 0; i < rows.size(); i++) {
      SegmentDto row = rows.get(i);
      long start = row.offsetMs();
      // Keep cues readable through short pauses, including older rows without a word-end time.
      long next = i + 1 < rows.size() ? rows.get(i + 1).offsetMs() : end;
      long stop = Math.max(start + 1, Math.min(start + 5000, next));
      out.append(i + 1).append("\r\n").append(time(start, ',')).append(" --> ")
          .append(time(stop, ',')).append("\r\n").append(line(row.textEn())).append("\r\n");
      if (row.textZh() != null) {
        out.append(line(row.textZh())).append("\r\n");
      }
      out.append("\r\n");
    }
    return out.toString();
  }

  private static String time(long ms, char separator) {
    return String.format(Locale.ROOT, "%02d:%02d:%02d%c%03d",
        ms / 3600000, ms / 60000 % 60, ms / 1000 % 60, separator, ms % 1000);
  }

  private static String line(String text) {
    return text.replaceAll("\\R+", " ");
  }
}
