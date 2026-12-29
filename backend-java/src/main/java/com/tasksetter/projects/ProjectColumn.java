package com.tasksetter.projects;

import java.util.UUID;

/** Clients only ever see the slug, under the name "id". */
public record ProjectColumn(UUID id, UUID projectId, String slug, String name, boolean isDefault, int position) {}
