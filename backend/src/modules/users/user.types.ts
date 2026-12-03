import type { AuthenticatedUser } from '../../shared/types/common.js';

export interface UserEntity extends AuthenticatedUser {
  passwordHash: string;
}

export interface CreateUserRecordInput {
  name: string;
  username: string;
  email: string;
  passwordHash: string;
  emailVerifiedAt?: Date | null;
}

