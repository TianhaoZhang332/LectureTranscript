package io.github.tianhaozhang332.transcript.repository;

import io.github.tianhaozhang332.transcript.entity.SegmentEntity;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jdbc.repository.query.Modifying;
import org.springframework.data.jdbc.repository.query.Query;
import org.springframework.data.repository.ListCrudRepository;

public interface SegmentRepository extends ListCrudRepository<SegmentEntity, Long> {
  @Query("SELECT * FROM segments WHERE lecture_id = :lectureId ORDER BY started_at, id")
  List<SegmentEntity> findByLectureIdOrderByStartedAt(Long lectureId);

  @Query("""
      SELECT * FROM segments WHERE lecture_id = :lectureId AND client_id IN (:clientIds)
      ORDER BY started_at, id
      """)
  List<SegmentEntity> findSubmitted(Long lectureId, Collection<UUID> clientIds);

  @Query("""
      SELECT * FROM segments WHERE lecture_id = :lectureId AND id IN (:ids)
      ORDER BY started_at, id
      """)
  List<SegmentEntity> findChanged(Long lectureId, Collection<Long> ids);

  default int insertIfAbsent(Long lectureId, UUID clientId, Instant startedAt, String textEn, String boundary) {
    return insertIfAbsent(lectureId, clientId, startedAt, textEn, boundary, null);
  }

  @Modifying
  @Query("""
      INSERT INTO segments (lecture_id, client_id, started_at, text_en, boundary_hint, ended_at)
      VALUES (:lectureId, :clientId, :startedAt, :textEn, :boundary, :endedAt)
      ON CONFLICT (client_id) DO NOTHING
      """)
  int insertIfAbsent(Long lectureId, UUID clientId, Instant startedAt, String textEn, String boundary, Instant endedAt);

  @Query("""
      SELECT * FROM segments
      WHERE lecture_id = :lectureId AND translation_status = 'DISABLED'
      ORDER BY started_at, id
      """)
  List<SegmentEntity> disabledForLecture(Long lectureId);

  @Modifying
  @Query("""
      UPDATE segments SET translation_status = 'PENDING', translation_due_at = now(), translation_attempts = 0,
          translation_backfill = true
      WHERE lecture_id = :lectureId AND translation_status = 'FAILED'
      """)
  int retryFailed(Long lectureId);

  @Modifying
  @Query("""
      UPDATE segments SET text_zh = :textZh, translation_status = 'COMPLETED'
      WHERE id = :id AND translation_status = 'DISABLED'
      """)
  int setDemoTranslation(String textZh, Long id);
}
