package com.tasksetter.config;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.springframework.util.StringUtils;
import org.springframework.web.util.UriUtils;

/** Converts a {@code postgresql://user:password@host/db} URL to the form JDBC accepts. */
public record DatabaseUrl(String jdbcUrl, String username, String password) {

    public static DatabaseUrl parse(String raw) {
        if (!StringUtils.hasText(raw)) {
            throw new IllegalStateException("DATABASE_URL is required");
        }
        URI uri;
        try {
            uri = URI.create(raw);
        } catch (IllegalArgumentException e) {
            // Not chained: the original message contains the URL and its password.
            throw new IllegalStateException("DATABASE_URL is not a valid URL");
        }
        if (uri.getHost() == null || uri.getRawUserInfo() == null
                || !List.of("postgresql", "postgres").contains(uri.getScheme())) {
            throw new IllegalStateException("DATABASE_URL must look like postgresql://user:password@host/db");
        }

        String[] credentials = uri.getRawUserInfo().split(":", 2);
        String port = uri.getPort() == -1 ? "" : ":" + uri.getPort();
        String url = "jdbc:postgresql://" + uri.getHost() + port + uri.getRawPath() + jdbcQuery(uri.getRawQuery());
        return new DatabaseUrl(url, decode(credentials[0]), credentials.length > 1 ? decode(credentials[1]) : "");
    }

    /** Keeps the parameters JDBC shares with Prisma and drops the rest. */
    private static String jdbcQuery(String query) {
        List<String> kept = new ArrayList<>();
        for (String parameter : query == null ? new String[0] : query.split("&")) {
            if (parameter.startsWith("sslmode=")) {
                kept.add(parameter);
            } else if (parameter.startsWith("schema=")) {
                kept.add("currentSchema=" + parameter.substring("schema=".length()));
            }
        }
        return kept.isEmpty() ? "" : "?" + String.join("&", kept);
    }

    /** Unlike URLDecoder, leaves "+" alone. */
    private static String decode(String value) {
        return UriUtils.decode(value, StandardCharsets.UTF_8);
    }
}
