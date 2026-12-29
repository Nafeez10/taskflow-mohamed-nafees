package com.tasksetter.auth;

import com.tasksetter.shared.Db;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.UUID;

/** An email verification or password reset token, with its user's email. */
record EmailedToken(UUID id, UUID userId, String email, Instant emailVerifiedAt, Instant expiresAt,
        Instant usedAt, Instant revokedAt) {

    static EmailedToken map(ResultSet rs, int row) throws SQLException {
        return new EmailedToken(
                Db.uuid(rs, "id"),
                Db.uuid(rs, "user_id"),
                rs.getString("email"),
                Db.instant(rs, "email_verified_at"),
                Db.instant(rs, "expires_at"),
                Db.instant(rs, "used_at"),
                Db.instant(rs, "revoked_at"));
    }

    boolean isExpired() {
        return !expiresAt.isAfter(Instant.now());
    }
}
