package com.tasksetter.tasks;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.tasksetter.infrastructure.http.Field;
import com.tasksetter.infrastructure.http.Field.NotNullIfPresent;
import com.tasksetter.infrastructure.http.Trimmed;
import com.tasksetter.infrastructure.http.Uuids;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

final class TaskRequests {

    private static final String BAD_ASSIGNEE = "Invalid assignee ID";
    private static final String BAD_COLUMN = "Must be between 1 and 64 characters";

    private TaskRequests() {}

    record Create(
            @Trimmed
            @NotNull(message = "Required")
            @Size(min = 1, message = "Title is required")
            @Size(max = 200, message = "Title cannot exceed 200 characters")
            String title,

            @NotNullIfPresent
            Field<@Size(max = 1000, message = "Description cannot exceed 1000 characters") String> description,

            @NotNullIfPresent Field<TaskPriority> priority,

            @JsonProperty("assignee_ids") @NotNullIfPresent
            Field<List<
                    @NotNull(message = BAD_ASSIGNEE) @Pattern(regexp = Uuids.REGEX, message = BAD_ASSIGNEE) String>>
                    assigneeIds,

            @JsonProperty("column_id") @NotNullIfPresent
            Field<@Size(min = 1, max = 64, message = BAD_COLUMN) String> columnId,

            @NotNullIfPresent Field<@Size(min = 1, max = 64, message = BAD_COLUMN) String> status,

            @JsonProperty("due_date") Field<@DueDate.Valid String> dueDate) {

        Field<String> columnSlug() {
            return columnId.isPresent() ? columnId : status;
        }
    }

    record Update(
            @NotNullIfPresent
            Field<
                    @Size(min = 1, message = "Title is required")
                    @Size(max = 200, message = "Title cannot exceed 200 characters")
                    String> title,

            Field<@Size(max = 1000, message = "Description cannot exceed 1000 characters") String> description,

            @NotNullIfPresent Field<TaskPriority> priority,

            @JsonProperty("assignee_ids") @NotNullIfPresent
            Field<List<
                    @NotNull(message = BAD_ASSIGNEE) @Pattern(regexp = Uuids.REGEX, message = BAD_ASSIGNEE) String>>
                    assigneeIds,

            @JsonProperty("column_id") @NotNullIfPresent
            Field<@Size(min = 1, max = 64, message = BAD_COLUMN) String> columnId,

            @NotNullIfPresent Field<@Size(min = 1, max = 64, message = BAD_COLUMN) String> status,

            @JsonProperty("due_date") Field<@DueDate.Valid String> dueDate) {

        Field<String> columnSlug() {
            return columnId.isPresent() ? columnId : status;
        }

        /** Whether anything other than the assignees changes. */
        boolean editsTask() {
            return title.isPresent() || description.isPresent() || priority.isPresent() || columnSlug().isPresent()
                    || dueDate.isPresent();
        }
    }

    static Set<UUID> uuids(List<String> ids) {
        Set<UUID> uuids = new LinkedHashSet<>();
        ids.forEach(id -> uuids.add(UUID.fromString(id)));
        return uuids;
    }
}
