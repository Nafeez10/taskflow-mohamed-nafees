package com.tasksetter.infrastructure.http;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.tasksetter.shared.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Path;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.lang.annotation.Annotation;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import org.postgresql.util.PSQLException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.ObjectError;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import tools.jackson.databind.DatabindException;

@RestControllerAdvice
class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);
    private static final String ROOT = "root";
    private static final java.util.regex.Pattern DUPLICATE_KEY = java.util.regex.Pattern.compile("Key \\(\"?(\\w+)");

    @ExceptionHandler
    ResponseEntity<ErrorResponse> handle(ApiException e) {
        return ResponseEntity.status(e.status()).body(ErrorResponse.from(e));
    }

    @ExceptionHandler
    ResponseEntity<ErrorResponse> handle(MethodArgumentNotValidException e) {
        List<ConstraintViolation<?>> violations = new ArrayList<>();
        for (ObjectError error : e.getBindingResult().getAllErrors()) {
            violations.add(error.unwrap(ConstraintViolation.class));
        }
        violations.sort(Comparator.comparingInt(GlobalExceptionHandler::priority));

        Map<String, String> fields = new LinkedHashMap<>();
        for (ConstraintViolation<?> violation : violations) {
            fields.putIfAbsent(jsonPath(violation), violation.getMessage());
        }
        return handle(ApiException.invalid(fields));
    }

    @ExceptionHandler
    ResponseEntity<ErrorResponse> handle(HttpMessageNotReadableException e) {
        if (NestedExceptionUtils.getMostSpecificCause(e) instanceof BodySizeLimitFilter.BodyTooLargeException) {
            return handle(BodySizeLimitFilter.tooLarge());
        }
        if (e.getCause() instanceof DatabindException invalid) {
            String path = String.join(".", invalid.getPath().stream()
                    .map(r -> r.getPropertyName() != null ? r.getPropertyName() : String.valueOf(r.getIndex()))
                    .toList());
            return handle(ApiException.invalid(path.isEmpty() ? ROOT : path, "Invalid value"));
        }
        return handle(ApiException.invalid(ROOT, e.getCause() == null ? "Required" : "Malformed JSON"));
    }

    @ExceptionHandler
    ResponseEntity<ErrorResponse> handle(HttpMediaTypeNotSupportedException e) {
        return handle(ApiException.invalid(ROOT, "Required"));
    }

    @ExceptionHandler({
        NoResourceFoundException.class,
        NoHandlerFoundException.class,
        HttpRequestMethodNotSupportedException.class
    })
    ResponseEntity<ErrorResponse> handleUnknownRoute() {
        return handle(ApiException.notFound("Route not found"));
    }

    @ExceptionHandler
    ResponseEntity<ErrorResponse> handle(DataIntegrityViolationException e, HttpServletRequest request) {
        if (NestedExceptionUtils.getMostSpecificCause(e) instanceof SQLException cause) {
            if ("23505".equals(cause.getSQLState())) {
                return handle(new ApiException(
                        HttpStatus.CONFLICT,
                        "validation failed",
                        "Duplicate value violates unique constraint",
                        Map.of(duplicateColumn(cause), "already in use")));
            }
            if ("23503".equals(cause.getSQLState())) {
                return handle(ApiException.badRequest("validation failed", "Referenced resource does not exist"));
            }
        }
        return handle((Exception) e, request);
    }

    @ExceptionHandler
    ResponseEntity<ErrorResponse> handle(Exception e, HttpServletRequest request) {
        // No query string: it can carry an invitation token.
        log.error("Unhandled error on {} {}", request.getMethod(), request.getRequestURI(), e);
        return ResponseEntity.internalServerError()
                .body(new ErrorResponse("internal_error", "An unexpected error occurred", null));
    }

    private static String duplicateColumn(SQLException e) {
        if (e instanceof PSQLException p && p.getServerErrorMessage() != null
                && p.getServerErrorMessage().getDetail() != null) {
            Matcher matcher = DUPLICATE_KEY.matcher(p.getServerErrorMessage().getDetail());
            if (matcher.find()) {
                return matcher.group(1);
            }
        }
        return "resource";
    }

    /** Bean Validation reports in no fixed order; show a missing value first, then length, then format. */
    private static int priority(ConstraintViolation<?> violation) {
        Annotation constraint = violation.getConstraintDescriptor().getAnnotation();
        return switch (constraint) {
            case NotNull _ -> 0;
            case Size size when size.min() > 0 -> 1;
            case Size _ -> 2;
            case Pattern _ -> 3;
            default -> 4;
        };
    }

    /** Turns {@code assigneeIds[0]} into {@code assignee_ids.0}. */
    private static String jsonPath(ConstraintViolation<?> violation) {
        List<String> parts = new ArrayList<>();
        for (Path.Node node : violation.getPropertyPath()) {
            if (node.getIndex() != null) {
                parts.add(node.getIndex().toString());
            }
            if (node.getKind() == jakarta.validation.ElementKind.PROPERTY) {
                parts.add(jsonName(violation.getRootBeanClass(), node.getName()));
            }
        }
        return String.join(".", parts);
    }

    private static String jsonName(Class<?> type, String property) {
        try {
            JsonProperty json = type.getDeclaredField(property).getAnnotation(JsonProperty.class);
            return json == null ? property : json.value();
        } catch (NoSuchFieldException e) {
            return property;
        }
    }
}
