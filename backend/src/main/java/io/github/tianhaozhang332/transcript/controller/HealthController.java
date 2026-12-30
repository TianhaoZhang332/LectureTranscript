package io.github.tianhaozhang332.transcript.controller;

import javax.sql.DataSource;
import java.sql.SQLException;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HealthController {
  private final DataSource dataSource;

  public HealthController(DataSource dataSource) {
    this.dataSource = dataSource;
  }

  @GetMapping("/api/health")
  public ResponseEntity<Void> health() {
    try (var connection = dataSource.getConnection()) {
      if (connection.isValid(2)) {
        return ResponseEntity.ok().build();
      }
    } catch (SQLException ignored) {
      // A public readiness check should not expose database configuration or error details.
    }
    return ResponseEntity.status(503).build();
  }
}
