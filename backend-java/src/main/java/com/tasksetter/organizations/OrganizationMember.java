package com.tasksetter.organizations;

import com.tasksetter.infrastructure.security.AuthUser;
import com.tasksetter.shared.OrgPermission;
import java.time.Instant;
import java.util.List;

record OrganizationMember(AuthUser user, Instant joinedAt, List<OrgPermission> permissions) {}
