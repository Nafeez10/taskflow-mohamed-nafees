package com.tasksetter.shared;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import java.util.function.Function;

/** Conversions the PostgreSQL driver does not do by itself. */
public final class Db {

    private Db() {}

    public static OffsetDateTime param(Instant instant) {
        return instant == null ? null : instant.atOffset(ZoneOffset.UTC);
    }

    /** For {@code CAST(:param AS "SomeEnum"[])} or {@code uuid[]}; unlike {@code IN}, allows an empty list. */
    public static String[] array(Collection<?> values) {
        return values.stream().map(Object::toString).toArray(String[]::new);
    }

    public static UUID uuid(ResultSet rs, String column) throws SQLException {
        return rs.getObject(column, UUID.class);
    }

    public static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }

    /** Reads a {@code text[]} column. */
    public static <T> List<T> list(ResultSet rs, String column, Function<String, T> parse) throws SQLException {
        return Arrays.stream((String[]) rs.getArray(column).getArray()).map(parse).toList();
    }

    public static void requireOne(int updatedRows) {
        if (updatedRows != 1) {
            throw missing();
        }
    }

    public static ApiException missing() {
        return ApiException.notFound("Requested record was not found");
    }
}
