package com.tasksetter.infrastructure.email;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Logs links instead of emailing them. For development only: the links are secrets. */
class ConsoleEmailSender implements EmailSender {

    private static final Logger log = LoggerFactory.getLogger(ConsoleEmailSender.class);

    @Override
    public void send(ProjectInvite email) {
        log.info("Invitation to {} for {}: {}", email.projectName(), email.toEmail(), email.acceptUrl());
    }

    @Override
    public void send(Verification email) {
        log.info("Verification link for {}: {}", email.toEmail(), email.verifyUrl());
    }

    @Override
    public void send(PasswordReset email) {
        log.info("Password reset link for {}: {}", email.toEmail(), email.resetUrl());
    }
}
