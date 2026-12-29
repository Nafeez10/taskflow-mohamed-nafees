package com.tasksetter.projects;

import com.tasksetter.infrastructure.http.Field;
import com.tasksetter.infrastructure.security.AuthUser;
import com.tasksetter.projects.ProjectAccess.Project;
import com.tasksetter.shared.Db;
import com.tasksetter.shared.ProjectPermission;
import com.tasksetter.shared.Timestamps;
import com.tasksetter.users.UserRepository;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class ProjectRepository {

    private static final String SELECT_ACCESS = """
            SELECT p.*, o.owner_id AS org_owner_id,
                   ARRAY(SELECT c.user_id::text FROM project_contributors c WHERE c.project_id = p.id)
                       AS contributor_ids,
                   ARRAY(SELECT cp.permission::text FROM project_contributor_permissions cp
                         WHERE cp.project_id = p.id AND cp.user_id = :userId) AS permissions,
                   EXISTS (SELECT 1 FROM organization_member_permissions mp
                           WHERE mp.organization_id = p.organization_id AND mp.user_id = :userId
                             AND mp.permission = 'ORG_VIEW_ALL_PROJECTS') AS can_view_all
            FROM projects p
            JOIN organizations o ON o.id = p.organization_id
            """;

    private final JdbcClient db;
    private final ColumnRepository columns;

    ProjectRepository(JdbcClient db, ColumnRepository columns) {
        this.db = db;
        this.columns = columns;
    }

    Optional<ProjectAccess> findAccess(UUID projectId, UUID userId) {
        return db.sql(SELECT_ACCESS + "WHERE p.id = :projectId")
                .param("projectId", projectId)
                .param("userId", userId)
                .query((rs, _) -> mapAccess(rs, userId))
                .optional()
                .map(access -> access.with(columns.findByProjects(List.of(projectId))));
    }

    List<ProjectAccess> findInOrganization(UUID orgId, UUID userId, boolean includeAll) {
        List<ProjectAccess> projects = db.sql(SELECT_ACCESS + """
                WHERE p.organization_id = :orgId
                  AND (:includeAll OR p.owner_id = :userId
                       OR EXISTS (SELECT 1 FROM project_contributors c
                                  WHERE c.project_id = p.id AND c.user_id = :userId))
                ORDER BY p.created_at DESC
                """)
                .param("orgId", orgId)
                .param("userId", userId)
                .param("includeAll", includeAll)
                .query((rs, _) -> mapAccess(rs, userId))
                .list();

        Map<UUID, List<ProjectColumn>> columnsByProject =
                columns.findByProjects(projects.stream().map(access -> access.project().id()).toList()).stream()
                        .collect(Collectors.groupingBy(ProjectColumn::projectId));
        return projects.stream()
                .map(access -> access.with(columnsByProject.getOrDefault(access.project().id(), List.of())))
                .toList();
    }

    Optional<AuthUser> findOwner(UUID projectId) {
        return db.sql("SELECT " + UserRepository.USER_COLUMNS + """
                 FROM projects p JOIN users u ON u.id = p.owner_id WHERE p.id = :projectId
                """)
                .param("projectId", projectId)
                .query((rs, _) -> UserRepository.mapUser(rs))
                .optional();
    }

    List<ProjectContributor> findContributors(UUID projectId) {
        return db.sql("SELECT " + UserRepository.USER_COLUMNS + """
                , c.joined_at,
                       ARRAY(SELECT cp.permission::text FROM project_contributor_permissions cp
                             WHERE cp.project_id = c.project_id AND cp.user_id = c.user_id) AS permissions
                FROM project_contributors c JOIN users u ON u.id = c.user_id
                WHERE c.project_id = :projectId
                ORDER BY c.joined_at
                """)
                .param("projectId", projectId)
                .query((rs, _) -> new ProjectContributor(
                        UserRepository.mapUser(rs),
                        Db.instant(rs, "joined_at"),
                        Db.list(rs, "permissions", ProjectPermission::valueOf)))
                .list();
    }

    /** Unlike project access, does not count ORG_VIEW_ALL_PROJECTS: viewers cannot be given tasks. */
    public boolean isOwnerOrContributor(UUID projectId, UUID userId) {
        return db.sql("""
                SELECT EXISTS (
                    SELECT 1 FROM projects p JOIN organizations o ON o.id = p.organization_id
                    WHERE p.id = :projectId
                      AND (p.owner_id = :userId OR o.owner_id = :userId
                           OR EXISTS (SELECT 1 FROM project_contributors c
                                      WHERE c.project_id = p.id AND c.user_id = :userId)))
                """)
                .param("projectId", projectId)
                .param("userId", userId)
                .query(Boolean.class)
                .single();
    }

    Project create(UUID orgId, UUID orgOwnerId, String name, String description, UUID ownerId) {
        Instant now = Timestamps.now();
        Project project =
                new Project(UUID.randomUUID(), orgId, orgOwnerId, name, description, ownerId, now, now);
        db.sql("""
                INSERT INTO projects (id, organization_id, name, description, owner_id, created_at, updated_at)
                VALUES (:id, :orgId, :name, :description, :ownerId, :now, :now)
                """)
                .param("id", project.id())
                .param("orgId", orgId)
                .param("name", name)
                .param("description", description)
                .param("ownerId", ownerId)
                .param("now", Db.param(now))
                .update();
        return project;
    }

    /** Writes only the fields that are present, so that concurrent edits of different fields all survive. */
    Project update(UUID projectId, Field<String> name, Field<String> description) {
        return db.sql("""
                UPDATE projects p
                SET name = CASE WHEN :setName THEN :name ELSE p.name END,
                    description = CASE WHEN :setDescription THEN :description ELSE p.description END,
                    updated_at = :now
                FROM organizations o
                WHERE p.id = :projectId AND o.id = p.organization_id
                RETURNING p.*, o.owner_id AS org_owner_id
                """)
                .param("projectId", projectId)
                .param("setName", name.isPresent())
                .param("name", name.value())
                .param("setDescription", description.isPresent())
                .param("description", description.value())
                .param("now", Db.param(Timestamps.now()))
                .query((rs, _) -> mapProject(rs))
                .optional()
                .orElseThrow(Db::missing);
    }

    void delete(UUID projectId) {
        Db.requireOne(db.sql("DELETE FROM projects WHERE id = :projectId").param("projectId", projectId).update());
    }

    public void ensureContributor(UUID projectId, UUID userId) {
        db.sql("""
                INSERT INTO project_contributors (project_id, user_id, joined_at)
                VALUES (:projectId, :userId, :now)
                ON CONFLICT DO NOTHING
                """)
                .param("projectId", projectId)
                .param("userId", userId)
                .param("now", Db.param(Timestamps.now()))
                .update();
    }

    /** Must run in a transaction. */
    public void replacePermissions(UUID projectId, UUID userId, Collection<ProjectPermission> permissions) {
        // Without the lock, two simultaneous changes would store the union of both sets.
        db.sql("SELECT 1 FROM project_contributors WHERE project_id = :projectId AND user_id = :userId FOR UPDATE")
                .param("projectId", projectId)
                .param("userId", userId)
                .query()
                .listOfRows();
        db.sql("DELETE FROM project_contributor_permissions WHERE project_id = :projectId AND user_id = :userId")
                .param("projectId", projectId)
                .param("userId", userId)
                .update();
        db.sql("""
                INSERT INTO project_contributor_permissions (project_id, user_id, permission)
                SELECT :projectId, :userId, unnest(CAST(:permissions AS "ProjectPermission"[]))
                ON CONFLICT DO NOTHING
                """)
                .param("projectId", projectId)
                .param("userId", userId)
                .param("permissions", Db.array(permissions))
                .update();
    }

    /** Must run in a transaction. Also unassigns the contributor's tasks. */
    void removeContributor(UUID projectId, UUID userId) {
        db.sql("""
                DELETE FROM task_assignees a USING tasks t, project_columns c
                WHERE a.user_id = :userId AND t.id = a.task_id AND c.id = t.column_id AND c.project_id = :projectId
                """)
                .param("projectId", projectId)
                .param("userId", userId)
                .update();
        Db.requireOne(db.sql("DELETE FROM project_contributors WHERE project_id = :projectId AND user_id = :userId")
                .param("projectId", projectId)
                .param("userId", userId)
                .update());
    }

    /** Leaves the columns empty, to be loaded by a second query. */
    private static ProjectAccess mapAccess(ResultSet rs, UUID userId) throws SQLException {
        Project project = mapProject(rs);
        List<UUID> contributorIds = Db.list(rs, "contributor_ids", UUID::fromString);
        Set<ProjectPermission> permissions = EnumSet.noneOf(ProjectPermission.class);
        permissions.addAll(Db.list(rs, "permissions", ProjectPermission::valueOf));
        boolean canViewAll = rs.getBoolean("can_view_all");
        if (canViewAll) {
            permissions.add(ProjectPermission.PROJECT_VIEW);
        }
        boolean isEffectiveOwner = userId.equals(project.ownerId()) || userId.equals(project.orgOwnerId());
        return new ProjectAccess(project, isEffectiveOwner,
                isEffectiveOwner || canViewAll || contributorIds.contains(userId),
                List.copyOf(permissions), List.of(), contributorIds);
    }

    private static Project mapProject(ResultSet rs) throws SQLException {
        return new Project(
                Db.uuid(rs, "id"),
                Db.uuid(rs, "organization_id"),
                Db.uuid(rs, "org_owner_id"),
                rs.getString("name"),
                rs.getString("description"),
                Db.uuid(rs, "owner_id"),
                Db.instant(rs, "created_at"),
                Db.instant(rs, "updated_at"));
    }
}
