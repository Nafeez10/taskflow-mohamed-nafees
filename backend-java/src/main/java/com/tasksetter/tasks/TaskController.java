package com.tasksetter.tasks;

import com.tasksetter.infrastructure.http.UuidPath;
import com.tasksetter.infrastructure.http.Uuids;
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
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
class TaskController {

    private static final String BAD_PROJECT = "Invalid project ID";
    private static final String BAD_TASK = "Invalid task ID";
    private static final int MAX_STATUS_LENGTH = 64;

    private final TaskService tasks;

    TaskController(TaskService tasks) {
        this.tasks = tasks;
    }

    @GetMapping("/projects/{id}/tasks")
    TaskResponses.Listing listForProject(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "id", message = BAD_PROJECT) UUID id,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String assignee) {
        String columnSlug = status == null ? null : Text.trim(status);
        if (columnSlug != null && (columnSlug.isEmpty() || columnSlug.length() > MAX_STATUS_LENGTH)) {
            throw ApiException.invalid("status", "Invalid status");
        }
        UUID assigneeId = Uuids.parseOptional(assignee, "assignee", "Invalid assignee ID");
        return new TaskResponses.Listing(tasks.listForProject(id, user.id(), columnSlug, assigneeId));
    }

    @PostMapping("/projects/{id}/tasks")
    @ResponseStatus(HttpStatus.CREATED)
    TaskResponses.Item create(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "id", message = BAD_PROJECT) UUID id, @Valid @RequestBody TaskRequests.Create body) {
        return tasks.create(id, user.id(), body);
    }

    @GetMapping("/tasks/mine")
    TaskResponses.MineListing listMine(@AuthenticationPrincipal AuthUser user,
            @RequestParam(required = false) String organizationId) {
        UUID orgId = Uuids.parseOptional(organizationId, "organizationId", "Invalid organization ID");
        return new TaskResponses.MineListing(tasks.listMine(user.id(), orgId));
    }

    @PatchMapping("/tasks/{id}")
    TaskResponses.Item update(@AuthenticationPrincipal AuthUser user,
            @UuidPath(value = "id", message = BAD_TASK) UUID id, @Valid @RequestBody TaskRequests.Update body) {
        return tasks.update(id, user.id(), body);
    }

    @DeleteMapping("/tasks/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@AuthenticationPrincipal AuthUser user, @UuidPath(value = "id", message = BAD_TASK) UUID id) {
        tasks.delete(id, user.id());
    }
}
