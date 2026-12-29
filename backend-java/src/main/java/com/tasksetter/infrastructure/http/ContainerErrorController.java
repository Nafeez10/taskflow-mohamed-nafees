package com.tasksetter.infrastructure.http;

import com.tasksetter.shared.ApiException;
import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.webmvc.error.ErrorController;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Gives errors raised outside controllers, such as a database failure in a filter, the usual body. */
@RestController
class ContainerErrorController implements ErrorController {

    @RequestMapping("/error")
    ResponseEntity<ErrorResponse> handle(HttpServletRequest request) {
        Integer status = (Integer) request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE);
        if (status == null || status == 404) {
            return ResponseEntity.status(404).body(ErrorResponse.from(ApiException.notFound("Route not found")));
        }
        if (status < 500) {
            return ResponseEntity.status(status)
                    .body(new ErrorResponse("validation failed", "The request could not be processed", null));
        }
        return ResponseEntity.status(status)
                .body(new ErrorResponse("internal_error", "An unexpected error occurred", null));
    }
}
