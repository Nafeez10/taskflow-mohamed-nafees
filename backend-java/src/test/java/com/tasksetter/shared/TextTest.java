package com.tasksetter.shared;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class TextTest {

    @Test
    void trimsTheSameCharactersAsJavaScript() {
        assertThat(Text.trim("\u00a0\ufeff\u2003\t a b \r\n\u3000")).isEqualTo("a b");
        assertThat(Text.trim(" \n ")).isEmpty();
        // Unlike String.trim(), JavaScript keeps control characters.
        assertThat(Text.trim("\u0000a\u001f")).isEqualTo("\u0000a\u001f");
    }

    @ParameterizedTest
    @CsvSource({
        "2026-01-02T03:04:05Z,       2026-01-02T03:04:05.000Z",
        "2026-01-02T03:04:05.120Z,   2026-01-02T03:04:05.120Z",
        "2026-01-02T03:04:05.123456Z,2026-01-02T03:04:05.123Z"
    })
    void alwaysPrintsThreeDecimals(Instant instant, String expected) {
        assertThat(Timestamps.iso(instant)).isEqualTo(expected);
    }
}
