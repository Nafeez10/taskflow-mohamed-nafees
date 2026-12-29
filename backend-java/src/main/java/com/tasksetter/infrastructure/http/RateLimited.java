package com.tasksetter.infrastructure.http;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** Counts requests per client IP. All endpoints naming the same budget share one count. */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface RateLimited {

    Budget value();

    enum Budget {
        AUTH(30, "Too many authentication attempts. Please try again shortly."),
        INVITE(40, "Too many invitation requests. Please try again shortly.");

        final int limit;
        final String message;

        Budget(int limit, String message) {
            this.limit = limit;
            this.message = message;
        }
    }
}
