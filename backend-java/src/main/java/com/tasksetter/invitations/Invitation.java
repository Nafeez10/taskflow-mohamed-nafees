package com.tasksetter.invitations;

import com.tasksetter.shared.ProjectPermission;
import java.time.Instant;
import java.util.UUID;

public record Invitation(UUID id, Project project, Organization organization, Inviter invitedBy,
        String inviteeEmail, ProjectPermission.Preset preset, InvitationStatus status, Instant expiresAt,
        Instant createdAt) {

    record Project(UUID id, String name, UUID ownerId) {}

    record Organization(UUID id, String name, String slug, UUID ownerId) {}

    record Inviter(UUID id, String name, String email) {}

    boolean isExpired() {
        return !expiresAt.isAfter(Instant.now());
    }

    public boolean isOpen() {
        return status == InvitationStatus.PENDING && !isExpired();
    }

    public boolean isFor(String email) {
        return inviteeEmail.equalsIgnoreCase(email);
    }
}
