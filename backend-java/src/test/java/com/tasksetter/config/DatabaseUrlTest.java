package com.tasksetter.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class DatabaseUrlTest {

    @Test
    void separatesCredentialsAndTranslatesParameters() {
        DatabaseUrl url = DatabaseUrl.parse(
                "postgresql://ann:pw@db.example.com:5433/app?schema=public&sslmode=require&connection_limit=5");

        assertThat(url.jdbcUrl())
                .isEqualTo("jdbc:postgresql://db.example.com:5433/app?currentSchema=public&sslmode=require");
        assertThat(url.username()).isEqualTo("ann");
        assertThat(url.password()).isEqualTo("pw");
    }

    @Test
    void decodesPasswordsWithoutTurningPlusIntoSpace() {
        assertThat(DatabaseUrl.parse("postgres://ann:a+b%2Fc%40d%25e:f@host/app").password()).isEqualTo("a+b/c@d%e:f");
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "mysql://ann:secret@host/app", "postgresql://host/app", "postgresql://ann:sec ret@host/app"})
    void rejectsUnusableUrlsWithoutRevealingThem(String url) {
        assertThatThrownBy(() -> DatabaseUrl.parse(url))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageNotContaining("sec")
                .hasNoCause();
    }
}
