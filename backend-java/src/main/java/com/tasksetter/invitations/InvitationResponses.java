package com.tasksetter.invitations;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.tasksetter.shared.ProjectPermission;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

final class InvitationResponses {

    private InvitationResponses() {}

    record Organization(UUID id, String name, String slug) {
        static Organization from(Invitation invitation) {
            Invitation.Organization o = invitation.organization();
            return new Organization(o.id(), o.name(), o.slug());
        }
    }

    record Project(UUID id, String name) {
        static Project from(Invitation invitation) {
            return new Project(invitation.project().id(), invitation.project().name());
        }
    }

    /** For people who manage the project. */
    record Managed(
            UUID id,
            @JsonProperty("project_id") UUID projectId,
            @JsonProperty("invitee_email") String inviteeEmail,
            @JsonProperty("initial_preset") ProjectPermission.Preset initialPreset,
            InvitationStatus status,
            @JsonProperty("invited_by") Invitation.Inviter invitedBy,
            @JsonProperty("expires_at") Instant expiresAt,
            @JsonProperty("created_at") Instant createdAt) {

        static Managed from(Invitation i) {
            return new Managed(i.id(), i.project().id(), i.inviteeEmail(), i.preset(), i.status(), i.invitedBy(),
                    i.expiresAt(), i.createdAt());
        }
    }

    record ManagedListing(List<Managed> invitations) {}

    /** For anyone holding the link, signed in or not. */
    record Preview(
            UUID id,
            @JsonProperty("organization_name") String organizationName,
            @JsonProperty("project_name") String projectName,
            @JsonProperty("inviter_name") String inviterName,
            @JsonProperty("invitee_email") String inviteeEmail,
            @JsonProperty("initial_preset") ProjectPermission.Preset initialPreset,
            @JsonProperty("account_exists") boolean accountExists,
            @JsonProperty("expires_at") Instant expiresAt) {

        static Preview from(Invitation i, boolean accountExists) {
            return new Preview(i.id(), i.organization().name(), i.project().name(), i.invitedBy().name(),
                    i.inviteeEmail(), i.preset(), accountExists, i.expiresAt());
        }
    }

    record Received(
            UUID id,
            Organization organization,
            Project project,
            @JsonProperty("inviter_name") String inviterName,
            @JsonProperty("initial_preset") ProjectPermission.Preset initialPreset,
            @JsonProperty("expires_at") Instant expiresAt) {

        static Received from(Invitation i) {
            return new Received(i.id(), Organization.from(i), Project.from(i), i.invitedBy().name(), i.preset(),
                    i.expiresAt());
        }
    }

    record ReceivedListing(List<Received> invitations) {}

    record Accepted(Organization organization, Project project) {
        static Accepted from(Invitation i) {
            return new Accepted(Organization.from(i), Project.from(i));
        }
    }
}
