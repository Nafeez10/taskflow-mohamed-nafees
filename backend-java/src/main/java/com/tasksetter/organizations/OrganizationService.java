package com.tasksetter.organizations;

import com.tasksetter.organizations.OrganizationAccess.Organization;
import com.tasksetter.shared.ApiException;
import com.tasksetter.shared.OrgPermission;
import com.tasksetter.shared.Tokens;
import com.tasksetter.users.UserResponse;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
class OrganizationService {

    private static final Logger log = LoggerFactory.getLogger(OrganizationService.class);
    private static final int MAX_SLUG_BASE_LENGTH = 80;

    private final TransactionTemplate transaction;
    private final OrganizationRepository organizations;
    private final OrganizationAccessPolicy policy;

    OrganizationService(TransactionTemplate transaction, OrganizationRepository organizations,
            OrganizationAccessPolicy policy) {
        this.transaction = transaction;
        this.organizations = organizations;
        this.policy = policy;
    }

    List<OrganizationResponses.Item> list(UUID userId) {
        return organizations.findAllAccessible(userId).stream().map(OrganizationResponses.Item::from).toList();
    }

    OrganizationResponses.Item create(UUID userId, OrganizationRequests.Create request) {
        String slug = slugify(request.name());
        if (organizations.slugExists(slug)) {
            slug += "-" + Tokens.generate(3);
        }
        Organization created =
                organizations.create(request.name(), slug, request.description().orElse(null), userId);
        return OrganizationResponses.Item.from(new OrganizationAccess(created, true, true, List.of()));
    }

    OrganizationResponses.Item get(UUID orgId, UUID userId) {
        return OrganizationResponses.Item.from(policy.requireMember(orgId, userId));
    }

    OrganizationResponses.Item update(UUID orgId, UUID userId, OrganizationRequests.Update request) {
        OrganizationAccess access = policy.requirePermission(orgId, userId, OrgPermission.ORG_UPDATE);
        Organization updated = organizations.update(orgId, request.name(), request.description());
        return OrganizationResponses.Item.from(access.with(updated));
    }

    void delete(UUID orgId, UUID userId) {
        policy.requirePermission(orgId, userId, OrgPermission.ORG_DELETE);
        organizations.delete(orgId);
    }

    OrganizationResponses.Members listMembers(UUID orgId, UUID userId) {
        Organization organization = policy.requireMember(orgId, userId).organization();
        UserResponse owner = organizations.findOwner(orgId)
                .map(UserResponse::from)
                .orElseThrow(() -> ApiException.notFound("Organization not found"));
        return new OrganizationResponses.Members(
                new OrganizationResponses.Member(
                        owner, "owner", List.of(OrgPermission.values()), organization.createdAt()),
                organizations.findMembers(orgId).stream().map(OrganizationResponses.Member::from).toList());
    }

    List<UserResponse> searchMembers(UUID orgId, UUID userId, String text) {
        policy.requireMember(orgId, userId);
        if (text.isEmpty()) {
            return List.of();
        }
        return organizations.searchMembers(orgId, text).stream().map(UserResponse::from).toList();
    }

    OrganizationResponses.Member updatePermissions(UUID orgId, UUID actorId, UUID targetId,
            Set<OrgPermission> permissions) {
        OrganizationAccess actor = policy.requirePermission(orgId, actorId, OrgPermission.ORG_MANAGE_MEMBERS);
        policy.requireCanGrant(actor, actorId, targetId, permissions);
        OrganizationAccess target = requireTargetMember(orgId, targetId);

        transaction.executeWithoutResult(_ -> organizations.replacePermissions(orgId, targetId, permissions));
        log.info("audit=rbac_change scope=organization organization={} actor={} target={} previous={} next={}",
                orgId, actorId, targetId, target.granted(), permissions);

        return organizations.findMembers(orgId).stream()
                .filter(member -> member.user().id().equals(targetId))
                .findFirst()
                .map(OrganizationResponses.Member::from)
                .orElseThrow(OrganizationService::memberNotFound);
    }

    void removeMember(UUID orgId, UUID actorId, UUID targetId) {
        OrganizationAccess actor = policy.requirePermission(orgId, actorId, OrgPermission.ORG_MANAGE_MEMBERS);
        policy.requireNotOwner(actor, targetId);
        requireTargetMember(orgId, targetId);

        transaction.executeWithoutResult(_ -> organizations.removeMember(orgId, targetId));
        log.info("audit=org_member_removed organization={} actor={} target={}", orgId, actorId, targetId);
    }

    private OrganizationAccess requireTargetMember(UUID orgId, UUID targetId) {
        return organizations.findAccess(orgId, targetId)
                .filter(OrganizationAccess::isMember)
                .orElseThrow(OrganizationService::memberNotFound);
    }

    private static ApiException memberNotFound() {
        return ApiException.notFound("Organization member not found");
    }

    static String slugify(String name) {
        String slug = name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
        if (slug.isEmpty()) {
            return "org";
        }
        return slug.substring(0, Math.min(slug.length(), MAX_SLUG_BASE_LENGTH));
    }
}
