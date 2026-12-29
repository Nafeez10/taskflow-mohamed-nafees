package com.tasksetter.organizations;

import com.tasksetter.shared.ApiException;
import com.tasksetter.shared.OrgPermission;
import java.util.Collection;
import java.util.UUID;
import org.springframework.stereotype.Component;

@Component
public class OrganizationAccessPolicy {

    private final OrganizationRepository organizations;

    OrganizationAccessPolicy(OrganizationRepository organizations) {
        this.organizations = organizations;
    }

    public OrganizationAccess requireMember(UUID orgId, UUID userId) {
        OrganizationAccess access = organizations.findAccess(orgId, userId)
                .orElseThrow(() -> ApiException.notFound("Organization not found"));
        if (!access.isMember()) {
            throw ApiException.forbidden("You do not have access to this organization");
        }
        return access;
    }

    public OrganizationAccess requirePermission(UUID orgId, UUID userId, OrgPermission permission) {
        OrganizationAccess access = requireMember(orgId, userId);
        if (!access.can(permission)) {
            throw ApiException.forbidden("Missing required permission: " + permission);
        }
        return access;
    }

    void requireNotOwner(OrganizationAccess actor, UUID targetUserId) {
        if (actor.organization().ownerId().equals(targetUserId)) {
            throw ApiException.badRequest("cannot_modify_owner", "Organization owner permissions cannot be modified");
        }
    }

    /** Stops members from granting what they lack and from locking themselves out. */
    void requireCanGrant(OrganizationAccess actor, UUID actorUserId, UUID targetUserId,
            Collection<OrgPermission> next) {
        requireNotOwner(actor, targetUserId);
        if (actor.isOwner()) {
            return;
        }
        if (next.contains(OrgPermission.ORG_DELETE)) {
            throw ApiException.forbidden("privilege_escalation_denied",
                    "Only the organization owner can grant ORG_DELETE");
        }
        for (OrgPermission permission : next) {
            if (!actor.can(permission)) {
                throw ApiException.forbidden("privilege_escalation_denied",
                        "Cannot grant permission " + permission + " that you do not hold");
            }
        }
        if (actorUserId.equals(targetUserId) && !next.contains(OrgPermission.ORG_MANAGE_MEMBERS)) {
            throw ApiException.badRequest("cannot_revoke_own_admin",
                    "You cannot revoke your own ORG_MANAGE_MEMBERS permission");
        }
    }
}
