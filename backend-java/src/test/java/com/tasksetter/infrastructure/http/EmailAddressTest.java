package com.tasksetter.infrastructure.http;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class EmailAddressTest {

    private record Form(@EmailAddress String email) {}

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    @ParameterizedTest
    @ValueSource(strings = {"ann@x.co", "Ann.O'Neil+tag@mail.example.com", "a_b-@x-y.io"})
    void accepts(String email) {
        assertThat(validator.validate(new Form(email))).isEmpty();
    }

    @Test
    void rejectsVeryLongInputWithoutOverflowingTheStack() {
        assertThat(validator.validate(new Form("a@" + "a.".repeat(100_000) + "co"))).hasSize(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"a@b", "user@localhost", ".a@x.co", "a..b@x.co", "a.@x.co", "a b@x.co", "a@x.c", "é@x.co", ""})
    void rejects(String email) {
        assertThat(validator.validate(new Form(email))).hasSize(1);
    }
}
