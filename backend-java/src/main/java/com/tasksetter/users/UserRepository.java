package com.tasksetter.users;

import com.tasksetter.infrastructure.security.AuthUser;
import com.tasksetter.infrastructure.security.AuthUserLookup;
import com.tasksetter.shared.Db;
import com.tasksetter.shared.Text;
import com.tasksetter.shared.Timestamps;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class UserRepository implements AuthUserLookup {

    /** For queries that join users as {@code u}; read the result with {@link #mapUser}. */
    public static final String USER_COLUMNS = """
            u.id AS user_id, u.name AS user_name, u.username, u.email, u.email_verified_at,
            u.created_at AS user_created_at""";

    private static final String SELECT = "SELECT " + USER_COLUMNS + ", u.password_hash FROM users u ";

    private final JdbcClient db;

    UserRepository(JdbcClient db) {
        this.db = db;
    }

    public static AuthUser mapUser(ResultSet rs) throws SQLException {
        return new AuthUser(
                Db.uuid(rs, "user_id"),
                rs.getString("user_name"),
                rs.getString("username"),
                rs.getString("email"),
                Db.instant(rs, "email_verified_at"),
                Db.instant(rs, "user_created_at"));
    }

    private static UserAccount mapAccount(ResultSet rs, int row) throws SQLException {
        return new UserAccount(mapUser(rs), rs.getString("password_hash"));
    }

    @Override
    public Optional<AuthUser> findById(UUID id) {
        return db.sql(SELECT + "WHERE u.id = :id")
                .param("id", id)
                .query((rs, _) -> mapUser(rs))
                .optional();
    }

    public Optional<UserAccount> findByEmail(String email) {
        return db.sql(SELECT + "WHERE u.email = :email")
                .param("email", Text.normalize(email))
                .query(UserRepository::mapAccount)
                .optional();
    }

    public Optional<UserAccount> findByUsername(String username) {
        return db.sql(SELECT + "WHERE u.username = :username")
                .param("username", Text.normalize(username))
                .query(UserRepository::mapAccount)
                .optional();
    }

    /** At most one row can match: usernames cannot contain "@" and emails must. */
    public Optional<UserAccount> findByEmailOrUsername(String identifier) {
        return db.sql(SELECT + "WHERE u.email = :identifier OR u.username = :identifier")
                .param("identifier", Text.normalize(identifier))
                .query(UserRepository::mapAccount)
                .optional();
    }

    public AuthUser create(String name, String username, String email, String passwordHash, Instant emailVerifiedAt) {
        Instant now = Timestamps.now();
        AuthUser user = new AuthUser(
                UUID.randomUUID(), name, Text.normalize(username), Text.normalize(email), emailVerifiedAt, now);
        db.sql("""
                INSERT INTO users (id, name, username, email, password_hash, email_verified_at, created_at, updated_at)
                VALUES (:id, :name, :username, :email, :passwordHash, :emailVerifiedAt, :now, :now)
                """)
                .param("id", user.id())
                .param("name", user.name())
                .param("username", user.username())
                .param("email", user.email())
                .param("passwordHash", passwordHash)
                .param("emailVerifiedAt", Db.param(emailVerifiedAt))
                .param("now", Db.param(now))
                .update();
        return user;
    }

    public void markEmailVerified(UUID id, Instant now) {
        db.sql("""
                UPDATE users SET email_verified_at = :now, updated_at = :now
                WHERE id = :id AND email_verified_at IS NULL
                """)
                .param("id", id)
                .param("now", Db.param(now))
                .update();
    }

    /** Also verifies the email, since only its owner can have received the reset link. */
    public void resetPassword(UUID id, String passwordHash, Instant now) {
        Db.requireOne(db.sql("""
                UPDATE users
                SET password_hash = :passwordHash, email_verified_at = COALESCE(email_verified_at, :now), updated_at = :now
                WHERE id = :id
                """)
                .param("id", id)
                .param("passwordHash", passwordHash)
                .param("now", Db.param(now))
                .update());
    }
}
