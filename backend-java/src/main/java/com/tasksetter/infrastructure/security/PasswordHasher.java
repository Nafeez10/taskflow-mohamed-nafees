package com.tasksetter.infrastructure.security;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import org.springframework.security.crypto.bcrypt.BCrypt;
import org.springframework.stereotype.Component;

/** Produces and reads the same {@code $2b$} hashes as the Node backend. */
@Component
public class PasswordHasher {

    private static final int COST = 12;
    private static final int BCRYPT_MAX_BYTES = 72;

    public String hash(String password) {
        byte[] bytes = password.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > BCRYPT_MAX_BYTES) {
            // Cut bytes, not characters: bcrypt compares bytes, and the cut may fall inside a character.
            bytes = Arrays.copyOf(bytes, BCRYPT_MAX_BYTES);
        }
        return BCrypt.hashpw(bytes, BCrypt.gensalt("$2b", COST));
    }

    public boolean matches(String password, String hash) {
        return BCrypt.checkpw(password, hash);
    }
}
