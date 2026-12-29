package com.tasksetter.shared;

import java.util.Locale;

public final class Text {

    private Text() {}

    /** Matches JavaScript's trim(), which also removes non-breaking spaces and byte order marks. */
    public static String trim(String value) {
        int start = 0;
        int end = value.length();
        while (start < end && isSpace(value.charAt(start))) {
            start++;
        }
        while (end > start && isSpace(value.charAt(end - 1))) {
            end--;
        }
        return value.substring(start, end);
    }

    public static String normalize(String value) {
        return trim(value).toLowerCase(Locale.ROOT);
    }

    private static boolean isSpace(char c) {
        return Character.isSpaceChar(c) || (c >= '\t' && c <= '\r') || c == '\uFEFF';
    }
}
