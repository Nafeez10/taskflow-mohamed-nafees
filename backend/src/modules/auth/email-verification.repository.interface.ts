import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';

export interface EmailVerificationTokenRecord {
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
    emailVerifiedAt: Date | null;
  };
}

export interface IEmailVerificationRepository {
  createReplacingActive(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
    tx: TransactionContext,
  ): Promise<void>;
  findByTokenHash(
    tokenHash: string,
    tx?: TransactionContext,
  ): Promise<EmailVerificationTokenRecord | null>;
  findLatestForUser(
    userId: string,
    tx?: TransactionContext,
  ): Promise<EmailVerificationTokenRecord | null>;
  markUsed(tokenId: string, usedAt: Date, tx: TransactionContext): Promise<void>;
}

