package com.tasksetter.projects;

import com.tasksetter.shared.ProjectPermission;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** A project together with what one particular user may do in it. */
public record ProjectAccess(
        Project project,
        boolean isEffectiveOwner,
        boolean isMember,
        List<ProjectPermission> granted,
        List<ProjectColumn> columns,
        List<UUID> contributorIds) {

    public record Project(UUID id, UUID organizationId, UUID orgOwnerId, String name, String description,
            UUID ownerId, Instant createdAt, Instant updatedAt) {}

    /** Project and organization owners hold every permission without it being stored. */
    public List<ProjectPermission> permissions() {
        return isEffectiveOwner ? List.of(ProjectPermission.values()) : granted;
    }

    public boolean can(ProjectPermission permission) {
        return permissions().contains(permission);
    }

    public boolean isOwnedBy(UUID userId) {
        return userId.equals(project.ownerId()) || userId.equals(project.orgOwnerId());
    }

    ProjectAccess with(Project updated) {
        return new ProjectAccess(updated, isEffectiveOwner, isMember, granted, columns, contributorIds);
    }

    ProjectAccess with(List<ProjectColumn> loaded) {
        return new ProjectAccess(project, isEffectiveOwner, isMember, granted, loaded, contributorIds);
    }
}
