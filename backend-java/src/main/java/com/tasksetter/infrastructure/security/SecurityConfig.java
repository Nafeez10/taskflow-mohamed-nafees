package com.tasksetter.infrastructure.security;

import com.tasksetter.infrastructure.http.ErrorResponse;
import com.tasksetter.shared.ApiException;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.annotation.web.configurers.HeadersConfigurer.FrameOptionsConfig;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import tools.jackson.databind.json.JsonMapper;

@Configuration
class SecurityConfig {

    private static final RequestMatcher PUBLIC_ROUTES = new OrRequestMatcher(
            route(HttpMethod.GET, "/health"),
            route(HttpMethod.HEAD, "/health"),
            route(HttpMethod.GET, "/livez"),
            route(HttpMethod.HEAD, "/livez"),
            route(HttpMethod.POST, "/auth/register"),
            route(HttpMethod.POST, "/auth/login"),
            route(HttpMethod.POST, "/auth/refresh"),
            route(HttpMethod.POST, "/auth/logout"),
            route(HttpMethod.POST, "/auth/verify-email"),
            route(HttpMethod.POST, "/auth/forgot-password"),
            route(HttpMethod.POST, "/auth/reset-password"),
            route(HttpMethod.POST, "/auth/reset-password/verify"),
            route(HttpMethod.GET, "/invitations/verify"));

    private static final RequestMatcher UNVERIFIED_ROUTES = new OrRequestMatcher(
            route(HttpMethod.GET, "/auth/me"),
            route(HttpMethod.GET, "/auth/verification-status"),
            route(HttpMethod.POST, "/auth/resend-verification"));

    private final JsonMapper json;

    SecurityConfig(JsonMapper json) {
        this.json = json;
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, AccessTokens tokens, AuthUserLookup users) {
        return http
                // Only refresh and logout rely on a cookie; @CsrfProtected guards those.
                .csrf(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .headers(headers -> headers
                        .frameOptions(FrameOptionsConfig::sameOrigin)
                        .referrerPolicy(referrer -> referrer.policy(ReferrerPolicy.NO_REFERRER))
                        .contentSecurityPolicy(csp -> csp.policyDirectives("default-src 'none'; frame-ancestors 'self'")))
                .addFilterBefore(new BearerTokenFilter(tokens, users, PUBLIC_ROUTES), AuthorizationFilter.class)
                .authorizeHttpRequests(requests -> requests
                        // Otherwise a failure in a filter would look like a 401, and clients would log out.
                        .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                        .requestMatchers(PUBLIC_ROUTES).permitAll()
                        .requestMatchers(UNVERIFIED_ROUTES).authenticated()
                        // Also covers unknown routes, so they reveal nothing to anonymous clients.
                        .anyRequest().hasAuthority(BearerTokenFilter.VERIFIED))
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint((request, response, _) -> writeUnauthorized(request, response))
                        .accessDeniedHandler((_, response, _) -> write(response, ApiException.forbidden(
                                "email_not_verified",
                                "Please verify your email address before accessing workspaces."))))
                .build();
    }

    /** Present only to stop Spring Boot from creating a default user and logging its password. */
    @Bean
    AuthenticationManager authenticationManager() {
        return authentication -> {
            throw new UnsupportedOperationException("Users authenticate with bearer tokens");
        };
    }

    private void writeUnauthorized(HttpServletRequest request, HttpServletResponse response) throws IOException {
        Object failure = request.getAttribute(BearerTokenFilter.FAILURE);
        write(response, ApiException.unauthorized(failure == null ? "Authentication required" : failure.toString()));
    }

    private void write(HttpServletResponse response, ApiException e) throws IOException {
        response.setStatus(e.status().value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        json.writeValue(response.getOutputStream(), ErrorResponse.from(e));
    }

    private static RequestMatcher route(HttpMethod method, String path) {
        return PathPatternRequestMatcher.withDefaults().matcher(method, path);
    }
}
