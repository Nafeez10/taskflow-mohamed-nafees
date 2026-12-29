package com.tasksetter.projects;

import com.tasksetter.shared.ApiException;
import com.tasksetter.shared.ProjectPermission;
import java.util.Collection;
import java.util.UUID;
import org.springframework.stereotype.Component;

@Component
public class ProjectAccessPolicy {

    private final ProjectRepository projects;

    ProjectAccessPolicy(ProjectRepository projects) {
        this.projects = projects;
    }

    public ProjectAccess requirePermission(UUID projectId, UUID userId, ProjectPermission permission) {
        ProjectAccess access = projects.findAccess(projectId, userId)
                .orElseThrow(() -> ApiException.notFound("Project not found"));
        if (!access.isMember()) {
            throw ApiException.forbidden("You do not have access to this project");
        }
        if (!access.can(permission)) {
            throw ApiException.forbidden("Missing required permission: " + permission);
        }
        return access;
    }

    void requireNotOwner(ProjectAccess actor, UUID targetUserId) {
        if (actor.isOwnedBy(targetUserId)) {
            throw ApiException.badRequest("cannot_modify_owner",
                    "Project or organization owner permissions cannot be modified");
        }
    }

    /** Stops contributors from granting what they lack and from locking themselves out. */
    void requireCanGrant(ProjectAccess actor, UUID actorUserId, UUID targetUserId,
            Collection<ProjectPermission> next) {
        requireNotOwner(actor, targetUserId);
        if (actor.isEffectiveOwner()) {
            return;
        }
        if (next.contains(ProjectPermission.PROJECT_DELETE)) {
            throw ApiException.forbidden("privilege_escalation_denied",
                    "Only project or organization owners can grant PROJECT_DELETE");
        }
        for (ProjectPermission permission : next) {
            if (!actor.can(permission)) {
                throw ApiException.forbidden("privilege_escalation_denied",
                        "Cannot grant permission " + permission + " that you do not hold");
            }
        }
        if (actorUserId.equals(targetUserId) && !next.contains(ProjectPermission.PROJECT_MANAGE_MEMBERS)) {
            throw ApiException.badRequest("cannot_revoke_own_admin",
                    "You cannot revoke your own PROJECT_MANAGE_MEMBERS permission");
        }
    }
}
