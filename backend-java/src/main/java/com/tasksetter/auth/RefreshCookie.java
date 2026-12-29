package com.tasksetter.auth;

import com.tasksetter.config.AppProperties;
import com.tasksetter.shared.Text;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Duration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Carries the refresh token. Browsers that block third-party cookies send it in the body instead. */
@Component
class RefreshCookie {

    private final AppProperties properties;
    private final JsonMapper json;

    RefreshCookie(AppProperties properties, JsonMapper json) {
        this.properties = properties;
        this.json = json;
    }

    void set(HttpServletResponse response, String token) {
        write(response, token, Duration.ofDays(properties.refreshTokenTtlDays()));
    }

    void clear(HttpServletResponse response) {
        write(response, "", Duration.ZERO);
    }

    /** Returns the token from the cookie, else from the body, else null. Never fails on a bad body. */
    String read(HttpServletRequest request) throws IOException {
        if (request.getCookies() != null) {
            for (Cookie cookie : request.getCookies()) {
                if (cookie.getName().equals(properties.cookieName()) && !cookie.getValue().isEmpty()) {
                    return cookie.getValue();
                }
            }
        }
        try {
            JsonNode token = json.readTree(request.getInputStream()).path("refreshToken");
            String value = token.isString() ? Text.trim(token.stringValue()) : "";
            return value.isEmpty() ? null : value;
        } catch (JacksonException e) {
            return null;
        }
    }

    private void write(HttpServletResponse response, String value, Duration maxAge) {
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(properties.cookieName(), value)
                .path("/auth")
                .httpOnly(true)
                .secure(properties.cookieSecure())
                .sameSite(StringUtils.capitalize(properties.cookieSameSite()))
                .maxAge(maxAge)
                .build()
                .toString());
    }
}
