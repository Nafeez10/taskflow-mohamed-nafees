package com.tasksetter.organizations;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.tasksetter.organizations.OrganizationAccess.Organization;
import com.tasksetter.shared.OrgPermission;
import com.tasksetter.users.UserResponse;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

final class OrganizationResponses {

    private OrganizationResponses() {}

    record Item(
            UUID id,
            String name,
            String slug,
            String description,
            @JsonProperty("owner_id") UUID ownerId,
            @JsonProperty("role_label") String roleLabel,
            @JsonProperty("my_permissions") List<OrgPermission> myPermissions,
            @JsonProperty("created_at") Instant createdAt,
            @JsonProperty("updated_at") Instant updatedAt) {

        static Item from(OrganizationAccess access) {
            Organization o = access.organization();
            return new Item(o.id(), o.name(), o.slug(), o.description(), o.ownerId(),
                    OrgPermission.roleLabel(access.isOwner(), access.permissions()), access.permissions(),
                    o.createdAt(), o.updatedAt());
        }
    }

    record Listing(List<Item> organizations) {}

    record Member(
            @JsonUnwrapped UserResponse user,
            @JsonProperty("role_label") String roleLabel,
            List<OrgPermission> permissions,
            @JsonProperty("joined_at") Instant joinedAt) {

        static Member from(OrganizationMember member) {
            return new Member(UserResponse.from(member.user()),
                    OrgPermission.roleLabel(false, member.permissions()), member.permissions(), member.joinedAt());
        }
    }

    record Members(Member owner, List<Member> members) {}
}
