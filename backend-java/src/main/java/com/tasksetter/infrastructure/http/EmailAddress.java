package com.tasksetter.infrastructure.http;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import jakarta.validation.ReportAsSingleViolation;
import jakarta.validation.constraints.Pattern;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * The same rule as the Node backend's. {@code @Email} is looser: it accepts "user@localhost".
 * The label count is bounded because an unbounded group overflows the stack on long input.
 */
@Pattern(
        regexp = "(?!\\.)(?!.*\\.\\.)[A-Z0-9_'+\\-.]*[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\\-]*\\.){1,127}[A-Z]{2,}",
        flags = Pattern.Flag.CASE_INSENSITIVE)
@ReportAsSingleViolation
@Constraint(validatedBy = {})
@Target({ElementType.FIELD, ElementType.METHOD, ElementType.PARAMETER, ElementType.TYPE_USE})
@Retention(RetentionPolicy.RUNTIME)
public @interface EmailAddress {

    String message() default "Invalid email address";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
