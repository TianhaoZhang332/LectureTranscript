package io.github.tianhaozhang332.transcript.dbcheck;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class DbCheckController {
    private final JdbcClient jdbcClient;

    public DbCheckController(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    @GetMapping("/db-check")
    public String check() {
        return jdbcClient.sql("SELECT current_database() || ' / ' || version()")
                .query(String.class)
                .single();
    }
}
