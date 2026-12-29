package com.tasksetter.infrastructure.http;

import com.tasksetter.shared.ApiException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Stops a client from filling memory with a huge JSON body; the server itself only limits forms. */
@Component
class BodySizeLimitFilter extends OncePerRequestFilter {

    private static final int MAX_BYTES = 1024 * 1024;

    static class BodyTooLargeException extends IOException {}

    static ApiException tooLarge() {
        return new ApiException(HttpStatus.CONTENT_TOO_LARGE, "validation failed", "Request body is too large");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        chain.doFilter(new HttpServletRequestWrapper(request) {
            @Override
            public ServletInputStream getInputStream() throws IOException {
                return new LimitedStream(super.getInputStream());
            }
        }, response);
    }

    private static class LimitedStream extends ServletInputStream {

        private final ServletInputStream source;
        private int remaining = MAX_BYTES;

        LimitedStream(ServletInputStream source) {
            this.source = source;
        }

        private int count(int bytes) throws IOException {
            remaining -= Math.max(bytes, 0);
            if (remaining < 0) {
                throw new BodyTooLargeException();
            }
            return bytes;
        }

        @Override
        public int read() throws IOException {
            int value = source.read();
            count(value == -1 ? 0 : 1);
            return value;
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws IOException {
            return count(source.read(buffer, offset, length));
        }

        @Override
        public boolean isFinished() {
            return source.isFinished();
        }

        @Override
        public boolean isReady() {
            return source.isReady();
        }

        @Override
        public void setReadListener(ReadListener listener) {
            source.setReadListener(listener);
        }
    }
}
