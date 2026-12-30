package io.github.tianhaozhang332.transcript.service;

import io.github.tianhaozhang332.transcript.repository.GlossaryRepository;
import io.github.tianhaozhang332.transcript.repository.TranslationQueue;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class TranslationWorker {
  private static final Logger log = LoggerFactory.getLogger(TranslationWorker.class);
  private final TranslationQueue queue;
  private final GlossaryRepository glossary;
  private final Translator translator;

  public TranslationWorker(TranslationQueue queue, GlossaryRepository glossary, Translator translator) {
    this.queue = queue;
    this.glossary = glossary;
    this.translator = translator;
  }

  public boolean runOnce(boolean allowBackfill) {
    var next = queue.claim(allowBackfill);
    if (next.isEmpty()) {
      return false;
    }
    var job = next.get();
    String translation;
    long start = System.nanoTime();
    try {
      translation = Input.text(translator.translate(job.courseName(), job.textEn(),
          glossary.list(job.courseId())), "textZh", 16000);
    } catch (Exception ex) {
      log.warn("Translation failed for segment {} (attempt {})", job.segmentId(), job.attempt());
      queue.fail(job);
      if (ex instanceof InterruptedException) {
        Thread.currentThread().interrupt();
      }
      return true;
    }
    long translated = System.nanoTime();
    if (queue.complete(job, translation) == 1) {
      log.debug("Caption {} translated in {} ms, persisted in {} ms", job.segmentId(),
          (translated - start) / 1_000_000, (System.nanoTime() - translated) / 1_000_000);
    }
    return true;
  }
}
