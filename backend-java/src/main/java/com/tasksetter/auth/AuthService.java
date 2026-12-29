package com.tasksetter.auth;

import com.tasksetter.auth.RefreshTokenRepository.RefreshToken;
import com.tasksetter.config.AppProperties;
import com.tasksetter.infrastructure.email.EmailSender;
import com.tasksetter.infrastructure.security.AccessTokens;
import com.tasksetter.infrastructure.security.AuthUser;
import com.tasksetter.infrastructure.security.PasswordHasher;
import com.tasksetter.invitations.InvitationRepository;
import com.tasksetter.shared.ApiException;
import com.tasksetter.shared.Text;
import com.tasksetter.shared.Timestamps;
import com.tasksetter.shared.Tokens;
import com.tasksetter.users.UserAccount;
import com.tasksetter.users.UserRepository;
import com.tasksetter.users.UserResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.RestClientException;

/**
 * Transactions are explicit, never {@code @Transactional}: {@link #refresh} must keep its revocations
 * although it throws, and hashing and email must not hold a database connection.
 */
@Service
class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private static final Duration VERIFICATION_TTL = Duration.ofHours(24);
    private static final Duration PASSWORD_RESET_TTL = Duration.ofMinutes(30);
    private static final Duration EMAIL_COOLDOWN = Duration.ofSeconds(60);
    private static final Duration ROTATION_GRACE = Duration.ofSeconds(10);
    private static final int REFRESH_TOKEN_BYTES = 48;
    private static final int EMAILED_TOKEN_BYTES = 32;

    /** The same for every outcome, so it does not reveal which emails have accounts. */
    private static final AuthResponses.ForgotPassword FORGOT_PASSWORD_RESPONSE = new AuthResponses.ForgotPassword(
            true, "If an account exists for that email, we sent a password reset link.");

    private final TransactionTemplate transaction;
    private final UserRepository users;
    private final RefreshTokenRepository refreshTokens;
    private final EmailVerificationRepository verifications;
    private final PasswordResetRepository passwordResets;
    private final InvitationRepository invitations;
    private final PasswordHasher passwordHasher;
    private final AccessTokens accessTokens;
    private final EmailSender emails;
    private final AppProperties properties;

    AuthService(TransactionTemplate transaction, UserRepository users, RefreshTokenRepository refreshTokens,
            EmailVerificationRepository verifications, PasswordResetRepository passwordResets,
            InvitationRepository invitations, PasswordHasher passwordHasher, AccessTokens accessTokens,
            EmailSender emails, AppProperties properties) {
        this.transaction = transaction;
        this.users = users;
        this.refreshTokens = refreshTokens;
        this.verifications = verifications;
        this.passwordResets = passwordResets;
        this.invitations = invitations;
        this.passwordHasher = passwordHasher;
        this.accessTokens = accessTokens;
        this.emails = emails;
        this.properties = properties;
    }

    AuthResponses.Session register(AuthRequests.Register request, String userAgent) {
        String email = Text.normalize(request.email());
        if (users.findByEmail(email).isPresent()) {
            throw ApiException.invalid("email", "already in use");
        }
        if (users.findByUsername(request.username()).isPresent()) {
            throw ApiException.invalid("username", "already in use");
        }

        // The invitation link was emailed to this address, so following it proves ownership.
        boolean invited = request.inviteToken().isPresent()
                && isInvited(request.inviteToken().value(), email);
        Instant verifiedAt = invited ? Timestamps.now() : null;
        String passwordHash = passwordHasher.hash(request.password());
        String refreshToken = Tokens.generate(REFRESH_TOKEN_BYTES);
        String verificationToken = Tokens.generate(EMAILED_TOKEN_BYTES);
        Instant verificationExpiry = Timestamps.now().plus(VERIFICATION_TTL);

        AuthUser user = transaction.execute(_ -> {
            AuthUser created = users.create(request.name(), request.username(), email, passwordHash, verifiedAt);
            refreshTokens.createSession(created.id(), userAgent, Tokens.sha256(refreshToken), refreshExpiry());
            if (!invited) {
                verifications.createReplacingActive(
                        created.id(), Tokens.sha256(verificationToken), verificationExpiry);
            }
            return created;
        });

        if (!invited) {
            try {
                sendVerification(user, verificationToken, verificationExpiry);
            } catch (RestClientException e) {
                // The account exists by now, so failing would only block the retry. They can ask for a new email.
                log.error("Could not send the verification email to user {}", user.id(), e);
            }
        }
        return session(user, refreshToken);
    }

    AuthResponses.Session login(AuthRequests.Login request, String userAgent) {
        AuthUser user = users.findByEmailOrUsername(request.emailOrUsername())
                .filter(account -> passwordHasher.matches(request.password(), account.passwordHash()))
                .map(UserAccount::user)
                .orElseThrow(() -> ApiException.unauthorized("Invalid credentials"));

        String refreshToken = Tokens.generate(REFRESH_TOKEN_BYTES);
        transaction.executeWithoutResult(_ ->
                refreshTokens.createSession(user.id(), userAgent, Tokens.sha256(refreshToken), refreshExpiry()));
        return session(user, refreshToken);
    }

    AuthResponses.Session refresh(String rawToken) {
        if (rawToken == null) {
            throw ApiException.unauthorized("Refresh token missing");
        }
        RefreshToken token = refreshTokens.findByHash(Tokens.sha256(rawToken))
                .orElseThrow(() -> ApiException.unauthorized("Invalid refresh token"));

        // A token replayed moments after its rotation is usually a client racing itself (tabs, retries),
        // so refuse it without ending the session. Clients that stay locked out revoke via logout.
        if (token.familyRevokedAt() == null && token.replacedById() != null && token.revokedAt() != null
                && token.revokedAt().plus(ROTATION_GRACE).isAfter(Instant.now())) {
            log.warn("Refresh token replayed within rotation grace window: family {}, user {}",
                    token.familyId(), token.userId());
            throw alreadyRefreshed();
        }
        if (token.familyRevokedAt() != null || token.revokedAt() != null) {
            refreshTokens.revokeFamily(token.familyId());
            log.warn("Refresh token reuse detected; session revoked: family {}, user {}",
                    token.familyId(), token.userId());
            throw ApiException.unauthorized("Refresh token reuse detected");
        }
        if (!token.expiresAt().isAfter(Instant.now())) {
            refreshTokens.revokeFamily(token.familyId());
            throw ApiException.unauthorized("Refresh token expired");
        }
        Optional<AuthUser> user = users.findById(token.userId());
        if (user.isEmpty()) {
            refreshTokens.revokeFamily(token.familyId());
            throw ApiException.unauthorized("Account not found");
        }

        String nextToken = Tokens.generate(REFRESH_TOKEN_BYTES);
        boolean rotated = transaction.execute(_ ->
                refreshTokens.rotate(token, Tokens.sha256(nextToken), refreshExpiry()));
        if (!rotated) {
            throw alreadyRefreshed();
        }
        return session(user.get(), nextToken);
    }

    void logout(String rawToken) {
        if (rawToken != null) {
            refreshTokens.findByHash(Tokens.sha256(rawToken))
                    .ifPresent(token -> refreshTokens.revokeFamily(token.familyId()));
        }
    }

    AuthResponses.EmailVerified verifyEmail(String rawToken) {
        EmailedToken token = verifications.findByHash(Tokens.sha256(rawToken))
                .orElseThrow(() -> ApiException.notFound("Invalid verification token"));
        if (token.emailVerifiedAt() != null) {
            return new AuthResponses.EmailVerified(true, true, token.email());
        }
        if (token.revokedAt() != null) {
            throw ApiException.badRequest("verification_token_superseded",
                    "A newer verification email was requested. Please use the latest link in your inbox.");
        }
        if (token.usedAt() != null) {
            throw ApiException.badRequest("verification_token_used", "This verification link has already been used.");
        }
        if (token.isExpired()) {
            throw ApiException.badRequest("verification_token_expired",
                    "This verification link has expired. Please request a new one.");
        }

        Instant now = Timestamps.now();
        transaction.executeWithoutResult(_ -> {
            verifications.markUsed(token.id(), now);
            users.markEmailVerified(token.userId(), now);
        });
        return new AuthResponses.EmailVerified(true, false, token.email());
    }

    AuthResponses.VerificationStatus verificationStatus(AuthUser user) {
        int retryAfter = user.isVerified() ? 0 : cooldownSeconds(verifications.findLatestCreatedAt(user.id()));
        return new AuthResponses.VerificationStatus(user.isVerified(), user.email(), retryAfter);
    }

    AuthResponses.VerificationResent resendVerification(AuthUser user) {
        if (user.isVerified()) {
            return new AuthResponses.VerificationResent(false, true, 0);
        }
        int retryAfter = cooldownSeconds(verifications.findLatestCreatedAt(user.id()));
        if (retryAfter > 0) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "resend_cooldown",
                    "Please wait " + retryAfter + "s before requesting another verification email.");
        }

        String token = Tokens.generate(EMAILED_TOKEN_BYTES);
        Instant expiresAt = Timestamps.now().plus(VERIFICATION_TTL);
        transaction.executeWithoutResult(_ ->
                verifications.createReplacingActive(user.id(), Tokens.sha256(token), expiresAt));
        sendVerification(user, token, expiresAt);
        return new AuthResponses.VerificationResent(true, false, (int) EMAIL_COOLDOWN.toSeconds());
    }

    AuthResponses.ForgotPassword forgotPassword(String email) {
        Optional<AuthUser> found = users.findByEmail(email).map(UserAccount::user);
        if (found.isEmpty() || cooldownSeconds(passwordResets.findLatestCreatedAt(found.get().id())) > 0) {
            return FORGOT_PASSWORD_RESPONSE;
        }

        AuthUser user = found.get();
        String token = Tokens.generate(EMAILED_TOKEN_BYTES);
        Instant now = Timestamps.now();
        Instant expiresAt = now.plus(PASSWORD_RESET_TTL);
        boolean created = transaction.execute(_ -> passwordResets.createReplacingActive(
                user.id(), Tokens.sha256(token), expiresAt, now.minus(EMAIL_COOLDOWN)));
        if (created) {
            emails.send(new EmailSender.PasswordReset(
                    user.email(), user.name(), properties.frontendLink("/reset-password", token), expiresAt));
        }
        return FORGOT_PASSWORD_RESPONSE;
    }

    AuthResponses.PasswordResetValid verifyPasswordReset(String rawToken) {
        return new AuthResponses.PasswordResetValid(true, findUsableResetToken(rawToken).email());
    }

    AuthResponses.PasswordReset resetPassword(String rawToken, String newPassword) {
        EmailedToken token = findUsableResetToken(rawToken);
        UUID userId = token.userId();
        String passwordHash = passwordHasher.hash(newPassword);
        Instant now = Timestamps.now();

        transaction.executeWithoutResult(_ -> {
            if (!passwordResets.consumeIfActive(token.id(), now)) {
                throw resetTokenUsed();
            }
            users.resetPassword(userId, passwordHash, now);
            refreshTokens.revokeAllForUser(userId);
        });
        return new AuthResponses.PasswordReset(true);
    }

    private EmailedToken findUsableResetToken(String rawToken) {
        EmailedToken token = passwordResets.findByHash(Tokens.sha256(rawToken))
                .orElseThrow(() -> ApiException.notFound("Invalid password reset token"));
        if (token.revokedAt() != null) {
            throw ApiException.badRequest("reset_token_superseded",
                    "A newer password reset link was requested. Please use the latest link in your inbox.");
        }
        if (token.usedAt() != null) {
            throw resetTokenUsed();
        }
        if (token.isExpired()) {
            throw ApiException.badRequest("reset_token_expired",
                    "This password reset link has expired. Please request a new one.");
        }
        return token;
    }

    private boolean isInvited(String inviteToken, String email) {
        return invitations.findByTokenHash(Tokens.sha256(inviteToken))
                .filter(invitation -> invitation.isOpen() && invitation.isFor(email))
                .isPresent();
    }

    private void sendVerification(AuthUser user, String token, Instant expiresAt) {
        emails.send(new EmailSender.Verification(
                user.email(), user.name(), properties.frontendLink("/verify-email/confirm", token), expiresAt));
    }

    private AuthResponses.Session session(AuthUser user, String refreshToken) {
        return new AuthResponses.Session(accessTokens.issue(user), refreshToken, UserResponse.from(user));
    }

    private Instant refreshExpiry() {
        return Timestamps.now().plus(Duration.ofDays(properties.refreshTokenTtlDays()));
    }

    private static int cooldownSeconds(Optional<Instant> lastSent) {
        return lastSent
                .map(sent -> EMAIL_COOLDOWN.toSeconds() - Duration.between(sent, Instant.now()).toSeconds())
                .map(remaining -> (int) Math.max(0, remaining))
                .orElse(0);
    }

    /** Not a 401: clients drop their session on 401, which would discard the winner's new token. */
    private static ApiException alreadyRefreshed() {
        return ApiException.conflict("conflict", "Session was already refreshed by another request");
    }

    private static ApiException resetTokenUsed() {
        return ApiException.badRequest("reset_token_used", "This password reset link has already been used.");
    }
}
