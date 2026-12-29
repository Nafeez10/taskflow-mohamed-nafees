package com.tasksetter.auth;

import com.tasksetter.infrastructure.http.EmailAddress;
import com.tasksetter.infrastructure.http.Field;
import com.tasksetter.infrastructure.http.Field.NotNullIfPresent;
import com.tasksetter.infrastructure.http.Trimmed;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Passwords are deliberately not {@link Trimmed}. */
final class AuthRequests {

    private AuthRequests() {}

    record Register(
            @Trimmed
            @NotNull(message = "Required")
            @Size(min = 2, message = "Name must be at least 2 characters")
            @Size(max = 120, message = "Name cannot exceed 120 characters")
            String name,

            @Trimmed
            @NotNull(message = "Required")
            @Size(min = 3, message = "Username must be at least 3 characters")
            @Size(max = 30, message = "Username cannot exceed 30 characters")
            @Pattern(
                    regexp = "[a-z0-9_.-]+",
                    message = "Username must be lowercase and may only contain letters, numbers, _, ., and -")
            String username,

            @Trimmed
            @NotNull(message = "Required")
            @EmailAddress
            @Size(max = 255, message = "Email cannot exceed 255 characters")
            String email,

            @NotNull(message = "Required")
            @Size(min = 8, message = "Password must be at least 8 characters")
            @Size(max = 128, message = "Password cannot exceed 128 characters")
            String password,

            @NotNullIfPresent
            Field<@Size(min = 16, message = "Invalid invitation token") String> inviteToken) {}

    record Login(
            @Trimmed
            @NotNull(message = "Required")
            @Size(min = 1, message = "Email or Username is required")
            String emailOrUsername,

            @NotNull(message = "Required")
            @Size(min = 1, message = "Password is required")
            String password) {}

    record VerifyEmail(
            @Trimmed
            @NotNull(message = "Required")
            @Size(min = 16, message = "Verification token is required")
            String token) {}

    record ForgotPassword(
            @Trimmed
            @NotNull(message = "Required")
            @EmailAddress
            @Size(max = 255, message = "Email cannot exceed 255 characters")
            String email) {}

    record VerifyPasswordReset(
            @Trimmed
            @NotNull(message = "Required")
            @Size(min = 16, message = "Reset token is required")
            String token) {}

    record ResetPassword(
            @Trimmed
            @NotNull(message = "Required")
            @Size(min = 16, message = "Reset token is required")
            String token,

            @NotNull(message = "Required")
            @Size(min = 8, message = "Password must be at least 8 characters")
            @Size(max = 128, message = "Password cannot exceed 128 characters")
            String password) {}
}
