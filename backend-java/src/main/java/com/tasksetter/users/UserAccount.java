package com.tasksetter.users;

import com.tasksetter.infrastructure.security.AuthUser;

public record UserAccount(AuthUser user, String passwordHash) {}
