package io.github.tianhaozhang332.transcript.service;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Semaphore;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** Only wake-up signals are queued in memory. PostgreSQL owns every actual job. */
public final class TranslationDispatcher implements AutoCloseable {
  public record Queued(int count) {}

  private final TranslationWorker worker;
  private final ThreadPoolExecutor executor;
  private final Semaphore backfillSlots;

  public TranslationDispatcher(TranslationWorker worker, int concurrency) {
    if (concurrency < 1 || concurrency > 16) {
      throw new IllegalArgumentException("Translation workers must be in [1,16]");
    }
    this.worker = worker;
    // Reserve capacity for live captions even if every historical request is slow.
    backfillSlots = new Semaphore(Math.max(1, concurrency - 1));
    // If both the slots and signal queue are full, a pending drain will see the committed work.
    executor = new ThreadPoolExecutor(concurrency, concurrency, 0, TimeUnit.MILLISECONDS,
        new ArrayBlockingQueue<>(concurrency), Thread.ofPlatform().name("translate-", 1).factory(),
        new ThreadPoolExecutor.DiscardPolicy());
  }

  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
  public void committed(Queued event) {
    wake(event.count());
  }

  @Scheduled(fixedDelayString = "${app.translation.poll-ms:1000}")
  public void recover() {
    wake(1);
  }

  private void wake(int count) {
    for (int i = 0; i < Math.min(count, executor.getMaximumPoolSize()); i++) {
      executor.execute(this::drain);
    }
  }

  private void drain() {
    while (!executor.isShutdown() && !Thread.currentThread().isInterrupted()) {
      boolean allowBackfill = backfillSlots.tryAcquire();
      try {
        if (!worker.runOnce(allowBackfill)) {
          return;
        }
      } finally {
        if (allowBackfill) {
          backfillSlots.release();
        }
      }
    }
  }

  @Override
  public void close() {
    executor.close();
  }
}
