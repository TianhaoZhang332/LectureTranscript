package io.github.tianhaozhang332.transcript.repository;

import io.github.tianhaozhang332.transcript.entity.LectureEntity;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jdbc.repository.query.Modifying;
import org.springframework.data.jdbc.repository.query.Query;
import org.springframework.data.repository.ListCrudRepository;

public interface LectureRepository extends ListCrudRepository<LectureEntity, Long> {
  String OWNED = """
      SELECT l.* FROM lectures l JOIN courses c ON c.id = l.course_id
      WHERE l.id = :id AND c.owner = :owner
      """;

  @Query(OWNED)
  Optional<LectureEntity> findOwned(Long id, String owner);

  Optional<LectureEntity> findByCourseIdAndStartRequestId(Long courseId, UUID startRequestId);

  @Query("""
      SELECT l.* FROM lectures l JOIN courses c ON c.id = l.course_id
      WHERE c.owner = :owner AND l.ended_at IS NULL
      ORDER BY l.started_at DESC, l.id DESC
      """)
  List<LectureEntity> ongoing(String owner);

  @Query("""
      SELECT l.* FROM lectures l JOIN courses c ON c.id = l.course_id
      WHERE c.owner = :owner AND l.archived AND l.id < :beforeId
      ORDER BY l.id DESC LIMIT :size
      """)
  List<LectureEntity> archivedBefore(String owner, long beforeId, int size);

  @Query(OWNED + " FOR UPDATE OF l")
  Optional<LectureEntity> lockOwned(Long id, String owner);

  @Query("SELECT EXISTS (SELECT 1 FROM lectures WHERE course_id IN (:courseIds) AND ended_at IS NULL)")
  boolean hasUnfinished(List<Long> courseIds);

  @Modifying
  @Query("""
      UPDATE lectures l SET ended_at = greatest(clock_timestamp(), l.started_at)
      FROM courses c WHERE l.id = :id AND l.course_id = c.id
        AND c.owner = :owner AND l.ended_at IS NULL
      """)
  int endIfActive(Long id, String owner);

  @Query("SELECT * FROM lectures WHERE course_id = :courseId ORDER BY started_at DESC, id DESC")
  List<LectureEntity> findByCourseIdOrderByStartedAtDesc(Long courseId);
}
