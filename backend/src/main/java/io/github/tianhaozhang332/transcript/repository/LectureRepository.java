package io.github.tianhaozhang332.transcript.repository;

import io.github.tianhaozhang332.transcript.entity.LectureEntity;
import java.util.List;
import org.springframework.data.jdbc.repository.query.Modifying;
import org.springframework.data.jdbc.repository.query.Query;
import org.springframework.data.repository.ListCrudRepository;

public interface LectureRepository extends ListCrudRepository<LectureEntity, Long> {

  List<LectureEntity> findByTitle(String name);

  @Query("SELECT * FROM lectures WHERE title = :keyword")
  List<LectureEntity> search(String keyword);

  @Modifying
  @Query("UPDATE lectures SET title = :title WHERE id = :id")
  int rename(Long id, String title);

  @Modifying
  @Query("UPDATE lectures SET ended_at = CURRENT_TIMESTAMP WHERE id = :id AND ended_at IS NULL")
  int endIfActive(Long id);

  @Query("SELECT * FROM lectures WHERE course_id = :courseId ORDER BY started_at DESC ")
  List<LectureEntity> findByCourseIdOrderByStartedAtDesc(Long courseId);

}
