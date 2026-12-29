import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';

export interface PasswordResetTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  user: {
    id: string;
    email: string;
  };
}

export interface IPasswordResetRepository {
  /**
   * Supersedes active tokens created up to `supersedeUntil`. Returns false, creating nothing, if a
   * newer one is active because a concurrent request got there first.
   */
  createReplacingActive(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
    supersedeUntil: Date,
    tx: TransactionContext,
  ): Promise<boolean>;
  findByTokenHash(
    tokenHash: string,
    tx?: TransactionContext,
  ): Promise<PasswordResetTokenRecord | null>;
  findLatestForUser(
    userId: string,
    tx?: TransactionContext,
  ): Promise<PasswordResetTokenRecord | null>;
  /**
   * Atomically marks an active reset token as used; returns false if already used or revoked.
   */
  consumeIfActive(tokenId: string, usedAt: Date, tx: TransactionContext): Promise<boolean>;
}

