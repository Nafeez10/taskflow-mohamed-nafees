package com.tasksetter.infrastructure.http;

import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class HealthController {

    private final JdbcClient db;

    HealthController(JdbcClient db) {
        this.db = db;
    }

    @GetMapping("/health")
    Map<String, String> health() {
        db.sql("SELECT id FROM users LIMIT 1").query().listOfRows();
        return Map.of("status", "ok", "database", "connected");
    }

    /** For the host's frequent checks: a query each time would use up the database quota. */
    @GetMapping("/livez")
    Map<String, String> live() {
        return Map.of("status", "ok");
    }
}
