import type { UserDto } from '../../shared/types/common.js';

export interface AuthResponseDto {
  accessToken: string;
  user: UserDto;
}

export interface AuthSessionResult {
  accessToken: string;
  refreshToken: string;
  user: UserDto;
}

export interface VerifyEmailResultDto {
  verified: boolean;
  already_verified: boolean;
  email: string;
}

export interface VerificationStatusDto {
  email_verified: boolean;
  email: string;
  retry_after_seconds: number;
}

export interface ResendVerificationResultDto {
  sent: boolean;
  already_verified: boolean;
  retry_after_seconds: number;
}

export interface ForgotPasswordResultDto {
  sent: boolean;
  message: string;
}

export interface VerifyPasswordResetResultDto {
  valid: boolean;
  email: string;
}

export interface ResetPasswordResultDto {
  reset: boolean;
}

export interface RefreshTokenWithFamilyRecord {
  id: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
  family: {
    id: string;
    userId: string;
    revokedAt: Date | null;
  };
}

