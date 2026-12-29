package com.tasksetter.organizations;

import com.tasksetter.infrastructure.http.Field;
import com.tasksetter.infrastructure.http.Field.NotNullIfPresent;
import com.tasksetter.infrastructure.http.Trimmed;
import com.tasksetter.shared.ApiException;
import com.tasksetter.shared.OrgPermission;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

final class OrganizationRequests {

    private OrganizationRequests() {}

    record Create(
            @Trimmed
            @NotNull(message = "Required")
            @Size(min = 1, message = "Name is required")
            @Size(max = 100, message = "Name cannot exceed 100 characters")
            String name,

            @NotNullIfPresent
            Field<@Size(max = 500, message = "Description cannot exceed 500 characters") String> description) {}

    record Update(
            @NotNullIfPresent
            Field<
                    @Size(min = 1, message = "Name is required")
                    @Size(max = 100, message = "Name cannot exceed 100 characters")
                    String> name,

            Field<@Size(max = 500, message = "Description cannot exceed 500 characters") String> description) {

        void requireAnyField() {
            if (!name.isPresent() && !description.isPresent()) {
                throw ApiException.invalid("root", "At least one field must be provided");
            }
        }
    }

    record UpdatePermissions(
            @NotNullIfPresent Field<OrgPermission.Preset> preset,
            @NotNullIfPresent Field<List<@NotNull OrgPermission>> permissions) {

        /** An explicit list wins over a preset. */
        Set<OrgPermission> requested() {
            if (!preset.isPresent() && !permissions.isPresent()) {
                throw ApiException.invalid("root", "Either preset or permissions must be provided");
            }
            Set<OrgPermission> requested = EnumSet.noneOf(OrgPermission.class);
            requested.addAll(permissions.isPresent() ? permissions.value() : preset.value().permissions());
            if (requested.contains(OrgPermission.ORG_DELETE)) {
                throw ApiException.invalid("permissions", "ORG_DELETE cannot be delegated to non-owners");
            }
            return requested;
        }
    }
}
