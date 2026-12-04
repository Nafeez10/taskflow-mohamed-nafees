import type { TransactionContext } from '../../shared/database/unit-of-work.interface.js';
import type { AuthenticatedUser } from '../../shared/types/common.js';
import type { CreateUserRecordInput, UserEntity } from './user.types.js';

export interface IUserReader {
  findAuthenticatedById(id: string, tx?: TransactionContext): Promise<AuthenticatedUser | null>;
  findByEmail(email: string, tx?: TransactionContext): Promise<UserEntity | null>;
  findByUsername(username: string, tx?: TransactionContext): Promise<UserEntity | null>;
  findByEmailOrUsername(identifier: string): Promise<UserEntity | null>;
  existsByEmail(email: string, tx?: TransactionContext): Promise<boolean>;
}

export interface IUserWriter {
  create(input: CreateUserRecordInput, tx?: TransactionContext): Promise<AuthenticatedUser>;
  markEmailVerified(
    userId: string,
    verifiedAt: Date,
    tx?: TransactionContext,
  ): Promise<void>;
  updatePasswordHash(
    userId: string,
    passwordHash: string,
    verifyIfUnverifiedAt: Date,
    tx?: TransactionContext,
  ): Promise<void>;
}

