import type { User } from '@/types';

export interface LoginPayload {
  emailOrUsername: string;
  password: string;
}

export interface RegisterPayload {
  name: string;
  username: string;
  email: string;
  password: string;
  inviteToken?: string;
}

export interface AuthLoginResponse {
  accessToken: string;
  refreshToken?: string;
  user: User;
}

export interface AuthRegisterResponse {
  accessToken: string;
  refreshToken?: string;
  user: User;
}

export interface VerifyEmailResponse {
  verified: boolean;
  already_verified: boolean;
  email: string;
}

export interface VerificationStatusResponse {
  email_verified: boolean;
  email: string;
  retry_after_seconds: number;
}

export interface ResendVerificationResponse {
  sent: boolean;
  already_verified: boolean;
  retry_after_seconds: number;
}

export interface ForgotPasswordPayload {
  email: string;
}

export interface ForgotPasswordResponse {
  sent: boolean;
  message: string;
}

export interface VerifyPasswordResetResponse {
  valid: boolean;
  email: string;
}

export interface ResetPasswordPayload {
  token: string;
  password: string;
}

export interface ResetPasswordResponse {
  reset: boolean;
}

export type AuthMeResponse = User;
