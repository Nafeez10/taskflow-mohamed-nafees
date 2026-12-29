import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type { RefreshTokenWithFamilyRecord } from './auth.types.js';

export interface CreateRefreshSessionInput {
  userId: string;
  userAgent: string | null;
  tokenHash: string;
  expiresAt: Date;
}

export interface RotateRefreshTokenInput {
  oldTokenId: string;
  familyId: string;
  newTokenHash: string;
  newExpiresAt: Date;
}

export interface IRefreshTokenRepository {
  createSession(input: CreateRefreshSessionInput, tx?: TransactionContext): Promise<void>;
  findByTokenHash(
    tokenHash: string,
    tx?: TransactionContext,
  ): Promise<RefreshTokenWithFamilyRecord | null>;
  /**
   * Atomically replaces an active token; returns false, writing nothing, if it was already rotated.
   */
  rotateToken(input: RotateRefreshTokenInput, tx: TransactionContext): Promise<boolean>;
  revokeFamily(familyId: string, tx?: TransactionContext): Promise<void>;
  revokeAllFamiliesForUser(userId: string, tx?: TransactionContext): Promise<void>;
}

