package com.tasksetter.infrastructure.email;

import java.time.Instant;

public interface EmailSender {

    record ProjectInvite(String toEmail, String inviterName, String organizationName, String projectName,
            String roleLabel, String acceptUrl, Instant expiresAt) {}

    record Verification(String toEmail, String recipientName, String verifyUrl, Instant expiresAt) {}

    record PasswordReset(String toEmail, String recipientName, String resetUrl, Instant expiresAt) {}

    void send(ProjectInvite email);

    void send(Verification email);

    void send(PasswordReset email);
}
