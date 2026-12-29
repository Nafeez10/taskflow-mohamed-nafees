package com.tasksetter.organizations;

import com.tasksetter.infrastructure.http.Field;
import com.tasksetter.infrastructure.security.AuthUser;
import com.tasksetter.organizations.OrganizationAccess.Organization;
import com.tasksetter.shared.Db;
import com.tasksetter.shared.OrgPermission;
import com.tasksetter.shared.Timestamps;
import com.tasksetter.users.UserRepository;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class OrganizationRepository {

    private static final String SELECT_ACCESS = """
            SELECT o.*, m.user_id IS NOT NULL AS has_membership,
                   ARRAY(SELECT p.permission::text FROM organization_member_permissions p
                         WHERE p.organization_id = o.id AND p.user_id = :userId) AS permissions
            FROM organizations o
            LEFT JOIN organization_members m ON m.organization_id = o.id AND m.user_id = :userId
            """;

    private final JdbcClient db;

    OrganizationRepository(JdbcClient db) {
        this.db = db;
    }

    Optional<OrganizationAccess> findAccess(UUID orgId, UUID userId) {
        return db.sql(SELECT_ACCESS + "WHERE o.id = :orgId")
                .param("orgId", orgId)
                .param("userId", userId)
                .query((rs, _) -> mapAccess(rs, userId))
                .optional();
    }

    List<OrganizationAccess> findAllAccessible(UUID userId) {
        return db.sql(SELECT_ACCESS + "WHERE o.owner_id = :userId OR m.user_id IS NOT NULL ORDER BY o.created_at DESC")
                .param("userId", userId)
                .query((rs, _) -> mapAccess(rs, userId))
                .list();
    }

    boolean slugExists(String slug) {
        return db.sql("SELECT EXISTS (SELECT 1 FROM organizations WHERE slug = :slug)")
                .param("slug", slug)
                .query(Boolean.class)
                .single();
    }

    Optional<AuthUser> findOwner(UUID orgId) {
        return db.sql("SELECT " + UserRepository.USER_COLUMNS + """
                 FROM organizations o JOIN users u ON u.id = o.owner_id WHERE o.id = :orgId
                """)
                .param("orgId", orgId)
                .query((rs, _) -> UserRepository.mapUser(rs))
                .optional();
    }

    List<OrganizationMember> findMembers(UUID orgId) {
        return db.sql("SELECT " + UserRepository.USER_COLUMNS + """
                , m.joined_at,
                       ARRAY(SELECT p.permission::text FROM organization_member_permissions p
                             WHERE p.organization_id = m.organization_id AND p.user_id = m.user_id) AS permissions
                FROM organization_members m JOIN users u ON u.id = m.user_id
                WHERE m.organization_id = :orgId
                ORDER BY m.joined_at
                """)
                .param("orgId", orgId)
                .query((rs, _) -> new OrganizationMember(
                        UserRepository.mapUser(rs),
                        Db.instant(rs, "joined_at"),
                        Db.list(rs, "permissions", OrgPermission::valueOf)))
                .list();
    }

    List<AuthUser> searchMembers(UUID orgId, String text) {
        return db.sql("SELECT " + UserRepository.USER_COLUMNS + """
                 FROM users u
                WHERE (u.id = (SELECT owner_id FROM organizations WHERE id = :orgId)
                       OR EXISTS (SELECT 1 FROM organization_members m
                                  WHERE m.organization_id = :orgId AND m.user_id = u.id))
                  AND (u.email ILIKE :pattern OR u.name ILIKE :pattern OR u.username ILIKE :pattern)
                LIMIT 5
                """)
                .param("orgId", orgId)
                .param("pattern", "%" + text + "%")
                .query((rs, _) -> UserRepository.mapUser(rs))
                .list();
    }

    Organization create(String name, String slug, String description, UUID ownerId) {
        Instant now = Timestamps.now();
        Organization organization = new Organization(UUID.randomUUID(), name, slug, description, ownerId, now, now);
        db.sql("""
                INSERT INTO organizations (id, name, slug, description, owner_id, created_at, updated_at)
                VALUES (:id, :name, :slug, :description, :ownerId, :now, :now)
                """)
                .param("id", organization.id())
                .param("name", name)
                .param("slug", slug)
                .param("description", description)
                .param("ownerId", ownerId)
                .param("now", Db.param(now))
                .update();
        return organization;
    }

    /** Writes only the fields that are present, so that concurrent edits of different fields all survive. */
    Organization update(UUID orgId, Field<String> name, Field<String> description) {
        return db.sql("""
                UPDATE organizations
                SET name = CASE WHEN :setName THEN :name ELSE name END,
                    description = CASE WHEN :setDescription THEN :description ELSE description END,
                    updated_at = :now
                WHERE id = :orgId
                RETURNING *
                """)
                .param("orgId", orgId)
                .param("setName", name.isPresent())
                .param("name", name.value())
                .param("setDescription", description.isPresent())
                .param("description", description.value())
                .param("now", Db.param(Timestamps.now()))
                .query((rs, _) -> mapOrganization(rs))
                .optional()
                .orElseThrow(Db::missing);
    }

    void delete(UUID orgId) {
        Db.requireOne(db.sql("DELETE FROM organizations WHERE id = :orgId").param("orgId", orgId).update());
    }

    public void ensureMember(UUID orgId, UUID userId) {
        db.sql("""
                INSERT INTO organization_members (organization_id, user_id, joined_at)
                VALUES (:orgId, :userId, :now)
                ON CONFLICT DO NOTHING
                """)
                .param("orgId", orgId)
                .param("userId", userId)
                .param("now", Db.param(Timestamps.now()))
                .update();
    }

    /** Must run in a transaction. */
    void replacePermissions(UUID orgId, UUID userId, Collection<OrgPermission> permissions) {
        // Without the lock, two simultaneous changes would store the union of both sets.
        db.sql("SELECT 1 FROM organization_members WHERE organization_id = :orgId AND user_id = :userId FOR UPDATE")
                .param("orgId", orgId)
                .param("userId", userId)
                .query()
                .listOfRows();
        db.sql("DELETE FROM organization_member_permissions WHERE organization_id = :orgId AND user_id = :userId")
                .param("orgId", orgId)
                .param("userId", userId)
                .update();
        db.sql("""
                INSERT INTO organization_member_permissions (organization_id, user_id, permission)
                SELECT :orgId, :userId, unnest(CAST(:permissions AS "OrgPermission"[]))
                ON CONFLICT DO NOTHING
                """)
                .param("orgId", orgId)
                .param("userId", userId)
                .param("permissions", Db.array(permissions))
                .update();
    }

    /**
     * Must run in a transaction. Also hands the member's projects to the organization owner and removes
     * their assignments, project memberships and pending invitations.
     */
    void removeMember(UUID orgId, UUID userId) {
        for (String sql : List.of(
                """
                UPDATE projects SET owner_id = (SELECT owner_id FROM organizations WHERE id = :orgId), updated_at = :now
                WHERE organization_id = :orgId AND owner_id = :userId
                """,
                """
                DELETE FROM task_assignees a USING tasks t, project_columns c, projects p
                WHERE a.user_id = :userId AND t.id = a.task_id AND c.id = t.column_id AND p.id = c.project_id
                  AND p.organization_id = :orgId
                """,
                """
                DELETE FROM project_contributors c USING projects p
                WHERE c.user_id = :userId AND p.id = c.project_id AND p.organization_id = :orgId
                """,
                """
                UPDATE project_invitations i SET status = 'REVOKED', updated_at = :now
                FROM projects p, users u
                WHERE p.id = i.project_id AND p.organization_id = :orgId
                  AND u.id = :userId AND i.invitee_email = u.email AND i.status = 'PENDING'
                """)) {
            db.sql(sql)
                    .param("orgId", orgId)
                    .param("userId", userId)
                    .param("now", Db.param(Timestamps.now()))
                    .update();
        }
        Db.requireOne(db.sql("DELETE FROM organization_members WHERE organization_id = :orgId AND user_id = :userId")
                .param("orgId", orgId)
                .param("userId", userId)
                .update());
    }

    private static OrganizationAccess mapAccess(ResultSet rs, UUID userId) throws SQLException {
        Organization organization = mapOrganization(rs);
        boolean isOwner = organization.ownerId().equals(userId);
        return new OrganizationAccess(organization, isOwner, isOwner || rs.getBoolean("has_membership"),
                Db.list(rs, "permissions", OrgPermission::valueOf));
    }

    private static Organization mapOrganization(ResultSet rs) throws SQLException {
        return new Organization(
                Db.uuid(rs, "id"),
                rs.getString("name"),
                rs.getString("slug"),
                rs.getString("description"),
                Db.uuid(rs, "owner_id"),
                Db.instant(rs, "created_at"),
                Db.instant(rs, "updated_at"));
    }
}
