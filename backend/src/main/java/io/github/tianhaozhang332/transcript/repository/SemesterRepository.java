package io.github.tianhaozhang332.transcript.repository;

import io.github.tianhaozhang332.transcript.entity.SemesterEntity;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jdbc.repository.query.Modifying;
import org.springframework.data.jdbc.repository.query.Query;
import org.springframework.data.repository.ListCrudRepository;

public interface SemesterRepository extends ListCrudRepository<SemesterEntity, Long> {
  List<SemesterEntity> findByOwnerOrderByStartDateDescIdDesc(String owner);

  // Serialize changes to the active semester even when there is no semester row to lock yet.
  @Query("SELECT username FROM users WHERE username = :owner FOR NO KEY UPDATE")
  Optional<String> lockOwner(String owner);

  @Query("SELECT * FROM semesters WHERE id = :id AND owner = :owner FOR UPDATE")
  Optional<SemesterEntity> lockOwned(Long id, String owner);

  @Modifying
  @Query("UPDATE semesters SET active = false WHERE owner = :owner AND active")
  void clearActive(String owner);

  @Modifying
  @Query("""
      UPDATE semesters SET active = true WHERE id = (
        SELECT id FROM semesters WHERE owner = :owner ORDER BY start_date DESC, id DESC LIMIT 1
      )
      """)
  void activateLatest(String owner);
}
