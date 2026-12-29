package com.tasksetter.infrastructure.http;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** Binds a path variable to a UUID, answering 400 with a field error if it is not one. */
@Target(ElementType.PARAMETER)
@Retention(RetentionPolicy.RUNTIME)
public @interface UuidPath {

    /** Name of the path variable, also used as the field name in the error. */
    String value();

    String message();
}
