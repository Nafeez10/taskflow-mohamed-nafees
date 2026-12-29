package com.tasksetter.infrastructure.http;

import com.tasksetter.shared.ApiException;
import java.util.UUID;
import java.util.regex.Pattern;

/** UUID.fromString alone accepts malformed input such as "1-1-1-1-1". */
public final class Uuids {

    public static final String REGEX = "[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}";
    private static final Pattern PATTERN = Pattern.compile(REGEX);

    private Uuids() {}

    public static UUID parse(String raw, String field, String message) {
        if (raw == null || !PATTERN.matcher(raw).matches()) {
            throw ApiException.invalid(field, message);
        }
        return UUID.fromString(raw);
    }

    public static UUID parseOptional(String raw, String field, String message) {
        return raw == null ? null : parse(raw, field, message);
    }
}
