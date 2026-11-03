package io.github.tianhaozhang332.transcript.repository;

import io.github.tianhaozhang332.transcript.entity.CourseEntity;
import java.util.List;
import org.springframework.data.jdbc.repository.query.Modifying;
import org.springframework.data.jdbc.repository.query.Query;
import org.springframework.data.repository.ListCrudRepository;

public interface CourseRepository extends ListCrudRepository<CourseEntity, Long> {
  List<CourseEntity> findByName(String name);

  @Query("SELECT * FROM courses WHERE name ILIKE :keyword")
  List<CourseEntity> search(String keyword);

  @Modifying
  @Query("UPDATE courses SET name = :name WHERE id = :id")
  int rename(Long id, String name);
}
