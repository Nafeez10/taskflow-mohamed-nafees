package com.tasksetter.organizations;

import com.tasksetter.shared.OrgPermission;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** An organization together with what one particular user may do in it. */
public record OrganizationAccess(
        Organization organization, boolean isOwner, boolean isMember, List<OrgPermission> granted) {

    public record Organization(UUID id, String name, String slug, String description, UUID ownerId,
            Instant createdAt, Instant updatedAt) {}

    /** Owners hold every permission without it being stored. */
    public List<OrgPermission> permissions() {
        return isOwner ? List.of(OrgPermission.values()) : granted;
    }

    public boolean can(OrgPermission permission) {
        return permissions().contains(permission);
    }

    OrganizationAccess with(Organization updated) {
        return new OrganizationAccess(updated, isOwner, isMember, granted);
    }
}
