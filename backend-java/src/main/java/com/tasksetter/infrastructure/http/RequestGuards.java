package com.tasksetter.infrastructure.http;

import com.tasksetter.config.AppProperties;
import com.tasksetter.shared.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.net.URI;
import java.time.Clock;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

/** Enforces {@link RateLimited} and then {@link CsrfProtected}, after authentication. */
@Component
class RequestGuards implements HandlerInterceptor {

    private final RateLimiter rateLimiter = new RateLimiter(Clock.systemUTC());
    private final String allowedOrigin;

    RequestGuards(AppProperties properties) {
        this.allowedOrigin = origin(properties.corsOrigin());
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (handler instanceof HandlerMethod method) {
            RateLimited rateLimited = method.getMethodAnnotation(RateLimited.class);
            if (rateLimited != null) {
                rateLimiter.check(rateLimited.value(), request.getRemoteAddr(), response);
            }
            if (method.hasMethodAnnotation(CsrfProtected.class)) {
                requireOwnFrontend(request);
            }
        }
        return true;
    }

    private void requireOwnFrontend(HttpServletRequest request) {
        if (!"web".equals(request.getHeader("X-TaskFlow-Client"))) {
            throw rejected("Missing required client header");
        }
        String originHeader = request.getHeader(HttpHeaders.ORIGIN);
        String referer = request.getHeader(HttpHeaders.REFERER);
        if (originHeader != null && !originHeader.isEmpty()) {
            if (!originHeader.equals(allowedOrigin)) {
                throw rejected("Origin not allowed");
            }
        } else if (referer != null && !referer.isEmpty()) {
            URI uri;
            try {
                uri = URI.create(referer);
            } catch (IllegalArgumentException e) {
                throw rejected("Invalid referer header");
            }
            if (uri.getScheme() == null || uri.getHost() == null) {
                throw rejected("Invalid referer header");
            }
            if (!origin(uri).equals(allowedOrigin)) {
                throw rejected("Referer origin not allowed");
            }
        }
    }

    private static ApiException rejected(String message) {
        return ApiException.forbidden("csrf_rejected", message);
    }

    private static String origin(URI uri) {
        boolean defaultPort = uri.getPort() == -1
                || (uri.getPort() == 443 && "https".equalsIgnoreCase(uri.getScheme()))
                || (uri.getPort() == 80 && "http".equalsIgnoreCase(uri.getScheme()));
        String origin = uri.getScheme() + "://" + uri.getHost() + (defaultPort ? "" : ":" + uri.getPort());
        return origin.toLowerCase(java.util.Locale.ROOT);
    }
}
