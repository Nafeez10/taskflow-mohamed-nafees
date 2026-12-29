package com.tasksetter.tasks;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import java.time.DateTimeException;
import java.time.Duration;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class DueDateTest {

    @ParameterizedTest
    @CsvSource({
        "2026-12-29,                2026-12-29",
        "2026-12-29T23:30:00-05:00, 2026-12-30",
        "2026-12-29T00:30:00+05:30, 2026-12-28",
        "2026-12-29T23:30:00.000Z,  2026-12-29",
        "2026-12-29T23:30:00,       2026-12-29"
    })
    void convertsToTheUtcDate(String raw, LocalDate expected) {
        assertThat(DueDate.parse(raw)).isEqualTo(expected);
    }

    @Test
    void rejectsLongInputQuickly() {
        assertTimeoutPreemptively(Duration.ofSeconds(2), () ->
                assertThatThrownBy(() -> DueDate.parse("T".repeat(500_000))).isInstanceOf(DateTimeException.class));
    }

    @Test
    void emptyMeansNone() {
        assertThat(DueDate.parse("  ")).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"tomorrow", "2026-02-30", "2026-13-01", "2026-12-29T25:00:00Z"})
    void rejects(String raw) {
        assertThatThrownBy(() -> DueDate.parse(raw)).isInstanceOf(DateTimeException.class);
    }
}
