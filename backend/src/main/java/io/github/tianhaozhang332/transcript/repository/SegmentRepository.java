package io.github.tianhaozhang332.transcript.repository;

import io.github.tianhaozhang332.transcript.entity.SegmentEntity;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jdbc.repository.query.Modifying;
import org.springframework.data.jdbc.repository.query.Query;
import org.springframework.data.repository.ListCrudRepository;

public interface SegmentRepository extends ListCrudRepository<SegmentEntity, Long> {
  List<SegmentEntity> findByLectureIdOrderByStartedAt(Long lectureId);

  @Modifying
  @Query("UPDATE segments SET text_zh = :textZh WHERE id = :id")
  int updateTranslation(String textZh, Long id);

  @Modifying
  @Query("""
    INSERT INTO segments (lecture_id, client_id, started_at, text_en)
    VALUES (:lectureId, :clientId, :startedAt, :textEn)
    ON CONFLICT (client_id) DO NOTHING
    """)
  int insertIfAbsent(Long lectureId, UUID clientId, Instant startedAt, String textEn);
}
