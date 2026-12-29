package com.tasksetter.projects;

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
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
class ProjectController {

    private static final String BAD_ORG = "Invalid organization ID";
    private static final String BAD_PROJECT = "Invalid project ID";
    private static final String BAD_USER = "Invalid user ID";
    private static final int MAX_COLUMN_SLUG_LENGTH = 64;

    private final ProjectService projects;

    ProjectController(ProjectService projects) {
        this.projects = projects;
    }

    @GetMapping("/organizations/{orgId}/projects")
    ProjectResponses.Listing list(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "orgId", message = BAD_ORG) UUID orgId) {
        return new ProjectResponses.Listing(projects.listInOrganization(orgId, user.id()));
    }

    @PostMapping("/organizations/{orgId}/projects")
    @ResponseStatus(HttpStatus.CREATED)
    ProjectResponses.Item create(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "orgId", message = BAD_ORG) UUID orgId,
            @Valid @RequestBody ProjectRequests.Create body) {
        return projects.create(orgId, user.id(), body);
    }

    @GetMapping("/projects/{id}")
    ProjectResponses.Item get(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "id", message = BAD_PROJECT) UUID id) {
        return projects.get(id, user.id());
    }

    @PatchMapping("/projects/{id}")
    ProjectResponses.Item update(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "id", message = BAD_PROJECT) UUID id,
            @Valid @RequestBody ProjectRequests.Update body) {
        body.requireAnyField();
        return projects.update(id, user.id(), body);
    }

    @DeleteMapping("/projects/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@AuthenticationPrincipal AuthUser user, @UuidPath(value = "id", message = BAD_PROJECT) UUID id) {
        projects.delete(id, user.id());
    }

    @PostMapping("/projects/{id}/columns")
    @ResponseStatus(HttpStatus.CREATED)
    ProjectResponses.Column addColumn(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "id", message = BAD_PROJECT) UUID id,
            @Valid @RequestBody ProjectRequests.CreateColumn body) {
        return projects.addColumn(id, user.id(), body.name());
    }

    @DeleteMapping("/projects/{id}/columns/{columnId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deleteColumn(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "id", message = BAD_PROJECT) UUID id, @PathVariable String columnId) {
        String slug = Text.trim(columnId);
        if (slug.isEmpty() || slug.length() > MAX_COLUMN_SLUG_LENGTH) {
            throw ApiException.invalid("columnId", "Invalid column ID");
        }
        projects.deleteColumn(id, slug, user.id());
    }

    @GetMapping("/projects/{id}/members")
    ProjectResponses.Members listMembers(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "id", message = BAD_PROJECT) UUID id) {
        return projects.listMembers(id, user.id());
    }

    @PatchMapping("/projects/{id}/members/{userId}/permissions")
    ProjectResponses.Contributor updatePermissions(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "id", message = BAD_PROJECT) UUID id,
            @UuidPath(value = "userId", message = BAD_USER) UUID userId,
            @Valid @RequestBody ProjectRequests.UpdatePermissions body) {
        return projects.updatePermissions(id, user.id(), userId, body.requested());
    }

    @DeleteMapping("/projects/{id}/contributors/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void removeContributor(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "id", message = BAD_PROJECT) UUID id,
            @UuidPath(value = "userId", message = BAD_USER) UUID userId) {
        projects.removeContributor(id, user.id(), userId);
    }
}
