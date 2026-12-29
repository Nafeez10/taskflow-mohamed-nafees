package com.tasksetter.infrastructure.email;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.tasksetter.config.AppProperties;
import com.tasksetter.shared.Timestamps;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.HtmlUtils;

class MailjetEmailSender implements EmailSender {

    private static final Logger log = LoggerFactory.getLogger(MailjetEmailSender.class);

    record Address(
            @JsonProperty("Email") String email,
            @JsonProperty("Name") @JsonInclude(JsonInclude.Include.NON_NULL) String name) {}

    record Message(
            @JsonProperty("From") Address from,
            @JsonProperty("To") List<Address> to,
            @JsonProperty("Subject") String subject,
            @JsonProperty("TextPart") String textPart,
            @JsonProperty("HTMLPart") String htmlPart) {}

    record Request(@JsonProperty("Messages") List<Message> messages) {}

    private final RestClient client;
    private final Address from;

    MailjetEmailSender(RestClient client, AppProperties properties) {
        this.client = client;
        this.from = new Address(properties.mailjetFromEmail(), properties.mailjetFromName());
    }

    @Override
    public void send(ProjectInvite email) {
        String expires = Timestamps.readable(email.expiresAt());
        String text = """
                Hi,

                %s invited you to join "%s" in "%s" as %s.
                Accept your invitation here: %s

                This invitation expires on %s.""".formatted(email.inviterName(), email.projectName(),
                email.organizationName(), email.roleLabel(), email.acceptUrl(), expires);
        String intro = "<strong>%s</strong> invited you to collaborate on <strong>%s</strong> inside <strong>%s</strong> as <strong>%s</strong>."
                .formatted(escape(email.inviterName()), escape(email.projectName()),
                        escape(email.organizationName()), escape(email.roleLabel()));
        deliver(new Address(email.toEmail(), null),
                "%s invited you to %s on TaskFlow".formatted(email.inviterName(), email.projectName()),
                text,
                html("You're invited to TaskFlow", intro, "Accept Invitation", email.acceptUrl(), "Expires: " + expires));
    }

    @Override
    public void send(Verification email) {
        String expires = Timestamps.readable(email.expiresAt());
        String text = """
                Hi %s,

                Welcome to TaskFlow! Please verify your email address by opening this link:
                %s

                This link expires on %s.""".formatted(email.recipientName(), email.verifyUrl(), expires);
        String intro = ("Hi <strong>%s</strong>, thanks for signing up for TaskFlow! "
                + "Click the button below to verify your email and activate your workspace.")
                .formatted(escape(email.recipientName()));
        deliver(new Address(email.toEmail(), email.recipientName()),
                "Verify your TaskFlow email address",
                text,
                html("Verify your email address", intro, "Verify Email", email.verifyUrl(), "Expires: " + expires));
    }

    @Override
    public void send(PasswordReset email) {
        String expires = Timestamps.readable(email.expiresAt());
        String text = """
                Hi %s,

                We received a request to reset your TaskSetter password. Open this link to choose a new password:
                %s

                This link expires on %s. If you didn't request this, you can safely ignore this email."""
                .formatted(email.recipientName(), email.resetUrl(), expires);
        String intro = ("Hi <strong>%s</strong>, we received a request to reset your TaskSetter password. "
                + "Click the button below to choose a new password.").formatted(escape(email.recipientName()));
        deliver(new Address(email.toEmail(), email.recipientName()),
                "Reset your TaskSetter password",
                text,
                html("Reset your password", intro, "Reset Password", email.resetUrl(),
                        "Expires: " + expires + ". If you didn't request this, ignore this email."));
    }

    private void deliver(Address to, String subject, String text, String html) {
        client.post()
                .uri("/v3.1/send")
                .contentType(MediaType.APPLICATION_JSON)
                .body(new Request(List.of(new Message(from, List.of(to), subject, text, html))))
                .retrieve()
                .toBodilessEntity();
        log.info("Sent \"{}\" via Mailjet", subject);
    }

    private static String html(String heading, String introHtml, String button, String url, String footer) {
        return """
                <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; padding: 24px;">
                  <h2 style="margin: 0 0 12px;">%1$s</h2>
                  <p style="color: #444; line-height: 1.5;">%2$s</p>
                  <p style="margin: 24px 0;">
                    <a href="%4$s" style="background: #111827; color: #ffffff; padding: 10px 18px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: 600;">%3$s</a>
                  </p>
                  <p style="color: #666; font-size: 12px;">Or paste this link into your browser: %4$s</p>
                  <p style="color: #888; font-size: 12px;">%5$s</p>
                </div>
                """.formatted(heading, introHtml, button, escape(url), escape(footer));
    }

    private static String escape(String value) {
        return HtmlUtils.htmlEscape(value, "UTF-8");
    }
}
