package com.tasksetter.projects;

import com.tasksetter.infrastructure.security.AuthUser;
import com.tasksetter.shared.ProjectPermission;
import java.time.Instant;
import java.util.List;

record ProjectContributor(AuthUser user, Instant joinedAt, List<ProjectPermission> permissions) {}
