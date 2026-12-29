package com.tasksetter.invitations;

import com.tasksetter.infrastructure.http.EmailAddress;
import com.tasksetter.infrastructure.http.Field;
import com.tasksetter.infrastructure.http.Field.NotNullIfPresent;
import com.tasksetter.infrastructure.http.Trimmed;
import com.tasksetter.shared.ProjectPermission;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

final class InvitationRequests {

    static final int MIN_TOKEN_LENGTH = 16;
    static final String BAD_TOKEN = "Invitation token is required";

    private InvitationRequests() {}

    record Create(
            @Trimmed
            @NotNull(message = "Required")
            @EmailAddress(message = "Valid email address is required")
            @Size(max = 255, message = "Email cannot exceed 255 characters")
            String email,

            @NotNullIfPresent Field<ProjectPermission.Preset> preset) {}

    record Accept(
            @Trimmed
            @NotNull(message = "Required")
            @Size(min = MIN_TOKEN_LENGTH, message = BAD_TOKEN)
            String token) {}
}
