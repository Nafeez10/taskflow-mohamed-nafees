package com.tasksetter.organizations;

import com.tasksetter.infrastructure.http.UuidPath;
import com.tasksetter.infrastructure.security.AuthUser;
import com.tasksetter.shared.ApiException;
import com.tasksetter.shared.Text;
import com.tasksetter.users.UserResponse;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/organizations")
class OrganizationController {

    private static final String BAD_ORG = "Invalid organization ID";
    private static final String BAD_USER = "Invalid user ID";
    private static final int MAX_SEARCH_LENGTH = 100;

    private final OrganizationService organizations;

    OrganizationController(OrganizationService organizations) {
        this.organizations = organizations;
    }

    @GetMapping
    OrganizationResponses.Listing list(@AuthenticationPrincipal AuthUser user) {
        return new OrganizationResponses.Listing(organizations.list(user.id()));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    OrganizationResponses.Item create(@AuthenticationPrincipal AuthUser user,
            @Valid @RequestBody OrganizationRequests.Create body) {
        return organizations.create(user.id(), body);
    }

    @GetMapping("/{orgId}")
    OrganizationResponses.Item get(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "orgId", message = BAD_ORG) UUID orgId) {
        return organizations.get(orgId, user.id());
    }

    @PatchMapping("/{orgId}")
    OrganizationResponses.Item update(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "orgId", message = BAD_ORG) UUID orgId,
            @Valid @RequestBody OrganizationRequests.Update body) {
        body.requireAnyField();
        return organizations.update(orgId, user.id(), body);
    }

    @DeleteMapping("/{orgId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@AuthenticationPrincipal AuthUser user, @UuidPath(value = "orgId", message = BAD_ORG) UUID orgId) {
        organizations.delete(orgId, user.id());
    }

    @GetMapping("/{orgId}/members")
    OrganizationResponses.Members listMembers(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "orgId", message = BAD_ORG) UUID orgId) {
        return organizations.listMembers(orgId, user.id());
    }

    @GetMapping("/{orgId}/members/search")
    List<UserResponse> searchMembers(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "orgId", message = BAD_ORG) UUID orgId,
            @RequestParam(name = "q", defaultValue = "") String query) {
        String text = Text.trim(query);
        if (text.length() > MAX_SEARCH_LENGTH) {
            throw ApiException.invalid("q", "Search cannot exceed " + MAX_SEARCH_LENGTH + " characters");
        }
        return organizations.searchMembers(orgId, user.id(), text);
    }

    @PatchMapping("/{orgId}/members/{userId}/permissions")
    OrganizationResponses.Member updatePermissions(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "orgId", message = BAD_ORG) UUID orgId,
            @UuidPath(value = "userId", message = BAD_USER) UUID userId,
            @Valid @RequestBody OrganizationRequests.UpdatePermissions body) {
        return organizations.updatePermissions(orgId, user.id(), userId, body.requested());
    }

    @DeleteMapping("/{orgId}/members/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void removeMember(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "orgId", message = BAD_ORG) UUID orgId,
            @UuidPath(value = "userId", message = BAD_USER) UUID userId) {
        organizations.removeMember(orgId, user.id(), userId);
    }
}
