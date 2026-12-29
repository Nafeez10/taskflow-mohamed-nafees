package com.tasksetter.infrastructure.http;

import com.tasksetter.shared.ApiException;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Clock;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;

/** Fixed windows held in memory, starting at each client's first request. Assumes one instance. */
class RateLimiter {

    static final Duration WINDOW = Duration.ofMinutes(15);

    private record Key(RateLimited.Budget budget, String clientIp) {}

    private record Window(long resetsAt, int count) {}

    private final Map<Key, Window> windows = new ConcurrentHashMap<>();
    private final Clock clock;
    private volatile long nextCleanup;

    RateLimiter(Clock clock) {
        this.clock = clock;
        this.nextCleanup = clock.millis() + WINDOW.toMillis();
    }

    void check(RateLimited.Budget budget, String clientIp, HttpServletResponse response) {
        long now = clock.millis();
        if (now >= nextCleanup) {
            nextCleanup = now + WINDOW.toMillis();
            windows.values().removeIf(window -> window.resetsAt <= now);
        }

        Window window = windows.compute(new Key(budget, clientIp), (_, current) ->
                current == null || current.resetsAt <= now
                        ? new Window(now + WINDOW.toMillis(), 1)
                        : new Window(current.resetsAt, current.count + 1));

        long resetSeconds = Math.ceilDiv(window.resetsAt - now, 1000L);
        response.setHeader("RateLimit-Policy", budget.limit + ";w=" + WINDOW.toSeconds());
        response.setHeader("RateLimit", "limit=%d, remaining=%d, reset=%d"
                .formatted(budget.limit, Math.max(0, budget.limit - window.count), resetSeconds));
        if (window.count > budget.limit) {
            response.setHeader(HttpHeaders.RETRY_AFTER, String.valueOf(resetSeconds));
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "rate_limited", budget.message);
        }
    }
}
