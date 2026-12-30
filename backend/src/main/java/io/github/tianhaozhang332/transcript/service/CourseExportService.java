package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.repository.CourseRepository;
import io.github.tianhaozhang332.transcript.repository.TranscriptExportRepository;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.NoSuchElementException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CourseExportService {
  private final CourseRepository courses;
  private final TranscriptExportRepository transcripts;

  public CourseExportService(CourseRepository courses, TranscriptExportRepository transcripts) {
    this.courses = courses;
    this.transcripts = transcripts;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public void writeText(String owner, Long courseId, OutputStream stream) throws IOException {
    if (!courses.existsByIdAndOwner(courseId, owner)) throw new NoSuchElementException("Course not found");
    var writer = new BufferedWriter(new OutputStreamWriter(stream, StandardCharsets.UTF_8));
    var output = new CourseText(writer);
    try {
      transcripts.forEachRow(owner, courseId, output::write);
      writer.flush();
    } catch (UncheckedIOException failure) {
      throw failure.getCause();
    }
  }

  private static final class CourseText {
    private final BufferedWriter writer;
    private long previous;

    CourseText(BufferedWriter writer) {
      this.writer = writer;
    }

    void write(TranscriptExportRepository.Row row) {
      try {
        if (previous != row.lectureId()) {
          if (previous != 0) writer.write("\n\n");
          writer.write(row.title());
          writer.write("\n\n");
          previous = row.lectureId();
        }
        if (row.textEn() != null) {
          writer.write(TranscriptExport.textRow(row.offsetMs(), row.textEn(), row.textZh()));
        }
      } catch (IOException failure) {
        throw new UncheckedIOException(failure);
      }
    }
  }
}
