package com.tasksetter.infrastructure.http;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.tasksetter.shared.ApiException;
import java.util.Map;

public record ErrorResponse(
        String error, String message, @JsonInclude(JsonInclude.Include.NON_NULL) Map<String, String> fields) {

    public static ErrorResponse from(ApiException e) {
        return new ErrorResponse(e.code(), e.getMessage(), e.fields());
    }
}
