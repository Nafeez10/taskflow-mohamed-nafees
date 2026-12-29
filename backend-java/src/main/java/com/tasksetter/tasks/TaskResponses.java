package com.tasksetter.tasks;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

final class TaskResponses {

    private TaskResponses() {}

    record Item(
            UUID id,
            String title,
            String description,
            String status,
            @JsonProperty("status_name") String statusName,
            TaskPriority priority,
            @JsonProperty("project_id") UUID projectId,
            @JsonProperty("assignee_ids") List<UUID> assigneeIds,
            @JsonProperty("column_id") String columnId,
            @JsonProperty("due_date") LocalDate dueDate,
            @JsonProperty("created_at") Instant createdAt,
            @JsonProperty("updated_at") Instant updatedAt) {

        static Item from(Task t) {
            return new Item(t.id(), t.title(), t.description(), t.column().slug(), t.column().name(), t.priority(),
                    t.project().id(), t.assigneeIds(), t.column().slug(), t.dueDate(), t.createdAt(), t.updatedAt());
        }
    }

    record Listing(List<Item> tasks) {}

    record Mine(@JsonUnwrapped Item task, Task.Project project, Task.Organization organization) {

        static Mine from(Task task) {
            return new Mine(Item.from(task), task.project(), task.organization());
        }
    }

    record MineListing(List<Mine> tasks) {}
}
