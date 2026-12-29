package com.tasksetter.infrastructure.http;

import com.tasksetter.shared.Text;
import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;
import jakarta.validation.valueextraction.ExtractedValue;
import jakarta.validation.valueextraction.ValueExtractor;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.util.function.Consumer;
import java.util.function.Function;
import tools.jackson.core.JsonParser;
import tools.jackson.databind.BeanProperty;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.JavaType;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.annotation.JsonDeserialize;

/**
 * An optional JSON field, distinguishing one that was left out from one sent as {@code null}.
 * {@code Field<String>} values are trimmed.
 */
@JsonDeserialize(using = Field.Deserializer.class)
public record Field<T>(boolean isPresent, T value) {

    private static final Field<?> ABSENT = new Field<>(false, null);

    @SuppressWarnings("unchecked")
    public static <T> Field<T> absent() {
        return (Field<T>) ABSENT;
    }

    public static <T> Field<T> of(T value) {
        return new Field<>(true, value);
    }

    public T orElse(T fallback) {
        return isPresent ? value : fallback;
    }

    public <R> Field<R> map(Function<T, R> mapper) {
        return isPresent ? of(mapper.apply(value)) : absent();
    }

    public void ifPresent(Consumer<T> action) {
        if (isPresent) {
            action.accept(value);
        }
    }

    static class Deserializer extends ValueDeserializer<Field<?>> {

        private final JavaType valueType;

        Deserializer() {
            this(null);
        }

        private Deserializer(JavaType valueType) {
            this.valueType = valueType;
        }

        @Override
        public ValueDeserializer<?> createContextual(DeserializationContext context, BeanProperty property) {
            JavaType fieldType = property == null ? context.getContextualType() : property.getType();
            return new Deserializer(fieldType.containedType(0));
        }

        @Override
        public Field<?> deserialize(JsonParser parser, DeserializationContext context) {
            Object value = context.readValue(parser, valueType);
            return Field.of(value instanceof String text ? Text.trim(text) : value);
        }

        @Override
        public Object getNullValue(DeserializationContext context) {
            return Field.of(null);
        }

        @Override
        public Object getAbsentValue(DeserializationContext context) {
            return Field.absent();
        }
    }

    /** Rejects an explicit {@code null}. */
    @Constraint(validatedBy = NotNullIfPresent.Validator.class)
    @Target({ElementType.FIELD, ElementType.METHOD, ElementType.PARAMETER})
    @Retention(RetentionPolicy.RUNTIME)
    public @interface NotNullIfPresent {
        String message() default "Must not be null";

        Class<?>[] groups() default {};

        Class<? extends Payload>[] payload() default {};

        class Validator implements ConstraintValidator<NotNullIfPresent, Field<?>> {
            @Override
            public boolean isValid(Field<?> field, ConstraintValidatorContext context) {
                return field == null || !field.isPresent() || field.value() != null;
            }
        }
    }

    /** Lets constraints be written on the contents, as in {@code Field<@Size(max = 500) String>}. */
    public static class Extractor implements ValueExtractor<
            Field<@ExtractedValue ?>> {
        @Override
        public void extractValues(Field<?> field, ValueReceiver receiver) {
            receiver.value(null, field.value());
        }
    }
}
