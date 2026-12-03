import type { AuthenticatedUser, UserDto } from '../../shared/types/common.js';

export const UserMapper = {
  toDto(user: AuthenticatedUser): UserDto {
    return {
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email,
      email_verified: user.emailVerifiedAt !== null,
      created_at: user.createdAt.toISOString(),
    };
  },
};

