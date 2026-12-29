package com.tasksetter.tasks;

import com.tasksetter.shared.Text;
import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;

final class DueDate {

    private DueDate() {}

    /** Converts a date-time with an offset to its UTC date. Returns null for null or an empty string. */
    static LocalDate parse(String raw) {
        String text = raw == null ? "" : Text.trim(raw);
        if (text.isEmpty()) {
            return null;
        }
        if (!text.contains("T")) {
            return LocalDate.parse(text);
        }
        boolean hasOffset = text.matches("[^T]*T[^T]*(Z|[+-]\\d{2}:\\d{2})");
        return hasOffset
                ? OffsetDateTime.parse(text).withOffsetSameInstant(ZoneOffset.UTC).toLocalDate()
                : LocalDateTime.parse(text).toLocalDate();
    }

    /** Requires a date, a date-time, or an empty string meaning none. */
    @Constraint(validatedBy = Validator.class)
    @Target(ElementType.TYPE_USE)
    @Retention(RetentionPolicy.RUNTIME)
    @interface Valid {

        String message() default "Invalid due date format";

        Class<?>[] groups() default {};

        Class<? extends Payload>[] payload() default {};
    }

    static class Validator implements ConstraintValidator<Valid, String> {
        @Override
        public boolean isValid(String value, ConstraintValidatorContext context) {
            try {
                parse(value);
                return true;
            } catch (DateTimeException e) {
                return false;
            }
        }
    }
}
