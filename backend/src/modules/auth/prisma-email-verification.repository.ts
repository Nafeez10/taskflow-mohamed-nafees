import type { Prisma, PrismaClient } from '@prisma/client';
import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type {
  EmailVerificationTokenRecord,
  IEmailVerificationRepository,
} from './email-verification.repository.interface.js';

const tokenInclude = {
  user: {
    select: {
      id: true,
      email: true,
      emailVerifiedAt: true,
    },
  },
} satisfies Prisma.EmailVerificationTokenInclude;

export class PrismaEmailVerificationRepository implements IEmailVerificationRepository {
  public constructor(private readonly db: PrismaClient) {}

  private client(tx?: TransactionContext): PrismaClient | TransactionContext {
    return tx ?? this.db;
  }

  public async createReplacingActive(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
    tx: TransactionContext,
  ): Promise<void> {
    await tx.emailVerificationToken.updateMany({
      where: {
        userId,
        usedAt: null,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    await tx.emailVerificationToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    });
  }

  public async findByTokenHash(
    tokenHash: string,
    tx?: TransactionContext,
  ): Promise<EmailVerificationTokenRecord | null> {
    return this.client(tx).emailVerificationToken.findUnique({
      where: { tokenHash },
      include: tokenInclude,
    });
  }

  public async findLatestForUser(
    userId: string,
    tx?: TransactionContext,
  ): Promise<EmailVerificationTokenRecord | null> {
    return this.client(tx).emailVerificationToken.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: tokenInclude,
    });
  }

  public async markUsed(
    tokenId: string,
    usedAt: Date,
    tx: TransactionContext,
  ): Promise<void> {
    await tx.emailVerificationToken.update({
      where: { id: tokenId },
      data: { usedAt },
    });
  }
}

