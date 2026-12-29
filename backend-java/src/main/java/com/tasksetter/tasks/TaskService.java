package com.tasksetter.tasks;

import com.tasksetter.infrastructure.http.Field;
import com.tasksetter.organizations.OrganizationAccessPolicy;
import com.tasksetter.projects.ColumnRepository;
import com.tasksetter.projects.ProjectAccessPolicy;
import com.tasksetter.projects.ProjectRepository;
import com.tasksetter.shared.ApiException;
import com.tasksetter.shared.Db;
import com.tasksetter.shared.ProjectPermission;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
class TaskService {

    private static final String DEFAULT_COLUMN = "todo";

    private final TransactionTemplate transaction;
    private final OrganizationAccessPolicy orgPolicy;
    private final ProjectAccessPolicy projectPolicy;
    private final ProjectRepository projects;
    private final ColumnRepository columns;
    private final TaskRepository tasks;

    TaskService(TransactionTemplate transaction, OrganizationAccessPolicy orgPolicy,
            ProjectAccessPolicy projectPolicy, ProjectRepository projects, ColumnRepository columns,
            TaskRepository tasks) {
        this.transaction = transaction;
        this.orgPolicy = orgPolicy;
        this.projectPolicy = projectPolicy;
        this.projects = projects;
        this.columns = columns;
        this.tasks = tasks;
    }

    List<TaskResponses.Item> listForProject(UUID projectId, UUID userId, String columnSlug, UUID assigneeId) {
        projectPolicy.requirePermission(projectId, userId, ProjectPermission.PROJECT_VIEW);
        return tasks.findByProject(projectId, columnSlug, assigneeId).stream().map(TaskResponses.Item::from).toList();
    }

    List<TaskResponses.Mine> listMine(UUID userId, UUID organizationId) {
        if (organizationId != null) {
            orgPolicy.requireMember(organizationId, userId);
        }
        return tasks.findAssignedTo(userId, organizationId).stream().map(TaskResponses.Mine::from).toList();
    }

    TaskResponses.Item create(UUID projectId, UUID userId, TaskRequests.Create request) {
        projectPolicy.requirePermission(projectId, userId, ProjectPermission.TASK_CREATE);
        Set<UUID> assignees = TaskRequests.uuids(request.assigneeIds().orElse(List.of()));
        if (!assignees.isEmpty()) {
            projectPolicy.requirePermission(projectId, userId, ProjectPermission.TASK_ASSIGN);
            requireAssignable(projectId, assignees);
        }
        UUID columnId = findColumn(projectId, request.columnSlug().orElse(DEFAULT_COLUMN));

        Task created = transaction.execute(_ -> {
            UUID taskId = tasks.create(columnId, request.title(), emptyToNull(request.description().value()),
                    request.priority().orElse(TaskPriority.medium), DueDate.parse(request.dueDate().value()));
            tasks.replaceAssignees(taskId, assignees);
            return tasks.findById(taskId).orElseThrow(Db::missing);
        });
        return TaskResponses.Item.from(created);
    }

    TaskResponses.Item update(UUID taskId, UUID userId, TaskRequests.Update request) {
        UUID projectId = findProjectOf(taskId);
        boolean editsTask = request.editsTask();
        projectPolicy.requirePermission(projectId, userId,
                editsTask ? ProjectPermission.TASK_EDIT : ProjectPermission.PROJECT_VIEW);

        Field<Set<UUID>> assignees = request.assigneeIds().map(TaskRequests::uuids);
        assignees.ifPresent(ids -> {
            projectPolicy.requirePermission(projectId, userId, ProjectPermission.TASK_ASSIGN);
            requireAssignable(projectId, ids);
        });
        Field<UUID> columnId = request.columnSlug().map(slug -> findColumn(projectId, slug));

        Task updated = transaction.execute(_ -> {
            assignees.ifPresent(ids -> tasks.replaceAssignees(taskId, ids));
            if (editsTask) {
                tasks.update(taskId, columnId, request.title(),
                        request.description().map(TaskService::emptyToNull), request.priority(),
                        request.dueDate().map(DueDate::parse));
            }
            return tasks.findById(taskId).orElseThrow(Db::missing);
        });
        return TaskResponses.Item.from(updated);
    }

    void delete(UUID taskId, UUID userId) {
        projectPolicy.requirePermission(findProjectOf(taskId), userId, ProjectPermission.TASK_DELETE);
        tasks.delete(taskId);
    }

    private UUID findProjectOf(UUID taskId) {
        return tasks.findById(taskId)
                .map(task -> task.project().id())
                .orElseThrow(() -> ApiException.notFound("Task not found"));
    }

    private UUID findColumn(UUID projectId, String slug) {
        return columns.findBySlug(projectId, slug)
                .orElseThrow(() -> ApiException.invalid("column_id", "Column \"" + slug + "\" does not exist"))
                .id();
    }

    private void requireAssignable(UUID projectId, Set<UUID> userIds) {
        for (UUID userId : userIds) {
            if (!projects.isOwnerOrContributor(projectId, userId)) {
                throw ApiException.invalid("assignee_ids", "User " + userId + " is not a member of this project");
            }
        }
    }

    private static String emptyToNull(String value) {
        return value == null || value.isEmpty() ? null : value;
    }
}
