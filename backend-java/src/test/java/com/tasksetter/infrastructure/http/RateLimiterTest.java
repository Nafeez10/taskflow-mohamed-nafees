package com.tasksetter.infrastructure.http;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.tasksetter.infrastructure.http.RateLimited.Budget;
import com.tasksetter.shared.ApiException;
import java.time.Clock;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;

class RateLimiterTest {

    private final Clock clock = mock(Clock.class);
    private final RateLimiter limiter = new RateLimiter(clock);

    private MockHttpServletResponse request(Budget budget, String ip) {
        MockHttpServletResponse response = new MockHttpServletResponse();
        limiter.check(budget, ip, response);
        return response;
    }

    @Test
    void blocksOverTheLimitUntilTheWindowEnds() {
        for (int i = 0; i < 29; i++) {
            request(Budget.AUTH, "1.1.1.1");
        }
        assertThat(request(Budget.AUTH, "1.1.1.1").getHeader("RateLimit"))
                .isEqualTo("limit=30, remaining=0, reset=900");
        assertThatThrownBy(() -> request(Budget.AUTH, "1.1.1.1")).isInstanceOf(ApiException.class);

        when(clock.millis()).thenReturn(RateLimiter.WINDOW.toMillis() - 1);
        assertThatThrownBy(() -> request(Budget.AUTH, "1.1.1.1")).isInstanceOf(ApiException.class);

        when(clock.millis()).thenReturn(RateLimiter.WINDOW.toMillis());
        assertThat(request(Budget.AUTH, "1.1.1.1").getHeader("RateLimit")).contains("remaining=29");
    }

    @Test
    void countsClientsAndBudgetsSeparately() {
        for (int i = 0; i < 30; i++) {
            request(Budget.AUTH, "1.1.1.1");
        }
        assertThat(request(Budget.AUTH, "2.2.2.2").getHeader("RateLimit")).contains("remaining=29");
        assertThat(request(Budget.INVITE, "1.1.1.1").getHeader("RateLimit")).contains("limit=40, remaining=39");
    }
}
