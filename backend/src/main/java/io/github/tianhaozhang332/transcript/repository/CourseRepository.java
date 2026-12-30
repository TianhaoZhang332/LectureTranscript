package io.github.tianhaozhang332.transcript.repository;

import io.github.tianhaozhang332.transcript.entity.CourseEntity;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jdbc.repository.query.Query;
import org.springframework.data.repository.ListCrudRepository;

public interface CourseRepository extends ListCrudRepository<CourseEntity, Long> {
  List<CourseEntity> findByOwnerOrderByIdDesc(String owner);

  boolean existsByIdAndOwner(Long id, String owner);

  @Query("SELECT * FROM courses WHERE id = :id AND owner = :owner FOR UPDATE")
  Optional<CourseEntity> lockOwned(Long id, String owner);
}
