package com.tasksetter.infrastructure.security;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

class PasswordHasherTest {

    private final PasswordHasher hasher = new PasswordHasher();

    static String[] passwords() {
        String longAscii = "a".repeat(100);
        // The 72-byte limit falls inside the two bytes of "é".
        String splitCharacter = "a".repeat(71) + "ézzz";
        return new String[] {"password1", longAscii, splitCharacter};
    }

    @ParameterizedTest
    @MethodSource("passwords")
    void hashesInNodeFormatAndMatchesTheFullPassword(String password) {
        String hash = hasher.hash(password);

        assertThat(hash).startsWith("$2b$12$");
        assertThat(hasher.matches(password, hash)).isTrue();
        assertThat(hasher.matches("x" + password, hash)).isFalse();
    }
}
