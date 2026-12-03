export interface AuthenticatedUser {
  id: string;
  name: string;
  username: string;
  email: string;
  emailVerifiedAt: Date | null;
  createdAt: Date;
}

export interface UserDto {
  id: string;
  name: string;
  username: string;
  email: string;
  email_verified: boolean;
  created_at: string;
}

export interface RequestMetadata {
  userAgent: string | null;
}

