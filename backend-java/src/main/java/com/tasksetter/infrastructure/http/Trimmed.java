package com.tasksetter.infrastructure.http;

import com.fasterxml.jackson.annotation.JacksonAnnotationsInside;
import com.tasksetter.shared.Text;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.annotation.JsonDeserialize;
import tools.jackson.databind.deser.std.StdDeserializer;

/** Trims a required JSON string before it is validated. Never use it on passwords. */
@Retention(RetentionPolicy.RUNTIME)
@JacksonAnnotationsInside
@JsonDeserialize(using = Trimmed.Deserializer.class)
public @interface Trimmed {

    class Deserializer extends StdDeserializer<String> {
        Deserializer() {
            super(String.class);
        }

        @Override
        public String deserialize(JsonParser parser, DeserializationContext context) {
            return Text.trim(context.readValue(parser, String.class));
        }
    }
}
