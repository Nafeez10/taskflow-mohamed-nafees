package com.tasksetter.tasks;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

record Task(UUID id, String title, String description, TaskPriority priority, LocalDate dueDate,
        Column column, Project project, Organization organization, List<UUID> assigneeIds,
        Instant createdAt, Instant updatedAt) {

    record Column(String slug, String name) {}

    record Project(UUID id, String name) {}

    record Organization(UUID id, String name) {}
}
