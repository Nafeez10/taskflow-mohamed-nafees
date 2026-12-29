package com.tasksetter.auth;

import com.tasksetter.shared.Db;
import com.tasksetter.shared.Timestamps;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class PasswordResetRepository {

    private final JdbcClient db;

    PasswordResetRepository(JdbcClient db) {
        this.db = db;
    }

    /**
     * Must run in a transaction. Replaces the active token if it was created by {@code supersedeUntil}.
     * Returns false if a newer one exists, meaning a concurrent request has just issued a link.
     */
    boolean createReplacingActive(UUID userId, String tokenHash, Instant expiresAt, Instant supersedeUntil) {
        Instant now = Timestamps.now();
        db.sql("""
                UPDATE password_reset_tokens SET revoked_at = :now
                WHERE user_id = :userId AND used_at IS NULL AND revoked_at IS NULL AND created_at <= :supersedeUntil
                """)
                .param("userId", userId)
                .param("supersedeUntil", Db.param(supersedeUntil))
                .param("now", Db.param(now))
                .update();
        return db.sql("""
                INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
                VALUES (:id, :userId, :tokenHash, :expiresAt, :now)
                ON CONFLICT DO NOTHING
                """)
                .param("id", UUID.randomUUID())
                .param("userId", userId)
                .param("tokenHash", tokenHash)
                .param("expiresAt", Db.param(expiresAt))
                .param("now", Db.param(now))
                .update() == 1;
    }

    Optional<EmailedToken> findByHash(String tokenHash) {
        return db.sql("""
                SELECT t.*, u.email, u.email_verified_at
                FROM password_reset_tokens t JOIN users u ON u.id = t.user_id
                WHERE t.token_hash = :tokenHash
                """)
                .param("tokenHash", tokenHash)
                .query(EmailedToken::map)
                .optional();
    }

    Optional<Instant> findLatestCreatedAt(UUID userId) {
        return db.sql("""
                SELECT created_at FROM password_reset_tokens
                WHERE user_id = :userId ORDER BY created_at DESC LIMIT 1
                """)
                .param("userId", userId)
                .query((rs, _) -> Db.instant(rs, "created_at"))
                .optional();
    }

    /** Returns false if the token was used or replaced in the meantime. */
    boolean consumeIfActive(UUID id, Instant now) {
        return db.sql("""
                UPDATE password_reset_tokens SET used_at = :now
                WHERE id = :id AND used_at IS NULL AND revoked_at IS NULL
                """)
                .param("id", id)
                .param("now", Db.param(now))
                .update() == 1;
    }
}
