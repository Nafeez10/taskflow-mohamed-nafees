package com.tasksetter.infrastructure.security;

import java.util.Optional;
import java.util.UUID;

/** Implemented by the users module, so that infrastructure does not depend on it. */
public interface AuthUserLookup {

    Optional<AuthUser> findById(UUID id);
}
