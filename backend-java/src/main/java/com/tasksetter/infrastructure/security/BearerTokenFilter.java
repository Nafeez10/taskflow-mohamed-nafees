package com.tasksetter.infrastructure.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.filter.OncePerRequestFilter;

/** Loads the token's user from the database on every protected request. */
class BearerTokenFilter extends OncePerRequestFilter {

    static final String FAILURE = BearerTokenFilter.class.getName() + ".failure";
    static final String VERIFIED = "VERIFIED";
    private static final String PREFIX = "Bearer ";

    private final AccessTokens tokens;
    private final AuthUserLookup users;
    private final RequestMatcher publicRoutes;

    BearerTokenFilter(AccessTokens tokens, AuthUserLookup users, RequestMatcher publicRoutes) {
        this.tokens = tokens;
        this.users = users;
        this.publicRoutes = publicRoutes;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return publicRoutes.matches(request);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header == null || !header.startsWith(PREFIX)) {
            request.setAttribute(FAILURE, "Missing bearer token");
        } else {
            Optional<UUID> userId = tokens.verify(header.substring(PREFIX.length()).strip());
            Optional<AuthUser> user = userId.flatMap(users::findById);
            if (userId.isEmpty()) {
                request.setAttribute(FAILURE, "Invalid or expired access token");
            } else if (user.isEmpty()) {
                request.setAttribute(FAILURE, "Account not found");
            } else {
                authenticate(user.get());
            }
        }
        chain.doFilter(request, response);
    }

    private static void authenticate(AuthUser user) {
        var authorities = user.isVerified()
                ? AuthorityUtils.createAuthorityList(VERIFIED)
                : List.<org.springframework.security.core.GrantedAuthority>of();
        SecurityContextHolder.setContext(new SecurityContextImpl(
                UsernamePasswordAuthenticationToken.authenticated(user, null, authorities)));
    }
}
