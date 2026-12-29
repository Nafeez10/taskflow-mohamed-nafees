package com.tasksetter.tasks;

import com.tasksetter.infrastructure.http.Field;
import com.tasksetter.projects.ColumnTasks;
import com.tasksetter.shared.Db;
import com.tasksetter.shared.Timestamps;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class TaskRepository implements ColumnTasks {

    private static final String SELECT = """
            SELECT t.*, c.slug AS column_slug, c.name AS column_name, p.id AS project_id, p.name AS project_name,
                   o.id AS org_id, o.name AS org_name,
                   ARRAY(SELECT a.user_id::text FROM task_assignees a WHERE a.task_id = t.id ORDER BY a.assigned_at)
                       AS assignee_ids
            FROM tasks t
            JOIN project_columns c ON c.id = t.column_id
            JOIN projects p ON p.id = c.project_id
            JOIN organizations o ON o.id = p.organization_id
            """;

    private final JdbcClient db;

    TaskRepository(JdbcClient db) {
        this.db = db;
    }

    Optional<Task> findById(UUID taskId) {
        return db.sql(SELECT + "WHERE t.id = :taskId").param("taskId", taskId).query(TaskRepository::map).optional();
    }

    /** {@code columnSlug} and {@code assigneeId} are optional filters. */
    List<Task> findByProject(UUID projectId, String columnSlug, UUID assigneeId) {
        return db.sql(SELECT + """
                WHERE p.id = :projectId
                  AND (CAST(:columnSlug AS text) IS NULL OR c.slug = :columnSlug)
                  AND (CAST(:assigneeId AS uuid) IS NULL OR EXISTS (
                      SELECT 1 FROM task_assignees a WHERE a.task_id = t.id AND a.user_id = CAST(:assigneeId AS uuid)))
                ORDER BY t.position, t.created_at
                """)
                .param("projectId", projectId)
                .param("columnSlug", columnSlug)
                .param("assigneeId", assigneeId)
                .query(TaskRepository::map)
                .list();
    }

    /** Leaves out tasks in projects the user has since lost access to. */
    List<Task> findAssignedTo(UUID userId, UUID organizationId) {
        return db.sql(SELECT + """
                WHERE EXISTS (SELECT 1 FROM task_assignees a WHERE a.task_id = t.id AND a.user_id = :userId)
                  AND (CAST(:organizationId AS uuid) IS NULL OR o.id = CAST(:organizationId AS uuid))
                  AND (p.owner_id = :userId OR o.owner_id = :userId
                       OR EXISTS (SELECT 1 FROM project_contributors pc
                                  WHERE pc.project_id = p.id AND pc.user_id = :userId))
                ORDER BY t.due_date NULLS LAST, t.updated_at DESC
                """)
                .param("userId", userId)
                .param("organizationId", organizationId)
                .query(TaskRepository::map)
                .list();
    }

    /** Must run in a transaction. Adds the task at the end of its column. */
    UUID create(UUID columnId, String title, String description, TaskPriority priority, LocalDate dueDate) {
        UUID id = UUID.randomUUID();
        db.sql("""
                INSERT INTO tasks
                    (id, column_id, title, description, priority, due_date, position, created_at, updated_at)
                VALUES (:id, :columnId, :title, :description, :priority::"TaskPriority", :dueDate,
                        (SELECT COALESCE(MAX(position), -1) + 1 FROM tasks WHERE column_id = :columnId), :now, :now)
                """)
                .param("id", id)
                .param("columnId", columnId)
                .param("title", title)
                .param("description", description)
                .param("priority", priority.name())
                .param("dueDate", dueDate)
                .param("now", Db.param(Timestamps.now()))
                .update();
        return id;
    }

    /** Writes only the fields that are present, so that concurrent edits of different fields all survive. */
    void update(UUID taskId, Field<UUID> columnId, Field<String> title, Field<String> description,
            Field<TaskPriority> priority, Field<LocalDate> dueDate) {
        List<String> assignments = new ArrayList<>(List.of("updated_at = :now"));
        Map<String, Object> params = new HashMap<>();
        params.put("taskId", taskId);
        params.put("now", Db.param(Timestamps.now()));
        columnId.ifPresent(value -> {
            assignments.add("column_id = :columnId");
            params.put("columnId", value);
        });
        title.ifPresent(value -> {
            assignments.add("title = :title");
            params.put("title", value);
        });
        description.ifPresent(value -> {
            assignments.add("description = :description");
            params.put("description", value);
        });
        priority.ifPresent(value -> {
            assignments.add("priority = :priority::\"TaskPriority\"");
            params.put("priority", value.name());
        });
        dueDate.ifPresent(value -> {
            assignments.add("due_date = :dueDate");
            params.put("dueDate", value);
        });
        Db.requireOne(db.sql("UPDATE tasks SET " + String.join(", ", assignments) + " WHERE id = :taskId")
                .params(params)
                .update());
    }

    /** Must run in a transaction. */
    void replaceAssignees(UUID taskId, Collection<UUID> userIds) {
        db.sql("DELETE FROM task_assignees WHERE task_id = :taskId").param("taskId", taskId).update();
        db.sql("""
                INSERT INTO task_assignees (task_id, user_id, assigned_at)
                SELECT :taskId, unnest(CAST(:userIds AS uuid[])), :now
                ON CONFLICT DO NOTHING
                """)
                .param("taskId", taskId)
                .param("userIds", Db.array(userIds))
                .param("now", Db.param(Timestamps.now()))
                .update();
    }

    void delete(UUID taskId) {
        Db.requireOne(db.sql("DELETE FROM tasks WHERE id = :taskId").param("taskId", taskId).update());
    }

    @Override
    public void moveAll(UUID fromColumnId, UUID toColumnId) {
        db.sql("UPDATE tasks SET column_id = :to, updated_at = :now WHERE column_id = :from")
                .param("from", fromColumnId)
                .param("to", toColumnId)
                .param("now", Db.param(Timestamps.now()))
                .update();
    }

    private static Task map(ResultSet rs, int row) throws SQLException {
        return new Task(
                Db.uuid(rs, "id"),
                rs.getString("title"),
                rs.getString("description"),
                TaskPriority.valueOf(rs.getString("priority")),
                rs.getObject("due_date", LocalDate.class),
                new Task.Column(rs.getString("column_slug"), rs.getString("column_name")),
                new Task.Project(Db.uuid(rs, "project_id"), rs.getString("project_name")),
                new Task.Organization(Db.uuid(rs, "org_id"), rs.getString("org_name")),
                Db.list(rs, "assignee_ids", UUID::fromString),
                Db.instant(rs, "created_at"),
                Db.instant(rs, "updated_at"));
    }
}
