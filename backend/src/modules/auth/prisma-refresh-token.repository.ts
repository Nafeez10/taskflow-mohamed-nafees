import type { PrismaClient } from '@prisma/client';
import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type { RefreshTokenWithFamilyRecord } from './auth.types.js';
import type {
  CreateRefreshSessionInput,
  IRefreshTokenRepository,
  RotateRefreshTokenInput,
} from './refresh-token.repository.interface.js';

export class PrismaRefreshTokenRepository implements IRefreshTokenRepository {
  public constructor(private readonly db: PrismaClient) {}

  private client(tx?: TransactionContext): PrismaClient | TransactionContext {
    return tx ?? this.db;
  }

  public async createSession(
    input: CreateRefreshSessionInput,
    tx?: TransactionContext,
  ): Promise<void> {
    await this.client(tx).refreshTokenFamily.create({
      data: {
        userId: input.userId,
        userAgent: input.userAgent,
        tokens: {
          create: {
            tokenHash: input.tokenHash,
            expiresAt: input.expiresAt,
          },
        },
      },
    });
  }

  public async findByTokenHash(
    tokenHash: string,
    tx?: TransactionContext,
  ): Promise<RefreshTokenWithFamilyRecord | null> {
    return this.client(tx).refreshToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        familyId: true,
        tokenHash: true,
        expiresAt: true,
        revokedAt: true,
        family: {
          select: {
            id: true,
            userId: true,
            revokedAt: true,
          },
        },
      },
    });
  }

  public async rotateToken(
    input: RotateRefreshTokenInput,
    tx?: TransactionContext,
  ): Promise<void> {
    const db = this.client(tx);
    const created = await db.refreshToken.create({
      data: {
        familyId: input.familyId,
        tokenHash: input.newTokenHash,
        expiresAt: input.newExpiresAt,
      },
      select: { id: true },
    });

    await db.refreshToken.update({
      where: { id: input.oldTokenId },
      data: {
        revokedAt: new Date(),
        replacedById: created.id,
      },
    });
  }

  public async revokeFamily(familyId: string, tx?: TransactionContext): Promise<void> {
    await this.client(tx).refreshTokenFamily.updateMany({
      where: { id: familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  public async revokeAllFamiliesForUser(
    userId: string,
    tx?: TransactionContext,
  ): Promise<void> {
    await this.client(tx).refreshTokenFamily.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

