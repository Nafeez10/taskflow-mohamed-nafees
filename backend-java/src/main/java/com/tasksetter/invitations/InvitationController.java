package com.tasksetter.invitations;

import com.tasksetter.infrastructure.http.RateLimited;
import com.tasksetter.infrastructure.http.RateLimited.Budget;
import com.tasksetter.infrastructure.http.UuidPath;
import com.tasksetter.infrastructure.security.AuthUser;
import com.tasksetter.shared.ApiException;
import com.tasksetter.shared.Text;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
class InvitationController {

    private static final String BAD_PROJECT = "Invalid project ID";
    private static final String BAD_INVITATION = "Invalid invitation ID";

    private final InvitationService invitations;

    InvitationController(InvitationService invitations) {
        this.invitations = invitations;
    }

    @GetMapping("/projects/{id}/invitations")
    InvitationResponses.ManagedListing listForProject(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "id", message = BAD_PROJECT) UUID id) {
        return new InvitationResponses.ManagedListing(invitations.listForProject(id, user.id()));
    }

    @PostMapping("/projects/{id}/invitations")
    @ResponseStatus(HttpStatus.CREATED)
    InvitationResponses.Managed create(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "id", message = BAD_PROJECT) UUID id,
            @Valid @RequestBody InvitationRequests.Create body) {
        return invitations.create(id, user, body);
    }

    @PostMapping("/projects/{id}/invitations/{invitationId}/resend")
    InvitationResponses.Managed resend(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "id", message = BAD_PROJECT) UUID id,
            @UuidPath(value = "invitationId", message = BAD_INVITATION) UUID invitationId) {
        return invitations.resend(id, invitationId, user);
    }

    @DeleteMapping("/projects/{id}/invitations/{invitationId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void revoke(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "id", message = BAD_PROJECT) UUID id,
            @UuidPath(value = "invitationId", message = BAD_INVITATION) UUID invitationId) {
        invitations.revoke(id, invitationId, user.id());
    }

    @GetMapping("/invitations/verify")
    @RateLimited(Budget.INVITE)
    InvitationResponses.Preview preview(@RequestParam(required = false) String token) {
        String trimmed = token == null ? "" : Text.trim(token);
        if (trimmed.length() < InvitationRequests.MIN_TOKEN_LENGTH) {
            throw ApiException.invalid("token", InvitationRequests.BAD_TOKEN);
        }
        return invitations.preview(trimmed);
    }

    @GetMapping("/invitations/mine")
    InvitationResponses.ReceivedListing listReceived(@AuthenticationPrincipal AuthUser user) {
        return new InvitationResponses.ReceivedListing(invitations.listReceived(user));
    }

    @PostMapping("/invitations/accept")
    @RateLimited(Budget.INVITE)
    InvitationResponses.Accepted acceptByToken(@AuthenticationPrincipal AuthUser user,
            @Valid @RequestBody InvitationRequests.Accept body) {
        return invitations.acceptByToken(body.token(), user);
    }

    @PostMapping("/invitations/{invitationId}/accept")
    InvitationResponses.Accepted acceptById(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "invitationId", message = BAD_INVITATION) UUID invitationId) {
        return invitations.acceptById(invitationId, user);
    }

    @PostMapping("/invitations/{invitationId}/decline")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void decline(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "invitationId", message = BAD_INVITATION) UUID invitationId) {
        invitations.decline(invitationId, user);
    }
}
