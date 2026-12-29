import type { Logger } from 'pino';
import type { IUnitOfWork } from '../../shared/database/unit-of-work.interface.js';
import type { IEmailSender } from '../../shared/email/email-sender.interface.js';
import {
  AppError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../shared/errors/app-error.js';
import { generateOpaqueToken, sha256Hex } from '../../shared/security/crypto-hasher.js';
import type { IPasswordHasher } from '../../shared/security/password-hasher.interface.js';
import type { ITokenService } from '../../shared/security/token-service.interface.js';
import type { AuthenticatedUser, RequestMetadata, UserDto } from '../../shared/types/common.js';
import { UserMapper, type IUserReader, type IUserWriter } from '../users/index.js';
import type {
  AuthSessionResult,
  ForgotPasswordResultDto,
  ResendVerificationResultDto,
  ResetPasswordResultDto,
  VerificationStatusDto,
  VerifyEmailResultDto,
  VerifyPasswordResetResultDto,
} from './auth.types.js';
import type { ForgotPasswordInput, LoginInput, RegisterInput } from './auth.validator.js';
import type { IEmailVerificationRepository } from './email-verification.repository.interface.js';
import type {
  IPasswordResetRepository,
  PasswordResetTokenRecord,
} from './password-reset.repository.interface.js';
import type { IRefreshTokenRepository } from './refresh-token.repository.interface.js';

const VERIFICATION_TTL_HOURS = 24;
const PASSWORD_RESET_TTL_MINUTES = 30;
const RESEND_COOLDOWN_SECONDS = 60;
const ROTATION_GRACE_MS = 10_000;
const ALREADY_REFRESHED_MESSAGE = 'Session was already refreshed by another request';
const GENERIC_FORGOT_PASSWORD_MESSAGE =
  'If an account exists for that email, we sent a password reset link.';

export interface IInviteAutoVerifyReader {
  findByTokenHash(tokenHash: string): Promise<{
    inviteeEmail: string;
    status: string;
    expiresAt: Date;
  } | null>;
}

export interface AuthFacadeDeps {
  unitOfWork: IUnitOfWork;
  userReader: IUserReader;
  userWriter: IUserWriter;
  refreshTokenRepo: IRefreshTokenRepository;
  emailVerificationRepo: IEmailVerificationRepository;
  passwordResetRepo: IPasswordResetRepository;
  emailSender: IEmailSender;
  frontendUrl: string;
  passwordHasher: IPasswordHasher;
  tokenService: ITokenService;
  refreshTokenTtlDays: number;
  logger: Logger;
  inviteReader?: IInviteAutoVerifyReader;
}

export class AuthFacade {
  public constructor(private readonly deps: AuthFacadeDeps) {}

  private nextRefreshExpiry(): Date {
    const ms = this.deps.refreshTokenTtlDays * 24 * 60 * 60 * 1000;
    return new Date(Date.now() + ms);
  }

  private nextVerificationExpiry(): Date {
    return new Date(Date.now() + VERIFICATION_TTL_HOURS * 60 * 60 * 1000);
  }

  private nextPasswordResetExpiry(): Date {
    return new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000);
  }

  private buildVerifyUrl(rawToken: string): string {
    const base = this.deps.frontendUrl.replace(/\/+$/, '');
    return `${base}/verify-email/confirm?token=${encodeURIComponent(rawToken)}`;
  }

  private buildResetPasswordUrl(rawToken: string): string {
    const base = this.deps.frontendUrl.replace(/\/+$/, '');
    return `${base}/reset-password?token=${encodeURIComponent(rawToken)}`;
  }

  private computeRetryAfterSeconds(lastCreatedAt: Date | undefined): number {
    if (!lastCreatedAt) return 0;
    const elapsedSeconds = Math.floor((Date.now() - lastCreatedAt.getTime()) / 1000);
    return Math.max(0, RESEND_COOLDOWN_SECONDS - elapsedSeconds);
  }

  public async register(
    input: RegisterInput,
    meta: RequestMetadata,
  ): Promise<AuthSessionResult> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const normalizedUsername = input.username.trim().toLowerCase();

    const [existingEmail, existingUsername] = await Promise.all([
      this.deps.userReader.findByEmail(normalizedEmail),
      this.deps.userReader.findByUsername(normalizedUsername),
    ]);

    if (existingEmail) {
      throw new ValidationError({ email: 'already in use' });
    }
    if (existingUsername) {
      throw new ValidationError({ username: 'already in use' });
    }

    let autoVerifiedAt: Date | null = null;
    if (input.inviteToken && this.deps.inviteReader) {
      const invite = await this.deps.inviteReader.findByTokenHash(sha256Hex(input.inviteToken));
      if (
        invite &&
        invite.status === 'PENDING' &&
        invite.expiresAt.getTime() > Date.now() &&
        invite.inviteeEmail.toLowerCase() === normalizedEmail
      ) {
        autoVerifiedAt = new Date();
      }
    }

    const passwordHash = await this.deps.passwordHasher.hash(input.password);
    const rawRefreshToken = generateOpaqueToken(48);
    const refreshTokenHash = sha256Hex(rawRefreshToken);

    const rawVerifyToken = autoVerifiedAt === null ? generateOpaqueToken(32) : null;
    const verifyTokenExpiry = this.nextVerificationExpiry();

    const createdUser = await this.deps.unitOfWork.runInTransaction(async (tx) => {
      const user = await this.deps.userWriter.create(
        {
          name: input.name,
          username: normalizedUsername,
          email: normalizedEmail,
          passwordHash,
          emailVerifiedAt: autoVerifiedAt,
        },
        tx,
      );

      await this.deps.refreshTokenRepo.createSession(
        {
          userId: user.id,
          userAgent: meta.userAgent,
          tokenHash: refreshTokenHash,
          expiresAt: this.nextRefreshExpiry(),
        },
        tx,
      );

      if (rawVerifyToken !== null) {
        await this.deps.emailVerificationRepo.createReplacingActive(
          user.id,
          sha256Hex(rawVerifyToken),
          verifyTokenExpiry,
          tx,
        );
      }

      return user;
    });

    if (rawVerifyToken !== null) {
      await this.deps.emailSender.sendEmailVerification({
        toEmail: createdUser.email,
        recipientName: createdUser.name,
        verifyUrl: this.buildVerifyUrl(rawVerifyToken),
        expiresAt: verifyTokenExpiry,
      });
    }

    const accessToken = this.deps.tokenService.signAccessToken({
      sub: createdUser.id,
      email: createdUser.email,
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      user: UserMapper.toDto(createdUser),
    };
  }

  public async login(input: LoginInput, meta: RequestMetadata): Promise<AuthSessionResult> {
    const user = await this.deps.userReader.findByEmailOrUsername(input.emailOrUsername);
    if (!user) {
      throw new UnauthorizedError('Invalid credentials');
    }

    const passwordValid = await this.deps.passwordHasher.verify(input.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedError('Invalid credentials');
    }

    const rawRefreshToken = generateOpaqueToken(48);
    await this.deps.refreshTokenRepo.createSession({
      userId: user.id,
      userAgent: meta.userAgent,
      tokenHash: sha256Hex(rawRefreshToken),
      expiresAt: this.nextRefreshExpiry(),
    });

    const accessToken = this.deps.tokenService.signAccessToken({
      sub: user.id,
      email: user.email,
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      user: UserMapper.toDto(user),
    };
  }

  public async refresh(rawRefreshToken: string | undefined): Promise<AuthSessionResult> {
    if (!rawRefreshToken) {
      throw new UnauthorizedError('Refresh token missing');
    }

    const tokenHash = sha256Hex(rawRefreshToken);
    const record = await this.deps.refreshTokenRepo.findByTokenHash(tokenHash);
    if (!record) {
      throw new UnauthorizedError('Invalid refresh token');
    }

    // A token replayed moments after its rotation is usually a client racing itself (tabs, retries),
    // so refuse it without ending the session. Clients that stay locked out revoke via logout.
    if (
      record.family.revokedAt === null &&
      record.replacedById !== null &&
      record.revokedAt !== null &&
      Date.now() - record.revokedAt.getTime() < ROTATION_GRACE_MS
    ) {
      this.deps.logger.warn(
        { familyId: record.familyId, userId: record.family.userId },
        'Refresh token replayed within rotation grace window',
      );
      throw new ConflictError(ALREADY_REFRESHED_MESSAGE);
    }

    if (record.family.revokedAt !== null || record.revokedAt !== null) {
      await this.deps.refreshTokenRepo.revokeFamily(record.familyId);
      this.deps.logger.warn(
        { familyId: record.familyId, userId: record.family.userId },
        'Refresh token reuse detected; session family revoked',
      );
      throw new UnauthorizedError('Refresh token reuse detected');
    }

    if (record.expiresAt.getTime() <= Date.now()) {
      await this.deps.refreshTokenRepo.revokeFamily(record.familyId);
      throw new UnauthorizedError('Refresh token expired');
    }

    const user = await this.deps.userReader.findAuthenticatedById(record.family.userId);
    if (!user) {
      await this.deps.refreshTokenRepo.revokeFamily(record.familyId);
      throw new UnauthorizedError('Account not found');
    }

    const nextRawRefreshToken = generateOpaqueToken(48);
    const rotated = await this.deps.unitOfWork.runInTransaction(async (tx) => {
      return this.deps.refreshTokenRepo.rotateToken(
        {
          oldTokenId: record.id,
          familyId: record.familyId,
          newTokenHash: sha256Hex(nextRawRefreshToken),
          newExpiresAt: this.nextRefreshExpiry(),
        },
        tx,
      );
    });
    if (!rotated) {
      // Not a 401: clients drop their session on 401, which would discard the winner's new token.
      throw new ConflictError(ALREADY_REFRESHED_MESSAGE);
    }

    const accessToken = this.deps.tokenService.signAccessToken({
      sub: user.id,
      email: user.email,
    });

    return {
      accessToken,
      refreshToken: nextRawRefreshToken,
      user: UserMapper.toDto(user),
    };
  }

  public async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) return;
    const record = await this.deps.refreshTokenRepo.findByTokenHash(sha256Hex(rawRefreshToken));
    if (record) {
      await this.deps.refreshTokenRepo.revokeFamily(record.familyId);
    }
  }

  public getMe(currentUser: AuthenticatedUser): UserDto {
    return UserMapper.toDto(currentUser);
  }

  public async verifyEmail(rawToken: string): Promise<VerifyEmailResultDto> {
    const record = await this.deps.emailVerificationRepo.findByTokenHash(sha256Hex(rawToken));
    if (!record) {
      throw new NotFoundError('Invalid verification token');
    }

    if (record.user.emailVerifiedAt !== null) {
      return {
        verified: true,
        already_verified: true,
        email: record.user.email,
      };
    }

    if (record.revokedAt !== null) {
      throw new AppError(
        400,
        'verification_token_superseded',
        'A newer verification email was requested. Please use the latest link in your inbox.',
      );
    }

    if (record.usedAt !== null) {
      throw new AppError(
        400,
        'verification_token_used',
        'This verification link has already been used.',
      );
    }

    if (record.expiresAt.getTime() <= Date.now()) {
      throw new AppError(
        400,
        'verification_token_expired',
        'This verification link has expired. Please request a new one.',
      );
    }

    const now = new Date();
    await this.deps.unitOfWork.runInTransaction(async (tx) => {
      await this.deps.emailVerificationRepo.markUsed(record.id, now, tx);
      await this.deps.userWriter.markEmailVerified(record.userId, now, tx);
    });

    return {
      verified: true,
      already_verified: false,
      email: record.user.email,
    };
  }

  public async getVerificationStatus(
    currentUser: AuthenticatedUser,
  ): Promise<VerificationStatusDto> {
    if (currentUser.emailVerifiedAt !== null) {
      return {
        email_verified: true,
        email: currentUser.email,
        retry_after_seconds: 0,
      };
    }

    const latest = await this.deps.emailVerificationRepo.findLatestForUser(currentUser.id);
    return {
      email_verified: false,
      email: currentUser.email,
      retry_after_seconds: this.computeRetryAfterSeconds(latest?.createdAt),
    };
  }

  public async resendVerification(
    currentUser: AuthenticatedUser,
  ): Promise<ResendVerificationResultDto> {
    if (currentUser.emailVerifiedAt !== null) {
      return {
        sent: false,
        already_verified: true,
        retry_after_seconds: 0,
      };
    }

    const latest = await this.deps.emailVerificationRepo.findLatestForUser(currentUser.id);
    const remaining = this.computeRetryAfterSeconds(latest?.createdAt);
    if (remaining > 0) {
      throw new AppError(
        429,
        'resend_cooldown',
        `Please wait ${String(remaining)}s before requesting another verification email.`,
      );
    }

    const rawToken = generateOpaqueToken(32);
    const expiresAt = this.nextVerificationExpiry();

    await this.deps.unitOfWork.runInTransaction(async (tx) => {
      await this.deps.emailVerificationRepo.createReplacingActive(
        currentUser.id,
        sha256Hex(rawToken),
        expiresAt,
        tx,
      );
    });

    await this.deps.emailSender.sendEmailVerification({
      toEmail: currentUser.email,
      recipientName: currentUser.name,
      verifyUrl: this.buildVerifyUrl(rawToken),
      expiresAt,
    });

    return {
      sent: true,
      already_verified: false,
      retry_after_seconds: RESEND_COOLDOWN_SECONDS,
    };
  }

  private assertPasswordResetTokenUsable(
    record: PasswordResetTokenRecord | null,
  ): asserts record is PasswordResetTokenRecord {
    if (!record) {
      throw new NotFoundError('Invalid password reset token');
    }
    if (record.revokedAt !== null) {
      throw new AppError(
        400,
        'reset_token_superseded',
        'A newer password reset link was requested. Please use the latest link in your inbox.',
      );
    }
    if (record.usedAt !== null) {
      throw new AppError(
        400,
        'reset_token_used',
        'This password reset link has already been used.',
      );
    }
    if (record.expiresAt.getTime() <= Date.now()) {
      throw new AppError(
        400,
        'reset_token_expired',
        'This password reset link has expired. Please request a new one.',
      );
    }
  }

  public async forgotPassword(input: ForgotPasswordInput): Promise<ForgotPasswordResultDto> {
    const user = await this.deps.userReader.findByEmail(input.email);
    if (!user) {
      return { sent: true, message: GENERIC_FORGOT_PASSWORD_MESSAGE };
    }

    const latest = await this.deps.passwordResetRepo.findLatestForUser(user.id);
    if (this.computeRetryAfterSeconds(latest?.createdAt) > 0) {
      return { sent: true, message: GENERIC_FORGOT_PASSWORD_MESSAGE };
    }

    const rawToken = generateOpaqueToken(32);
    const expiresAt = this.nextPasswordResetExpiry();

    const created = await this.deps.unitOfWork.runInTransaction(async (tx) => {
      return this.deps.passwordResetRepo.createReplacingActive(
        user.id,
        sha256Hex(rawToken),
        expiresAt,
        new Date(Date.now() - RESEND_COOLDOWN_SECONDS * 1000),
        tx,
      );
    });

    // A concurrent request already issued a link; respond exactly as for any other request.
    if (!created) {
      return { sent: true, message: GENERIC_FORGOT_PASSWORD_MESSAGE };
    }

    await this.deps.emailSender.sendPasswordReset({
      toEmail: user.email,
      recipientName: user.name,
      resetUrl: this.buildResetPasswordUrl(rawToken),
      expiresAt,
    });

    return { sent: true, message: GENERIC_FORGOT_PASSWORD_MESSAGE };
  }

  public async verifyPasswordResetToken(
    rawToken: string,
  ): Promise<VerifyPasswordResetResultDto> {
    const record = await this.deps.passwordResetRepo.findByTokenHash(sha256Hex(rawToken));
    this.assertPasswordResetTokenUsable(record);
    return {
      valid: true,
      email: record.user.email,
    };
  }

  public async resetPassword(
    rawToken: string,
    newPassword: string,
  ): Promise<ResetPasswordResultDto> {
    const record = await this.deps.passwordResetRepo.findByTokenHash(sha256Hex(rawToken));
    this.assertPasswordResetTokenUsable(record);

    const passwordHash = await this.deps.passwordHasher.hash(newPassword);
    const now = new Date();

    await this.deps.unitOfWork.runInTransaction(async (tx) => {
      const consumed = await this.deps.passwordResetRepo.consumeIfActive(record.id, now, tx);
      if (!consumed) {
        throw new AppError(
          400,
          'reset_token_used',
          'This password reset link has already been used.',
        );
      }

      await this.deps.userWriter.updatePasswordHash(record.userId, passwordHash, now, tx);
      await this.deps.refreshTokenRepo.revokeAllFamiliesForUser(record.userId, tx);
    });

    return { reset: true };
  }
}
