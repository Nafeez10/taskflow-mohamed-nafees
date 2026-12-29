import type { Prisma, PrismaClient } from '@prisma/client';
import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type {
  IPasswordResetRepository,
  PasswordResetTokenRecord,
} from './password-reset.repository.interface.js';

const resetTokenInclude = {
  user: {
    select: {
      id: true,
      email: true,
    },
  },
} satisfies Prisma.PasswordResetTokenInclude;

export class PrismaPasswordResetRepository implements IPasswordResetRepository {
  public constructor(private readonly db: PrismaClient) {}

  private client(tx?: TransactionContext): PrismaClient | TransactionContext {
    return tx ?? this.db;
  }

  public async createReplacingActive(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
    supersedeUntil: Date,
    tx: TransactionContext,
  ): Promise<boolean> {
    await tx.passwordResetToken.updateMany({
      where: {
        userId,
        usedAt: null,
        revokedAt: null,
        createdAt: { lte: supersedeUntil },
      },
      data: {
        revokedAt: new Date(),
      },
    });

    const created = await tx.passwordResetToken.createMany({
      data: [{ userId, tokenHash, expiresAt }],
      skipDuplicates: true,
    });
    return created.count === 1;
  }

  public async findByTokenHash(
    tokenHash: string,
    tx?: TransactionContext,
  ): Promise<PasswordResetTokenRecord | null> {
    return this.client(tx).passwordResetToken.findUnique({
      where: { tokenHash },
      include: resetTokenInclude,
    });
  }

  public async findLatestForUser(
    userId: string,
    tx?: TransactionContext,
  ): Promise<PasswordResetTokenRecord | null> {
    return this.client(tx).passwordResetToken.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: resetTokenInclude,
    });
  }

  public async consumeIfActive(
    tokenId: string,
    usedAt: Date,
    tx: TransactionContext,
  ): Promise<boolean> {
    const updated = await tx.passwordResetToken.updateMany({
      where: {
        id: tokenId,
        usedAt: null,
        revokedAt: null,
      },
      data: { usedAt },
    });
    return updated.count === 1;
  }
}

