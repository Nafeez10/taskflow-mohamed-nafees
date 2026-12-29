package com.tasksetter.projects;

import com.tasksetter.shared.Db;
import com.tasksetter.shared.Timestamps;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class ColumnRepository {

    private final JdbcClient db;

    ColumnRepository(JdbcClient db) {
        this.db = db;
    }

    public Optional<ProjectColumn> findBySlug(UUID projectId, String slug) {
        return db.sql("SELECT * FROM project_columns WHERE project_id = :projectId AND slug = :slug")
                .param("projectId", projectId)
                .param("slug", slug)
                .query(ColumnRepository::map)
                .optional();
    }

    List<ProjectColumn> findByProjects(Collection<UUID> projectIds) {
        return db.sql("SELECT * FROM project_columns WHERE project_id = ANY(CAST(:projectIds AS uuid[])) ORDER BY position")
                .param("projectIds", Db.array(projectIds))
                .query(ColumnRepository::map)
                .list();
    }

    int nextPosition(UUID projectId) {
        return db.sql("SELECT COALESCE(MAX(position), -1) + 1 FROM project_columns WHERE project_id = :projectId")
                .param("projectId", projectId)
                .query(Integer.class)
                .single();
    }

    ProjectColumn create(UUID projectId, String slug, String name, boolean isDefault, int position) {
        ProjectColumn column = new ProjectColumn(UUID.randomUUID(), projectId, slug, name, isDefault, position);
        db.sql("""
                INSERT INTO project_columns (id, project_id, slug, name, is_default, position, created_at)
                VALUES (:id, :projectId, :slug, :name, :isDefault, :position, :now)
                """)
                .param("id", column.id())
                .param("projectId", projectId)
                .param("slug", slug)
                .param("name", name)
                .param("isDefault", isDefault)
                .param("position", position)
                .param("now", Db.param(Timestamps.now()))
                .update();
        return column;
    }

    /** Blocks concurrent task inserts and moves into the column until the transaction ends. */
    void lock(UUID columnId) {
        db.sql("SELECT 1 FROM project_columns WHERE id = :id FOR UPDATE")
                .param("id", columnId)
                .query()
                .listOfRows();
    }

    void delete(UUID columnId) {
        Db.requireOne(db.sql("DELETE FROM project_columns WHERE id = :id").param("id", columnId).update());
    }

    private static ProjectColumn map(ResultSet rs, int row) throws SQLException {
        return new ProjectColumn(
                Db.uuid(rs, "id"),
                Db.uuid(rs, "project_id"),
                rs.getString("slug"),
                rs.getString("name"),
                rs.getBoolean("is_default"),
                rs.getInt("position"));
    }
}
