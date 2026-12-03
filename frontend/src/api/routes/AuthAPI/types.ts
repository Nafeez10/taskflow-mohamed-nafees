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
  user: User;
}

export interface AuthRegisterResponse {
  accessToken: string;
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

export type AuthMeResponse = User;
