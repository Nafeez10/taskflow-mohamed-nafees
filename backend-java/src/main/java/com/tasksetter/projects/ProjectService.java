package com.tasksetter.projects;

import com.tasksetter.organizations.OrganizationAccess;
import com.tasksetter.organizations.OrganizationAccessPolicy;
import com.tasksetter.projects.ProjectAccess.Project;
import com.tasksetter.shared.ApiException;
import com.tasksetter.shared.OrgPermission;
import com.tasksetter.shared.ProjectPermission;
import com.tasksetter.users.UserResponse;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
class ProjectService {

    private static final Logger log = LoggerFactory.getLogger(ProjectService.class);
    private static final String TODO_SLUG = "todo";

    private final TransactionTemplate transaction;
    private final OrganizationAccessPolicy orgPolicy;
    private final ProjectAccessPolicy policy;
    private final ProjectRepository projects;
    private final ColumnRepository columns;
    private final ColumnTasks tasks;

    ProjectService(TransactionTemplate transaction, OrganizationAccessPolicy orgPolicy, ProjectAccessPolicy policy,
            ProjectRepository projects, ColumnRepository columns, ColumnTasks tasks) {
        this.transaction = transaction;
        this.orgPolicy = orgPolicy;
        this.policy = policy;
        this.projects = projects;
        this.columns = columns;
        this.tasks = tasks;
    }

    List<ProjectResponses.Item> listInOrganization(UUID orgId, UUID userId) {
        boolean includeAll = orgPolicy.requireMember(orgId, userId).can(OrgPermission.ORG_VIEW_ALL_PROJECTS);
        return projects.findInOrganization(orgId, userId, includeAll).stream()
                .map(ProjectResponses.Item::from)
                .toList();
    }

    ProjectResponses.Item create(UUID orgId, UUID userId, ProjectRequests.Create request) {
        OrganizationAccess org = orgPolicy.requirePermission(orgId, userId, OrgPermission.ORG_CREATE_PROJECT);
        return transaction.execute(_ -> {
            Project project = projects.create(orgId, org.organization().ownerId(), request.name(),
                    request.description().orElse(null), userId);
            List<ProjectColumn> defaults = List.of(
                    columns.create(project.id(), TODO_SLUG, "To Do", true, 0),
                    columns.create(project.id(), "in_progress", "In Progress", true, 1),
                    columns.create(project.id(), "done", "Done", true, 2));
            return ProjectResponses.Item.from(
                    new ProjectAccess(project, true, true, List.of(), defaults, List.of()));
        });
    }

    ProjectResponses.Item get(UUID projectId, UUID userId) {
        return ProjectResponses.Item.from(
                policy.requirePermission(projectId, userId, ProjectPermission.PROJECT_VIEW));
    }

    ProjectResponses.Item update(UUID projectId, UUID userId, ProjectRequests.Update request) {
        ProjectAccess access = policy.requirePermission(projectId, userId, ProjectPermission.PROJECT_UPDATE);
        Project updated = projects.update(projectId, request.name(), request.description());
        return ProjectResponses.Item.from(access.with(updated));
    }

    void delete(UUID projectId, UUID userId) {
        policy.requirePermission(projectId, userId, ProjectPermission.PROJECT_DELETE);
        projects.delete(projectId);
    }

    ProjectResponses.Column addColumn(UUID projectId, UUID userId, String name) {
        policy.requirePermission(projectId, userId, ProjectPermission.PROJECT_MANAGE_COLUMNS);
        ProjectColumn created = transaction.execute(_ -> columns.create(
                projectId, UUID.randomUUID().toString(), name, false, columns.nextPosition(projectId)));
        return ProjectResponses.Column.from(created);
    }

    void deleteColumn(UUID projectId, String slug, UUID userId) {
        policy.requirePermission(projectId, userId, ProjectPermission.PROJECT_MANAGE_COLUMNS);
        transaction.executeWithoutResult(_ -> {
            ProjectColumn column = columns.findBySlug(projectId, slug)
                    .orElseThrow(() -> ApiException.notFound("Column not found"));
            if (column.isDefault()) {
                throw ApiException.badRequest("cannot_delete_default", "Default columns cannot be deleted");
            }
            ProjectColumn todo = columns.findBySlug(projectId, TODO_SLUG)
                    .orElseThrow(() -> new IllegalStateException("Project " + projectId + " has no To Do column"));

            // Without the lock, a task added after the move would be deleted by the column's cascade.
            columns.lock(column.id());
            tasks.moveAll(column.id(), todo.id());
            columns.delete(column.id());
        });
    }

    ProjectResponses.Members listMembers(UUID projectId, UUID userId) {
        Project project = policy.requirePermission(projectId, userId, ProjectPermission.PROJECT_VIEW).project();
        UserResponse owner = projects.findOwner(projectId)
                .map(UserResponse::from)
                .orElseThrow(() -> ApiException.notFound("Project not found"));
        return new ProjectResponses.Members(
                new ProjectResponses.Contributor(
                        owner, "owner", List.of(ProjectPermission.values()), project.createdAt()),
                projects.findContributors(projectId).stream().map(ProjectResponses.Contributor::from).toList());
    }

    ProjectResponses.Contributor updatePermissions(UUID projectId, UUID actorId, UUID targetId,
            Set<ProjectPermission> permissions) {
        ProjectAccess actor = policy.requirePermission(projectId, actorId, ProjectPermission.PROJECT_MANAGE_MEMBERS);
        policy.requireCanGrant(actor, actorId, targetId, permissions);
        requireContributor(actor, targetId);

        transaction.executeWithoutResult(_ -> projects.replacePermissions(projectId, targetId, permissions));
        log.info("audit=rbac_change scope=project project={} actor={} target={} next={}",
                projectId, actorId, targetId, permissions);

        return projects.findContributors(projectId).stream()
                .filter(contributor -> contributor.user().id().equals(targetId))
                .findFirst()
                .map(ProjectResponses.Contributor::from)
                .orElseThrow(ProjectService::contributorNotFound);
    }

    void removeContributor(UUID projectId, UUID actorId, UUID targetId) {
        ProjectAccess actor = policy.requirePermission(projectId, actorId, ProjectPermission.PROJECT_MANAGE_MEMBERS);
        policy.requireNotOwner(actor, targetId);
        requireContributor(actor, targetId);
        transaction.executeWithoutResult(_ -> projects.removeContributor(projectId, targetId));
    }

    private static void requireContributor(ProjectAccess access, UUID userId) {
        if (!access.contributorIds().contains(userId)) {
            throw contributorNotFound();
        }
    }

    private static ApiException contributorNotFound() {
        return ApiException.notFound("Project contributor not found");
    }
}
