package com.tasksetter.users;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.tasksetter.infrastructure.security.AuthUser;
import java.time.Instant;
import java.util.UUID;

public record UserResponse(
        UUID id,
        String name,
        String username,
        String email,
        @JsonProperty("email_verified") boolean emailVerified,
        @JsonProperty("created_at") Instant createdAt) {

    public static UserResponse from(AuthUser user) {
        return new UserResponse(
                user.id(), user.name(), user.username(), user.email(), user.isVerified(), user.createdAt());
    }
}
