package com.tasksetter.config;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.net.URI;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * Secrets carry no constraints here because Spring prints rejected values at startup; the classes
 * that use them validate them instead.
 */
@Validated
@ConfigurationProperties("app")
public record AppProperties(
        @NotBlank String environment,
        String databaseUrl,
        String jwtAccessSecret,
        @NotNull Duration jwtAccessExpiresIn,
        @Min(1) @Max(90) int refreshTokenTtlDays,
        @Min(1) @Max(30) int invitationTtlDays,
        @NotBlank String cookieName,
        @Pattern(regexp = "lax|strict|none") String cookieSameSite,
        boolean cookieSecure,
        @NotNull URI corsOrigin,
        @NotNull URI frontendUrl,
        String mailjetApiKey,
        String mailjetSecretKey,
        @Email String mailjetFromEmail,
        @NotBlank String mailjetFromName,
        boolean allowConsoleEmail) {

    public String frontendLink(String path, String token) {
        return frontendUrl.toString().replaceAll("/+$", "") + path + "?token=" + token;
    }
}
