package com.tasksetter.projects;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.tasksetter.projects.ProjectAccess.Project;
import com.tasksetter.shared.ProjectPermission;
import com.tasksetter.users.UserResponse;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

final class ProjectResponses {

    private ProjectResponses() {}

    record Column(String id, String name, @JsonProperty("isDefault") boolean isDefault, int order) {

        static Column from(ProjectColumn column) {
            return new Column(column.slug(), column.name(), column.isDefault(), column.position());
        }
    }

    record Item(
            UUID id,
            @JsonProperty("organization_id") UUID organizationId,
            String name,
            String description,
            @JsonProperty("owner_id") UUID ownerId,
            @JsonProperty("contributor_ids") List<UUID> contributorIds,
            List<Column> columns,
            @JsonProperty("role_label") String roleLabel,
            @JsonProperty("my_permissions") List<ProjectPermission> myPermissions,
            @JsonProperty("created_at") Instant createdAt,
            @JsonProperty("updated_at") Instant updatedAt) {

        static Item from(ProjectAccess access) {
            Project p = access.project();
            return new Item(p.id(), p.organizationId(), p.name(), p.description(), p.ownerId(),
                    access.contributorIds(), access.columns().stream().map(Column::from).toList(),
                    ProjectPermission.roleLabel(access.isEffectiveOwner(), access.permissions()),
                    access.permissions(), p.createdAt(), p.updatedAt());
        }
    }

    record Listing(List<Item> projects) {}

    record Contributor(
            @JsonUnwrapped UserResponse user,
            @JsonProperty("role_label") String roleLabel,
            List<ProjectPermission> permissions,
            @JsonProperty("joined_at") Instant joinedAt) {

        static Contributor from(ProjectContributor contributor) {
            return new Contributor(UserResponse.from(contributor.user()),
                    ProjectPermission.roleLabel(false, contributor.permissions()),
                    contributor.permissions(), contributor.joinedAt());
        }
    }

    record Members(Contributor owner, List<Contributor> contributors) {}
}
