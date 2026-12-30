package io.github.tianhaozhang332.transcript.repository;

import io.github.tianhaozhang332.transcript.entity.LectureEntity;
import java.util.List;
import java.util.Optional;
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

  @Query(OWNED + " FOR UPDATE OF l")
  Optional<LectureEntity> lockOwned(Long id, String owner);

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
