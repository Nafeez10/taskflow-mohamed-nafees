package com.tasksetter.auth;

import com.tasksetter.shared.Db;
import com.tasksetter.shared.Timestamps;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class EmailVerificationRepository {

    private final JdbcClient db;

    EmailVerificationRepository(JdbcClient db) {
        this.db = db;
    }

    /** Must run in a transaction. Revokes first, because only one active token per user is allowed. */
    void createReplacingActive(UUID userId, String tokenHash, Instant expiresAt) {
        Instant now = Timestamps.now();
        db.sql("""
                UPDATE email_verification_tokens SET revoked_at = :now
                WHERE user_id = :userId AND used_at IS NULL AND revoked_at IS NULL
                """)
                .param("userId", userId)
                .param("now", Db.param(now))
                .update();
        db.sql("""
                INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at, created_at)
                VALUES (:id, :userId, :tokenHash, :expiresAt, :now)
                """)
                .param("id", UUID.randomUUID())
                .param("userId", userId)
                .param("tokenHash", tokenHash)
                .param("expiresAt", Db.param(expiresAt))
                .param("now", Db.param(now))
                .update();
    }

    Optional<EmailedToken> findByHash(String tokenHash) {
        return db.sql("""
                SELECT t.*, u.email, u.email_verified_at
                FROM email_verification_tokens t JOIN users u ON u.id = t.user_id
                WHERE t.token_hash = :tokenHash
                """)
                .param("tokenHash", tokenHash)
                .query(EmailedToken::map)
                .optional();
    }

    Optional<Instant> findLatestCreatedAt(UUID userId) {
        return db.sql("""
                SELECT created_at FROM email_verification_tokens
                WHERE user_id = :userId ORDER BY created_at DESC LIMIT 1
                """)
                .param("userId", userId)
                .query((rs, _) -> Db.instant(rs, "created_at"))
                .optional();
    }

    void markUsed(UUID id, Instant now) {
        Db.requireOne(db.sql("UPDATE email_verification_tokens SET used_at = :now WHERE id = :id")
                .param("id", id)
                .param("now", Db.param(now))
                .update());
    }
}
