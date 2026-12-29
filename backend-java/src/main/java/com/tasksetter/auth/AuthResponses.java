package com.tasksetter.auth;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.tasksetter.users.UserResponse;

final class AuthResponses {

    private AuthResponses() {}

    record Session(String accessToken, String refreshToken, UserResponse user) {}

    record EmailVerified(
            boolean verified, @JsonProperty("already_verified") boolean alreadyVerified, String email) {}

    record VerificationStatus(
            @JsonProperty("email_verified") boolean emailVerified,
            String email,
            @JsonProperty("retry_after_seconds") int retryAfterSeconds) {}

    record VerificationResent(
            boolean sent,
            @JsonProperty("already_verified") boolean alreadyVerified,
            @JsonProperty("retry_after_seconds") int retryAfterSeconds) {}

    record ForgotPassword(boolean sent, String message) {}

    record PasswordResetValid(boolean valid, String email) {}

    record PasswordReset(boolean reset) {}
}
