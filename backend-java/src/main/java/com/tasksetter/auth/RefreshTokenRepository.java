package com.tasksetter.auth;

import com.tasksetter.shared.Db;
import com.tasksetter.shared.Timestamps;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** A family is one login session; each refresh replaces its current token with a new one. */
@Repository
class RefreshTokenRepository {

    record RefreshToken(UUID id, UUID familyId, UUID userId, Instant expiresAt, Instant revokedAt,
            UUID replacedById, Instant familyRevokedAt) {}

    private final JdbcClient db;

    RefreshTokenRepository(JdbcClient db) {
        this.db = db;
    }

    /** Must run in a transaction. */
    void createSession(UUID userId, String userAgent, String tokenHash, Instant expiresAt) {
        UUID familyId = UUID.randomUUID();
        db.sql("""
                INSERT INTO refresh_token_families (id, user_id, user_agent, created_at)
                VALUES (:id, :userId, :userAgent, :now)
                """)
                .param("id", familyId)
                .param("userId", userId)
                .param("userAgent", userAgent)
                .param("now", Db.param(Timestamps.now()))
                .update();
        insertToken(UUID.randomUUID(), familyId, tokenHash, expiresAt);
    }

    Optional<RefreshToken> findByHash(String tokenHash) {
        return db.sql("""
                SELECT t.id, t.family_id, f.user_id, t.expires_at, t.revoked_at, t.replaced_by_id,
                       f.revoked_at AS family_revoked_at
                FROM refresh_tokens t
                JOIN refresh_token_families f ON f.id = t.family_id
                WHERE t.token_hash = :tokenHash
                """)
                .param("tokenHash", tokenHash)
                .query((rs, _) -> new RefreshToken(
                        Db.uuid(rs, "id"),
                        Db.uuid(rs, "family_id"),
                        Db.uuid(rs, "user_id"),
                        Db.instant(rs, "expires_at"),
                        Db.instant(rs, "revoked_at"),
                        Db.uuid(rs, "replaced_by_id"),
                        Db.instant(rs, "family_revoked_at")))
                .optional();
    }

    /** Must run in a transaction. Returns false if another request rotated the token first. */
    boolean rotate(RefreshToken old, String newTokenHash, Instant newExpiresAt) {
        UUID newTokenId = UUID.randomUUID();
        // Claim the old token first: a concurrent rotation blocks on this row, then matches nothing.
        int claimed = db.sql("""
                UPDATE refresh_tokens SET revoked_at = :now, replaced_by_id = :newTokenId
                WHERE id = :id AND revoked_at IS NULL
                """)
                .param("id", old.id())
                .param("newTokenId", newTokenId)
                .param("now", Db.param(Timestamps.now()))
                .update();
        if (claimed != 1) {
            return false;
        }
        insertToken(newTokenId, old.familyId(), newTokenHash, newExpiresAt);
        return true;
    }

    void revokeFamily(UUID familyId) {
        db.sql("UPDATE refresh_token_families SET revoked_at = :now WHERE id = :id AND revoked_at IS NULL")
                .param("id", familyId)
                .param("now", Db.param(Timestamps.now()))
                .update();
    }

    void revokeAllForUser(UUID userId) {
        db.sql("UPDATE refresh_token_families SET revoked_at = :now WHERE user_id = :userId AND revoked_at IS NULL")
                .param("userId", userId)
                .param("now", Db.param(Timestamps.now()))
                .update();
    }

    private void insertToken(UUID id, UUID familyId, String tokenHash, Instant expiresAt) {
        db.sql("""
                INSERT INTO refresh_tokens (id, family_id, token_hash, expires_at, created_at)
                VALUES (:id, :familyId, :tokenHash, :expiresAt, :now)
                """)
                .param("id", id)
                .param("familyId", familyId)
                .param("tokenHash", tokenHash)
                .param("expiresAt", Db.param(expiresAt))
                .param("now", Db.param(Timestamps.now()))
                .update();
    }
}
