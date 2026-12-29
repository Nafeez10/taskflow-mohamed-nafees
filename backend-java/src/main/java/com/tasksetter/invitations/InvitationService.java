package com.tasksetter.invitations;

import com.tasksetter.config.AppProperties;
import com.tasksetter.infrastructure.email.EmailSender;
import com.tasksetter.infrastructure.security.AuthUser;
import com.tasksetter.organizations.OrganizationRepository;
import com.tasksetter.projects.ProjectAccess;
import com.tasksetter.projects.ProjectAccessPolicy;
import com.tasksetter.projects.ProjectRepository;
import com.tasksetter.shared.ApiException;
import com.tasksetter.shared.ProjectPermission;
import com.tasksetter.shared.Text;
import com.tasksetter.shared.Timestamps;
import com.tasksetter.shared.Tokens;
import com.tasksetter.users.UserAccount;
import com.tasksetter.users.UserRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
class InvitationService {

    private static final int TOKEN_BYTES = 32;

    private final TransactionTemplate transaction;
    private final InvitationRepository invitations;
    private final ProjectAccessPolicy projectPolicy;
    private final ProjectRepository projects;
    private final OrganizationRepository organizations;
    private final UserRepository users;
    private final EmailSender emails;
    private final AppProperties properties;

    InvitationService(TransactionTemplate transaction, InvitationRepository invitations,
            ProjectAccessPolicy projectPolicy, ProjectRepository projects, OrganizationRepository organizations,
            UserRepository users, EmailSender emails, AppProperties properties) {
        this.transaction = transaction;
        this.invitations = invitations;
        this.projectPolicy = projectPolicy;
        this.projects = projects;
        this.organizations = organizations;
        this.users = users;
        this.emails = emails;
        this.properties = properties;
    }

    List<InvitationResponses.Managed> listForProject(UUID projectId, UUID actorId) {
        requireManager(projectId, actorId);
        return invitations.findOpenByProject(projectId).stream().map(InvitationResponses.Managed::from).toList();
    }

    InvitationResponses.Managed create(UUID projectId, AuthUser actor, InvitationRequests.Create request) {
        ProjectAccess access = requireManager(projectId, actor.id());
        ProjectPermission.Preset preset = request.preset().orElse(ProjectPermission.Preset.EDITOR);
        for (ProjectPermission permission : preset.permissions()) {
            if (!access.can(permission)) {
                throw ApiException.forbidden("privilege_escalation_denied",
                        "Cannot invite contributor with permission " + permission + " that you do not hold");
            }
        }

        String email = Text.normalize(request.email());
        users.findByEmail(email).map(UserAccount::user).ifPresent(user -> requireNotInProject(access, user.id()));

        String token = Tokens.generate(TOKEN_BYTES);
        Invitation created = transaction.execute(_ -> {
            invitations.findPending(projectId, email).ifPresent(pending -> {
                if (!pending.isExpired()) {
                    throw ApiException.conflict("already_invited",
                            "An active invitation is already pending for this email");
                }
                invitations.closeIfPending(pending.id(), InvitationStatus.EXPIRED);
            });
            return invitations.create(
                    projectId, actor.id(), email, Tokens.sha256(token), preset, nextExpiry());
        });
        sendEmail(created, actor, token);
        return InvitationResponses.Managed.from(created);
    }

    InvitationResponses.Managed resend(UUID projectId, UUID invitationId, AuthUser actor) {
        requireManager(projectId, actor.id());
        Invitation existing = findInProject(projectId, invitationId);
        if (existing.status() != InvitationStatus.PENDING) {
            throw ApiException.badRequest("validation failed", "Only pending invitations can be resent");
        }

        String token = Tokens.generate(TOKEN_BYTES);
        Invitation updated = invitations.replaceToken(invitationId, Tokens.sha256(token), nextExpiry());
        sendEmail(updated, actor, token);
        return InvitationResponses.Managed.from(updated);
    }

    void revoke(UUID projectId, UUID invitationId, UUID actorId) {
        requireManager(projectId, actorId);
        findInProject(projectId, invitationId);
        invitations.closeIfPending(invitationId, InvitationStatus.REVOKED);
    }

    InvitationResponses.Preview preview(String rawToken) {
        Invitation invitation = findByToken(rawToken);
        requireUsable(invitation);
        return InvitationResponses.Preview.from(
                invitation, users.findByEmail(invitation.inviteeEmail()).isPresent());
    }

    List<InvitationResponses.Received> listReceived(AuthUser user) {
        return invitations.findOpenByEmail(user.email()).stream().map(InvitationResponses.Received::from).toList();
    }

    InvitationResponses.Accepted acceptByToken(String rawToken, AuthUser user) {
        return accept(findByToken(rawToken), user);
    }

    InvitationResponses.Accepted acceptById(UUID invitationId, AuthUser user) {
        return accept(findById(invitationId), user);
    }

    void decline(UUID invitationId, AuthUser user) {
        if (!findById(invitationId).isFor(user.email())) {
            throw ApiException.forbidden("Cannot decline an invitation sent to another email");
        }
        invitations.closeIfPending(invitationId, InvitationStatus.REVOKED);
    }

    private InvitationResponses.Accepted accept(Invitation invitation, AuthUser user) {
        requireUsable(invitation);
        if (!invitation.isFor(user.email())) {
            throw ApiException.forbidden("email_mismatch", "This invitation was sent to "
                    + invitation.inviteeEmail() + ". Sign in with that email to accept.");
        }

        UUID projectId = invitation.project().id();
        UUID orgOwnerId = invitation.organization().ownerId();
        transaction.executeWithoutResult(_ -> {
            if (!invitations.closeIfPending(invitation.id(), InvitationStatus.ACCEPTED)) {
                // Closed since it was read: report what it became.
                requireUsable(findById(invitation.id()));
                throw notFound();
            }
            if (user.id().equals(orgOwnerId)) {
                return;
            }
            organizations.ensureMember(invitation.organization().id(), user.id());
            if (!user.id().equals(invitation.project().ownerId())) {
                projects.ensureContributor(projectId, user.id());
                projects.replacePermissions(projectId, user.id(), invitation.preset().permissions());
            }
        });
        return InvitationResponses.Accepted.from(invitation);
    }

    private ProjectAccess requireManager(UUID projectId, UUID userId) {
        return projectPolicy.requirePermission(projectId, userId, ProjectPermission.PROJECT_MANAGE_MEMBERS);
    }

    private static void requireNotInProject(ProjectAccess access, UUID userId) {
        if (access.isOwnedBy(userId)) {
            throw ApiException.badRequest("already_owner",
                    "This person is already the project or organization owner");
        }
        if (access.contributorIds().contains(userId)) {
            throw ApiException.badRequest("already_contributor",
                    "This person is already a contributor on this project");
        }
    }

    private static void requireUsable(Invitation invitation) {
        switch (invitation.status()) {
            case REVOKED -> throw ApiException.badRequest("invite_revoked", "This invitation has been revoked");
            case ACCEPTED -> throw ApiException.badRequest(
                    "invite_already_accepted", "This invitation was already accepted");
            case EXPIRED -> throw expired();
            case PENDING -> {
                if (invitation.isExpired()) {
                    throw expired();
                }
            }
        }
    }

    private Invitation findInProject(UUID projectId, UUID invitationId) {
        return invitations.findById(invitationId)
                .filter(invitation -> invitation.project().id().equals(projectId))
                .orElseThrow(InvitationService::notFound);
    }

    private Invitation findById(UUID invitationId) {
        return invitations.findById(invitationId).orElseThrow(InvitationService::notFound);
    }

    private Invitation findByToken(String rawToken) {
        return invitations.findByTokenHash(Tokens.sha256(rawToken)).orElseThrow(InvitationService::notFound);
    }

    private void sendEmail(Invitation invitation, AuthUser inviter, String token) {
        emails.send(new EmailSender.ProjectInvite(invitation.inviteeEmail(), inviter.name(),
                invitation.organization().name(), invitation.project().name(), invitation.preset().label(),
                properties.frontendLink("/invites/accept", token), invitation.expiresAt()));
    }

    private Instant nextExpiry() {
        return Timestamps.now().plus(Duration.ofDays(properties.invitationTtlDays()));
    }

    private static ApiException expired() {
        return ApiException.badRequest("invite_expired", "This invitation has expired");
    }

    private static ApiException notFound() {
        return ApiException.notFound("Invitation not found");
    }
}
