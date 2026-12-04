import type { Prisma, PrismaClient } from '@prisma/client';
import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type { AuthenticatedUser } from '../../shared/types/common.js';
import type { IUserReader, IUserWriter } from './user.repository.interface.js';
import type { CreateUserRecordInput, UserEntity } from './user.types.js';

const publicUserSelect = {
  id: true,
  name: true,
  username: true,
  email: true,
  emailVerifiedAt: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

const userEntitySelect = {
  ...publicUserSelect,
  passwordHash: true,
} satisfies Prisma.UserSelect;

export class PrismaUserRepository implements IUserReader, IUserWriter {
  public constructor(private readonly db: PrismaClient) {}

  private client(tx?: TransactionContext): PrismaClient | TransactionContext {
    return tx ?? this.db;
  }

  public async findAuthenticatedById(
    id: string,
    tx?: TransactionContext,
  ): Promise<AuthenticatedUser | null> {
    return this.client(tx).user.findUnique({
      where: { id },
      select: publicUserSelect,
    });
  }

  public async findByEmail(
    email: string,
    tx?: TransactionContext,
  ): Promise<UserEntity | null> {
    return this.client(tx).user.findUnique({
      where: { email: email.trim().toLowerCase() },
      select: userEntitySelect,
    });
  }

  public async findByUsername(
    username: string,
    tx?: TransactionContext,
  ): Promise<UserEntity | null> {
    return this.client(tx).user.findUnique({
      where: { username: username.trim().toLowerCase() },
      select: userEntitySelect,
    });
  }

  public async findByEmailOrUsername(identifier: string): Promise<UserEntity | null> {
    const normalized = identifier.trim().toLowerCase();
    return this.db.user.findFirst({
      where: {
        OR: [{ email: normalized }, { username: normalized }],
      },
      select: userEntitySelect,
    });
  }

  public async existsByEmail(email: string, tx?: TransactionContext): Promise<boolean> {
    const count = await this.client(tx).user.count({
      where: { email: email.trim().toLowerCase() },
    });
    return count > 0;
  }

  public async create(
    input: CreateUserRecordInput,
    tx?: TransactionContext,
  ): Promise<AuthenticatedUser> {
    return this.client(tx).user.create({
      data: {
        name: input.name.trim(),
        username: input.username.trim().toLowerCase(),
        email: input.email.trim().toLowerCase(),
        passwordHash: input.passwordHash,
        ...(input.emailVerifiedAt !== undefined
          ? { emailVerifiedAt: input.emailVerifiedAt }
          : {}),
      },
      select: publicUserSelect,
    });
  }

  public async markEmailVerified(
    userId: string,
    verifiedAt: Date,
    tx?: TransactionContext,
  ): Promise<void> {
    await this.client(tx).user.updateMany({
      where: { id: userId, emailVerifiedAt: null },
      data: { emailVerifiedAt: verifiedAt },
    });
  }

  public async updatePasswordHash(
    userId: string,
    passwordHash: string,
    verifyIfUnverifiedAt: Date,
    tx?: TransactionContext,
  ): Promise<void> {
    const db = this.client(tx);
    await db.user.update({
      where: { id: userId },
      data: { passwordHash },
    });
    await db.user.updateMany({
      where: { id: userId, emailVerifiedAt: null },
      data: { emailVerifiedAt: verifyIfUnverifiedAt },
    });
  }
}

