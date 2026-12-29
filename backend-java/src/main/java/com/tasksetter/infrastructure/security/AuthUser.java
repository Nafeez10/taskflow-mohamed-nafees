package com.tasksetter.infrastructure.security;

import java.time.Instant;
import java.util.UUID;

/** A user as the rest of the application sees one: without the password hash. */
public record AuthUser(
        UUID id, String name, String username, String email, Instant emailVerifiedAt, Instant createdAt) {

    public boolean isVerified() {
        return emailVerifiedAt != null;
    }
}
