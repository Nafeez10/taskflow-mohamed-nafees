package com.tasksetter.auth;

import com.tasksetter.infrastructure.http.CsrfProtected;
import com.tasksetter.infrastructure.http.RateLimited;
import com.tasksetter.infrastructure.http.RateLimited.Budget;
import com.tasksetter.infrastructure.security.AuthUser;
import com.tasksetter.shared.ApiException;
import com.tasksetter.users.UserResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.io.IOException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/auth")
class AuthController {

    private static final int MAX_USER_AGENT_LENGTH = 255;

    private final AuthService auth;
    private final RefreshCookie cookie;

    AuthController(AuthService auth, RefreshCookie cookie) {
        this.auth = auth;
        this.cookie = cookie;
    }

    @PostMapping("/register")
    @RateLimited(Budget.AUTH)
    @ResponseStatus(HttpStatus.CREATED)
    AuthResponses.Session register(@Valid @RequestBody AuthRequests.Register body, HttpServletRequest request,
            HttpServletResponse response) {
        return withCookie(auth.register(body, userAgent(request)), response);
    }

    @PostMapping("/login")
    @RateLimited(Budget.AUTH)
    AuthResponses.Session login(@Valid @RequestBody AuthRequests.Login body, HttpServletRequest request,
            HttpServletResponse response) {
        return withCookie(auth.login(body, userAgent(request)), response);
    }

    @PostMapping("/refresh")
    @RateLimited(Budget.AUTH)
    @CsrfProtected
    AuthResponses.Session refresh(HttpServletRequest request, HttpServletResponse response) throws IOException {
        try {
            return withCookie(auth.refresh(cookie.read(request)), response);
        } catch (RuntimeException e) {
            // A lost rotation race must not clear the cookie the winning request just set.
            if (!(e instanceof ApiException api && api.status() == HttpStatus.CONFLICT)) {
                cookie.clear(response);
            }
            throw e;
        }
    }

    @PostMapping("/logout")
    @CsrfProtected
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(HttpServletRequest request, HttpServletResponse response) throws IOException {
        auth.logout(cookie.read(request));
        cookie.clear(response);
    }

    @GetMapping("/me")
    UserResponse me(@AuthenticationPrincipal AuthUser user) {
        return UserResponse.from(user);
    }

    @PostMapping("/verify-email")
    @RateLimited(Budget.AUTH)
    AuthResponses.EmailVerified verifyEmail(@Valid @RequestBody AuthRequests.VerifyEmail body) {
        return auth.verifyEmail(body.token());
    }

    @GetMapping("/verification-status")
    AuthResponses.VerificationStatus verificationStatus(@AuthenticationPrincipal AuthUser user) {
        return auth.verificationStatus(user);
    }

    @PostMapping("/resend-verification")
    @RateLimited(Budget.AUTH)
    AuthResponses.VerificationResent resendVerification(@AuthenticationPrincipal AuthUser user) {
        return auth.resendVerification(user);
    }

    @PostMapping("/forgot-password")
    @RateLimited(Budget.AUTH)
    AuthResponses.ForgotPassword forgotPassword(@Valid @RequestBody AuthRequests.ForgotPassword body) {
        return auth.forgotPassword(body.email());
    }

    @PostMapping("/reset-password/verify")
    @RateLimited(Budget.AUTH)
    AuthResponses.PasswordResetValid verifyPasswordReset(
            @Valid @RequestBody AuthRequests.VerifyPasswordReset body) {
        return auth.verifyPasswordReset(body.token());
    }

    @PostMapping("/reset-password")
    @RateLimited(Budget.AUTH)
    AuthResponses.PasswordReset resetPassword(@Valid @RequestBody AuthRequests.ResetPassword body,
            HttpServletResponse response) {
        AuthResponses.PasswordReset result = auth.resetPassword(body.token(), body.password());
        cookie.clear(response);
        return result;
    }

    private AuthResponses.Session withCookie(AuthResponses.Session session, HttpServletResponse response) {
        cookie.set(response, session.refreshToken());
        return session;
    }

    private static String userAgent(HttpServletRequest request) {
        String value = request.getHeader(HttpHeaders.USER_AGENT);
        if (value == null || value.isEmpty()) {
            return null;
        }
        return value.substring(0, Math.min(value.length(), MAX_USER_AGENT_LENGTH));
    }
}
