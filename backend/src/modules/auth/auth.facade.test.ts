import { describe, expect, it, vi } from 'vitest';
import pino from 'pino';
import type { IUnitOfWork, TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type { IEmailSender } from '../../shared/email/email-sender.interface.js';
import { AppError, ConflictError, UnauthorizedError, ValidationError } from '../../shared/errors/app-error.js';
import type { IPasswordHasher } from '../../shared/security/password-hasher.interface.js';
import type { AccessTokenPayload, ITokenService } from '../../shared/security/token-service.interface.js';
import type { AuthenticatedUser } from '../../shared/types/common.js';
import type { CreateUserRecordInput, IUserReader, IUserWriter, UserEntity } from '../users/index.js';
import { AuthFacade, type IInviteAutoVerifyReader } from './auth.facade.js';
import { registerBodySchema } from './auth.validator.js';
import type { RefreshTokenWithFamilyRecord } from './auth.types.js';
import type {
  EmailVerificationTokenRecord,
  IEmailVerificationRepository,
} from './email-verification.repository.interface.js';
import type {
  IPasswordResetRepository,
  PasswordResetTokenRecord,
} from './password-reset.repository.interface.js';
import type {
  CreateRefreshSessionInput,
  IRefreshTokenRepository,
  RotateRefreshTokenInput,
} from './refresh-token.repository.interface.js';

const silentLogger = pino({ level: 'silent' });

class FakeUnitOfWork implements IUnitOfWork {
  public async runInTransaction<T>(work: (tx: TransactionContext) => Promise<T>): Promise<T> {
    return work({} as TransactionContext);
  }
}

class InMemoryUserRepo implements IUserReader, IUserWriter {
  public readonly users: UserEntity[] = [];

  public async findAuthenticatedById(id: string): Promise<AuthenticatedUser | null> {
    const u = this.users.find((x) => x.id === id);
    if (!u) return null;
    return Promise.resolve({
      id: u.id,
      name: u.name,
      username: u.username,
      email: u.email,
      emailVerifiedAt: u.emailVerifiedAt,
      createdAt: u.createdAt,
    });
  }

  public async findByEmail(email: string): Promise<UserEntity | null> {
    return Promise.resolve(this.users.find((x) => x.email === email.toLowerCase()) ?? null);
  }

  public async findByUsername(username: string): Promise<UserEntity | null> {
    const normalized = username.trim().toLowerCase();
    return Promise.resolve(this.users.find((x) => x.username === normalized) ?? null);
  }

  public async findByEmailOrUsername(identifier: string): Promise<UserEntity | null> {
    const normalized = identifier.trim().toLowerCase();
    return Promise.resolve(
      this.users.find(
        (x) => x.email === normalized || x.username === normalized,
      ) ?? null,
    );
  }

  public async existsByEmail(email: string): Promise<boolean> {
    return Promise.resolve(this.users.some((x) => x.email === email.toLowerCase()));
  }

  public async create(input: CreateUserRecordInput): Promise<AuthenticatedUser> {
    const user: UserEntity = {
      id: `user-${String(this.users.length + 1)}`,
      name: input.name,
      username: input.username.trim().toLowerCase(),
      email: input.email.trim().toLowerCase(),
      emailVerifiedAt: input.emailVerifiedAt ?? null,
      passwordHash: input.passwordHash,
      createdAt: new Date(),
    };
    this.users.push(user);
    return Promise.resolve({
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email,
      emailVerifiedAt: user.emailVerifiedAt,
      createdAt: user.createdAt,
    });
  }

  public async markEmailVerified(userId: string, verifiedAt: Date): Promise<void> {
    const u = this.users.find((x) => x.id === userId);
    if (u && u.emailVerifiedAt === null) {
      u.emailVerifiedAt = verifiedAt;
    }
    await Promise.resolve();
  }

  public async updatePasswordHash(
    userId: string,
    passwordHash: string,
    verifyIfUnverifiedAt: Date,
  ): Promise<void> {
    const u = this.users.find((x) => x.id === userId);
    if (u) {
      u.passwordHash = passwordHash;
      if (u.emailVerifiedAt === null) {
        u.emailVerifiedAt = verifyIfUnverifiedAt;
      }
    }
    await Promise.resolve();
  }
}

class InMemoryRefreshRepo implements IRefreshTokenRepository {
  public readonly tokens: RefreshTokenWithFamilyRecord[] = [];
  public readonly revokedFamilies = new Set<string>();

  public async createSession(input: CreateRefreshSessionInput): Promise<void> {
    const familyId = `fam-${String(this.tokens.length + 1)}`;
    this.tokens.push({
      id: `tok-${String(this.tokens.length + 1)}`,
      familyId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      revokedAt: null,
      replacedById: null,
      family: {
        id: familyId,
        userId: input.userId,
        revokedAt: null,
      },
    });
    await Promise.resolve();
  }

  public async findByTokenHash(tokenHash: string): Promise<RefreshTokenWithFamilyRecord | null> {
    const found = this.tokens.find((t) => t.tokenHash === tokenHash);
    if (!found) return Promise.resolve(null);
    return Promise.resolve({
      ...found,
      family: {
        ...found.family,
        revokedAt: this.revokedFamilies.has(found.familyId) ? new Date() : found.family.revokedAt,
      },
    });
  }

  public async rotateToken(input: RotateRefreshTokenInput): Promise<boolean> {
    const existing = this.tokens.find((t) => t.id === input.oldTokenId);
    const claimed = existing !== undefined && existing.revokedAt === null;
    if (claimed) {
      const newId = `tok-${String(this.tokens.length + 1)}`;
      existing.revokedAt = new Date();
      existing.replacedById = newId;
      this.tokens.push({
        id: newId,
        familyId: input.familyId,
        tokenHash: input.newTokenHash,
        expiresAt: input.newExpiresAt,
        revokedAt: null,
        replacedById: null,
        family: existing.family,
      });
    }
    return Promise.resolve(claimed);
  }

  public async revokeFamily(familyId: string): Promise<void> {
    this.revokedFamilies.add(familyId);
    await Promise.resolve();
  }

  public async revokeAllFamiliesForUser(userId: string): Promise<void> {
    for (const tok of this.tokens) {
      if (tok.family.userId === userId) {
        this.revokedFamilies.add(tok.familyId);
      }
    }
    await Promise.resolve();
  }
}

class InMemoryPasswordResetRepo implements IPasswordResetRepository {
  public readonly records: PasswordResetTokenRecord[] = [];

  public constructor(private readonly userRepo: InMemoryUserRepo) {}

  private syncUser(rec: PasswordResetTokenRecord): PasswordResetTokenRecord {
    const u = this.userRepo.users.find((x) => x.id === rec.userId);
    return {
      ...rec,
      user: {
        id: rec.userId,
        email: u?.email ?? rec.user.email,
      },
    };
  }

  public async createReplacingActive(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
    supersedeUntil: Date,
  ): Promise<boolean> {
    for (const r of this.records) {
      if (r.userId === userId && r.usedAt === null && r.revokedAt === null) {
        if (r.createdAt > supersedeUntil) return Promise.resolve(false);
        r.revokedAt = new Date();
      }
    }
    const u = this.userRepo.users.find((x) => x.id === userId);
    this.records.push({
      id: `prt-${String(this.records.length + 1)}`,
      userId,
      tokenHash,
      expiresAt,
      usedAt: null,
      revokedAt: null,
      createdAt: new Date(),
      user: {
        id: userId,
        email: u?.email ?? '',
      },
    });
    return Promise.resolve(true);
  }

  public async findByTokenHash(tokenHash: string): Promise<PasswordResetTokenRecord | null> {
    const found = this.records.find((r) => r.tokenHash === tokenHash);
    return Promise.resolve(found ? this.syncUser(found) : null);
  }

  public async findLatestForUser(userId: string): Promise<PasswordResetTokenRecord | null> {
    const matching = this.records.filter((r) => r.userId === userId);
    const last = matching[matching.length - 1];
    return Promise.resolve(last ? this.syncUser(last) : null);
  }

  public async consumeIfActive(tokenId: string, usedAt: Date): Promise<boolean> {
    const found = this.records.find((r) => r.id === tokenId);
    if (!found || found.usedAt !== null || found.revokedAt !== null) {
      return Promise.resolve(false);
    }
    found.usedAt = usedAt;
    return Promise.resolve(true);
  }
}

class InMemoryEmailVerificationRepo implements IEmailVerificationRepository {
  public readonly records: EmailVerificationTokenRecord[] = [];

  public constructor(private readonly userRepo: InMemoryUserRepo) {}

  private syncUser(rec: EmailVerificationTokenRecord): EmailVerificationTokenRecord {
    const u = this.userRepo.users.find((x) => x.id === rec.userId);
    return {
      ...rec,
      user: {
        id: rec.userId,
        email: u?.email ?? rec.user.email,
        emailVerifiedAt: u?.emailVerifiedAt ?? null,
      },
    };
  }

  public async createReplacingActive(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void> {
    for (const r of this.records) {
      if (r.userId === userId && r.usedAt === null && r.revokedAt === null) {
        r.revokedAt = new Date();
      }
    }
    const u = this.userRepo.users.find((x) => x.id === userId);
    this.records.push({
      id: `evt-${String(this.records.length + 1)}`,
      userId,
      tokenHash,
      expiresAt,
      usedAt: null,
      revokedAt: null,
      createdAt: new Date(),
      user: {
        id: userId,
        email: u?.email ?? '',
        emailVerifiedAt: u?.emailVerifiedAt ?? null,
      },
    });
    await Promise.resolve();
  }

  public async findByTokenHash(tokenHash: string): Promise<EmailVerificationTokenRecord | null> {
    const found = this.records.find((r) => r.tokenHash === tokenHash);
    return Promise.resolve(found ? this.syncUser(found) : null);
  }

  public async findLatestForUser(userId: string): Promise<EmailVerificationTokenRecord | null> {
    const matching = this.records.filter((r) => r.userId === userId);
    const last = matching[matching.length - 1];
    return Promise.resolve(last ? this.syncUser(last) : null);
  }

  public async markUsed(tokenId: string, usedAt: Date): Promise<void> {
    const found = this.records.find((r) => r.id === tokenId);
    if (found) found.usedAt = usedAt;
    await Promise.resolve();
  }
}

function buildAuthFacade(inviteReader?: IInviteAutoVerifyReader): {
  facade: AuthFacade;
  userRepo: InMemoryUserRepo;
  refreshRepo: InMemoryRefreshRepo;
  verifyRepo: InMemoryEmailVerificationRepo;
  resetRepo: InMemoryPasswordResetRepo;
  sendVerificationSpy: ReturnType<typeof vi.fn<IEmailSender['sendEmailVerification']>>;
  sendPasswordResetSpy: ReturnType<typeof vi.fn<IEmailSender['sendPasswordReset']>>;
} {
  const userRepo = new InMemoryUserRepo();
  const refreshRepo = new InMemoryRefreshRepo();
  const verifyRepo = new InMemoryEmailVerificationRepo(userRepo);
  const resetRepo = new InMemoryPasswordResetRepo(userRepo);
  const sendVerificationSpy = vi.fn<IEmailSender['sendEmailVerification']>(() => Promise.resolve());
  const sendPasswordResetSpy = vi.fn<IEmailSender['sendPasswordReset']>(() => Promise.resolve());
  const emailSender: IEmailSender = {
    sendProjectInvite: vi.fn(() => Promise.resolve()),
    sendEmailVerification: sendVerificationSpy,
    sendPasswordReset: sendPasswordResetSpy,
  };
  const passwordHasher: IPasswordHasher = {
    hash: vi.fn((pw: string) => Promise.resolve(`hashed:${pw}`)),
    verify: vi.fn((pw: string, hash: string) => Promise.resolve(hash === `hashed:${pw}`)),
  };
  const tokenService: ITokenService = {
    signAccessToken: (p: AccessTokenPayload) => `jwt:${p.sub}`,
    verifyAccessToken: (t: string) => ({ sub: t.replace('jwt:', ''), email: 'a@b.com' }),
  };

  const facade = new AuthFacade({
    unitOfWork: new FakeUnitOfWork(),
    userReader: userRepo,
    userWriter: userRepo,
    refreshTokenRepo: refreshRepo,
    emailVerificationRepo: verifyRepo,
    passwordResetRepo: resetRepo,
    emailSender,
    frontendUrl: 'http://localhost:5173',
    passwordHasher,
    tokenService,
    refreshTokenTtlDays: 7,
    logger: silentLogger,
    ...(inviteReader ? { inviteReader } : {}),
  });

  return {
    facade,
    userRepo,
    refreshRepo,
    verifyRepo,
    resetRepo,
    sendVerificationSpy,
    sendPasswordResetSpy,
  };
}

describe('AuthFacade', () => {
  it('registers user unverified, sends verification email, and verifies token cleanly', async () => {
    const { facade, userRepo, sendVerificationSpy } = buildAuthFacade();
    const res = await facade.register(
      {
        name: 'Alice',
        username: 'alice',
        email: 'Alice@Example.com',
        password: 'password123',
      },
      { userAgent: 'vitest' },
    );

    expect(res.user.email).toBe('alice@example.com');
    expect(res.user.email_verified).toBe(false);
    expect(sendVerificationSpy).toHaveBeenCalledTimes(1);

    const payload = sendVerificationSpy.mock.calls[0]?.[0];
    const token = new URL(payload?.verifyUrl ?? '').searchParams.get('token') ?? '';
    expect(token.length).toBeGreaterThan(20);

    const verified = await facade.verifyEmail(token);
    expect(verified.verified).toBe(true);
    expect(verified.already_verified).toBe(false);
    expect(userRepo.users[0]?.emailVerifiedAt).not.toBeNull();

    // Idempotent second verification click returns already_verified
    const second = await facade.verifyEmail(token);
    expect(second.verified).toBe(true);
    expect(second.already_verified).toBe(true);
  });

  it('enforces 60s resend cooldown and supersedes previous active token', async () => {
    const { facade, userRepo, verifyRepo, sendVerificationSpy } = buildAuthFacade();
    await facade.register(
      { name: 'Bob', username: 'bob', email: 'bob@example.com', password: 'password123' },
      { userAgent: null },
    );

    const firstUrl = sendVerificationSpy.mock.calls[0]?.[0]?.verifyUrl ?? '';
    const firstToken = new URL(firstUrl).searchParams.get('token') ?? '';
    const bobUser = await userRepo.findAuthenticatedById('user-1');
    expect(bobUser).not.toBeNull();

    // Immediate resend hits 60s cooldown
    if (bobUser) {
      await expect(facade.resendVerification(bobUser)).rejects.toThrow(AppError);
    }

    // Backdate creation timestamp by 61s and resend
    const firstRecord = verifyRepo.records[0];
    if (firstRecord) {
      firstRecord.createdAt = new Date(Date.now() - 61_000);
    }
    if (bobUser) {
      const resent = await facade.resendVerification(bobUser);
      expect(resent.sent).toBe(true);
      expect(resent.retry_after_seconds).toBe(60);
    }

    // Old link is superseded; new link succeeds
    await expect(facade.verifyEmail(firstToken)).rejects.toThrow('A newer verification email');
    const secondUrl = sendVerificationSpy.mock.calls[1]?.[0]?.verifyUrl ?? '';
    const secondToken = new URL(secondUrl).searchParams.get('token') ?? '';
    const result = await facade.verifyEmail(secondToken);
    expect(result.verified).toBe(true);
  });

  it('auto-verifies user registering with a matching pending inviteToken', async () => {
    const inviteReader: IInviteAutoVerifyReader = {
      findByTokenHash: () =>
        Promise.resolve({
          inviteeEmail: 'invited@example.com',
          status: 'PENDING',
          expiresAt: new Date(Date.now() + 60_000),
        }),
    };
    const { facade, sendVerificationSpy } = buildAuthFacade(inviteReader);
    const res = await facade.register(
      {
        name: 'Invited',
        username: 'invited',
        email: 'invited@example.com',
        password: 'password123',
        inviteToken: '1234567890abcdef1234567890abcdef',
      },
      { userAgent: null },
    );

    expect(res.user.email_verified).toBe(true);
    expect(sendVerificationSpy).not.toHaveBeenCalled();
  });

  it('rejects duplicate email on register with field error', async () => {
    const { facade } = buildAuthFacade();
    await facade.register(
      { name: 'Alice', username: 'alice', email: 'alice@example.com', password: 'password123' },
      { userAgent: null },
    );

    await expect(
      facade.register(
        { name: 'Alice2', username: 'alice2', email: 'alice@example.com', password: 'password123' },
        { userAgent: null },
      ),
    ).rejects.toThrow(ValidationError);
  });

  it('rotates refresh token and revokes entire family on token reuse', async () => {
    const { facade, refreshRepo } = buildAuthFacade();
    const initial = await facade.register(
      { name: 'Bob', username: 'bob', email: 'bob@example.com', password: 'password123' },
      { userAgent: null },
    );

    const rotated = await facade.refresh(initial.refreshToken);
    expect(rotated.refreshToken).not.toBe(initial.refreshToken);

    // Inside the grace window a replay is refused without touching the session
    await expect(facade.refresh(initial.refreshToken)).rejects.toThrow(ConflictError);
    expect(refreshRepo.revokedFamilies.size).toBe(0);

    const spent = refreshRepo.tokens[0];
    if (spent) spent.revokedAt = new Date(Date.now() - 11_000);
    await expect(facade.refresh(initial.refreshToken)).rejects.toThrow(UnauthorizedError);
    expect(refreshRepo.revokedFamilies.size).toBe(1);
    await expect(facade.refresh(rotated.refreshToken)).rejects.toThrow(UnauthorizedError);
  });

  it('lets one of two concurrent refreshes win without revoking the session', async () => {
    const { facade, refreshRepo } = buildAuthFacade();
    const initial = await facade.register(
      { name: 'Bob', username: 'bob', email: 'bob@example.com', password: 'password123' },
      { userAgent: null },
    );

    const results = await Promise.allSettled([
      facade.refresh(initial.refreshToken),
      facade.refresh(initial.refreshToken),
    ]);

    const won = results.filter((r) => r.status === 'fulfilled');
    const lost = results.filter((r) => r.status === 'rejected');
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect(lost[0]?.reason).toBeInstanceOf(ConflictError);
    expect(refreshRepo.revokedFamilies.size).toBe(0);
    await expect(facade.refresh(won[0]?.value.refreshToken)).resolves.toBeDefined();
  });

  it('rejects uppercase characters in registerBodySchema username', () => {
    const parsed = registerBodySchema.safeParse({
      name: 'Nafeez',
      username: 'Nafeez',
      email: 'nafeez@example.com',
      password: 'password123',
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.flatten().fieldErrors.username?.[0]).toContain('lowercase');
    }
  });

  it('treats mixed-case username as colliding on register and logs in case-insensitively', async () => {
    const { facade } = buildAuthFacade();
    await facade.register(
      { name: 'Nafeez', username: 'nafeez', email: 'nafeez@example.com', password: 'password123' },
      { userAgent: null },
    );

    await expect(
      facade.register(
        { name: 'Nafeez Two', username: 'Nafeez', email: 'other@example.com', password: 'password123' },
        { userAgent: null },
      ),
    ).rejects.toThrow(ValidationError);

    const loggedIn = await facade.login(
      { emailOrUsername: 'Nafeez', password: 'password123' },
      { userAgent: null },
    );
    expect(loggedIn.user.username).toBe('nafeez');
  });

  it('returns uniform generic response for unknown email on forgotPassword without sending email', async () => {
    const { facade, sendPasswordResetSpy } = buildAuthFacade();
    const res = await facade.forgotPassword({ email: 'nobody@example.com' });
    expect(res.sent).toBe(true);
    expect(sendPasswordResetSpy).not.toHaveBeenCalled();
  });

  it('handles cooldown, supersedes prior reset link, resets password, and revokes all sessions', async () => {
    const { facade, userRepo, resetRepo, refreshRepo, sendPasswordResetSpy } = buildAuthFacade();
    const reg = await facade.register(
      { name: 'Carol', username: 'carol', email: 'carol@example.com', password: 'oldpassword1' },
      { userAgent: 'dev1' },
    );

    await facade.forgotPassword({ email: 'carol@example.com' });
    expect(sendPasswordResetSpy).toHaveBeenCalledTimes(1);
    const firstUrl = sendPasswordResetSpy.mock.calls[0]?.[0]?.resetUrl ?? '';
    const firstToken = new URL(firstUrl).searchParams.get('token') ?? '';

    // Within 60s cooldown: returns generic 200 without sending duplicate email
    const suppressed = await facade.forgotPassword({ email: 'carol@example.com' });
    expect(suppressed.sent).toBe(true);
    expect(sendPasswordResetSpy).toHaveBeenCalledTimes(1);

    // Advance past 60s cooldown and request again -> supersedes first token
    const firstRecord = resetRepo.records[0];
    if (firstRecord) {
      firstRecord.createdAt = new Date(Date.now() - 61_000);
    }
    await facade.forgotPassword({ email: 'carol@example.com' });
    expect(sendPasswordResetSpy).toHaveBeenCalledTimes(2);

    await expect(facade.verifyPasswordResetToken(firstToken)).rejects.toThrow(
      'A newer password reset link',
    );

    const secondUrl = sendPasswordResetSpy.mock.calls[1]?.[0]?.resetUrl ?? '';
    const secondToken = new URL(secondUrl).searchParams.get('token') ?? '';
    const verified = await facade.verifyPasswordResetToken(secondToken);
    expect(verified).toEqual({ valid: true, email: 'carol@example.com' });

    const resetRes = await facade.resetPassword(secondToken, 'newpassword2');
    expect(resetRes.reset).toBe(true);
    expect(userRepo.users[0]?.emailVerifiedAt).not.toBeNull();
    expect(refreshRepo.revokedFamilies.size).toBe(1);

    // Old refresh token is revoked; single-use reset token fails on replay; new password logs in
    await expect(facade.refresh(reg.refreshToken)).rejects.toThrow(UnauthorizedError);
    await expect(facade.resetPassword(secondToken, 'anotherpw3')).rejects.toThrow(
      'already been used',
    );
    await expect(
      facade.login({ emailOrUsername: 'carol', password: 'oldpassword1' }, { userAgent: null }),
    ).rejects.toThrow(UnauthorizedError);

    const nextLogin = await facade.login(
      { emailOrUsername: 'carol', password: 'newpassword2' },
      { userAgent: null },
    );
    expect(nextLogin.user.username).toBe('carol');
  });
});
