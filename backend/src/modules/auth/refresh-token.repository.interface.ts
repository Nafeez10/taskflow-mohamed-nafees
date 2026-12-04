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
  rotateToken(input: RotateRefreshTokenInput, tx?: TransactionContext): Promise<void>;
  revokeFamily(familyId: string, tx?: TransactionContext): Promise<void>;
  revokeAllFamiliesForUser(userId: string, tx?: TransactionContext): Promise<void>;
}

