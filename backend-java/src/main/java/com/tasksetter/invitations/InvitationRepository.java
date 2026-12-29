package com.tasksetter.invitations;

import com.tasksetter.shared.Db;
import com.tasksetter.shared.ProjectPermission;
import com.tasksetter.shared.Text;
import com.tasksetter.shared.Timestamps;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class InvitationRepository {

    private static final String SELECT = """
            SELECT i.*, p.name AS project_name, p.owner_id AS project_owner_id,
                   o.id AS org_id, o.name AS org_name, o.slug AS org_slug, o.owner_id AS org_owner_id,
                   u.name AS inviter_name, u.email AS inviter_email
            FROM project_invitations i
            JOIN projects p ON p.id = i.project_id
            JOIN organizations o ON o.id = p.organization_id
            JOIN users u ON u.id = i.invited_by_id
            """;

    private final JdbcClient db;

    InvitationRepository(JdbcClient db) {
        this.db = db;
    }

    Optional<Invitation> findById(UUID id) {
        return db.sql(SELECT + "WHERE i.id = :id")
                .param("id", id)
                .query(InvitationRepository::map)
                .optional();
    }

    public Optional<Invitation> findByTokenHash(String tokenHash) {
        return db.sql(SELECT + "WHERE i.token_hash = :tokenHash")
                .param("tokenHash", tokenHash)
                .query(InvitationRepository::map)
                .optional();
    }

    Optional<Invitation> findPending(UUID projectId, String email) {
        return db.sql(SELECT + "WHERE i.project_id = :projectId AND i.invitee_email = :email AND i.status = 'PENDING'")
                .param("projectId", projectId)
                .param("email", email)
                .query(InvitationRepository::map)
                .optional();
    }

    List<Invitation> findOpenByProject(UUID projectId) {
        return db.sql(SELECT + """
                WHERE i.project_id = :projectId AND i.status = 'PENDING' AND i.expires_at > :now
                ORDER BY i.created_at DESC
                """)
                .param("projectId", projectId)
                .param("now", Db.param(Timestamps.now()))
                .query(InvitationRepository::map)
                .list();
    }

    List<Invitation> findOpenByEmail(String email) {
        return db.sql(SELECT + """
                WHERE i.invitee_email = :email AND i.status = 'PENDING' AND i.expires_at > :now
                ORDER BY i.created_at DESC
                """)
                .param("email", Text.normalize(email))
                .param("now", Db.param(Timestamps.now()))
                .query(InvitationRepository::map)
                .list();
    }

    Invitation create(UUID projectId, UUID invitedById, String email, String tokenHash,
            ProjectPermission.Preset preset, Instant expiresAt) {
        UUID id = UUID.randomUUID();
        db.sql("""
                INSERT INTO project_invitations
                    (id, project_id, invited_by_id, invitee_email, token_hash, initial_preset, expires_at,
                     created_at, updated_at)
                VALUES (:id, :projectId, :invitedById, :email, :tokenHash, :preset::"ProjectRolePreset", :expiresAt,
                        :now, :now)
                """)
                .param("id", id)
                .param("projectId", projectId)
                .param("invitedById", invitedById)
                .param("email", email)
                .param("tokenHash", tokenHash)
                .param("preset", preset.name())
                .param("expiresAt", Db.param(expiresAt))
                .param("now", Db.param(Timestamps.now()))
                .update();
        return findById(id).orElseThrow(Db::missing);
    }

    /** Returns false if the invitation was no longer pending, so only one of several racers succeeds. */
    boolean closeIfPending(UUID id, InvitationStatus status) {
        return db.sql("""
                UPDATE project_invitations
                SET status = :status::"InvitationStatus", updated_at = :now,
                    accepted_at = CASE WHEN :status = 'ACCEPTED' THEN :now ELSE accepted_at END
                WHERE id = :id AND status = 'PENDING'
                """)
                .param("id", id)
                .param("status", status.name())
                .param("now", Db.param(Timestamps.now()))
                .update() == 1;
    }

    /** Invalidates the previous link. */
    Invitation replaceToken(UUID id, String tokenHash, Instant expiresAt) {
        Db.requireOne(db.sql("""
                UPDATE project_invitations SET token_hash = :tokenHash, expires_at = :expiresAt, updated_at = :now
                WHERE id = :id
                """)
                .param("id", id)
                .param("tokenHash", tokenHash)
                .param("expiresAt", Db.param(expiresAt))
                .param("now", Db.param(Timestamps.now()))
                .update());
        return findById(id).orElseThrow(Db::missing);
    }

    private static Invitation map(ResultSet rs, int row) throws SQLException {
        return new Invitation(
                Db.uuid(rs, "id"),
                new Invitation.Project(
                        Db.uuid(rs, "project_id"), rs.getString("project_name"), Db.uuid(rs, "project_owner_id")),
                new Invitation.Organization(
                        Db.uuid(rs, "org_id"), rs.getString("org_name"), rs.getString("org_slug"),
                        Db.uuid(rs, "org_owner_id")),
                new Invitation.Inviter(
                        Db.uuid(rs, "invited_by_id"), rs.getString("inviter_name"), rs.getString("inviter_email")),
                rs.getString("invitee_email"),
                ProjectPermission.Preset.valueOf(rs.getString("initial_preset")),
                InvitationStatus.valueOf(rs.getString("status")),
                Db.instant(rs, "expires_at"),
                Db.instant(rs, "created_at"));
    }
}
