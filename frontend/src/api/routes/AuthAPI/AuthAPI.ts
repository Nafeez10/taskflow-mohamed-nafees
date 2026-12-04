import { performSessionRefresh } from '@/api/auth/refreshCoordinator';
import { getStoredRefreshToken } from '@/api/auth/tokenStore';
import axiosInstance from '@/api/axios/axiosInstance';
import type {
  AuthLoginResponse,
  AuthMeResponse,
  AuthRegisterResponse,
  ForgotPasswordPayload,
  ForgotPasswordResponse,
  LoginPayload,
  RegisterPayload,
  ResendVerificationResponse,
  ResetPasswordPayload,
  ResetPasswordResponse,
  VerificationStatusResponse,
  VerifyEmailResponse,
  VerifyPasswordResetResponse,
} from './types';

export const AuthAPI = {
  login: (data: LoginPayload) =>
    axiosInstance.post<AuthLoginResponse>('/auth/login', data).then((response) => response.data),

  register: (data: RegisterPayload) =>
    axiosInstance
      .post<AuthRegisterResponse>('/auth/register', data)
      .then((response) => response.data),

  refresh: () => performSessionRefresh(),

  logout: () => {
    const refreshToken = getStoredRefreshToken();
    return axiosInstance
      .post('/auth/logout', refreshToken ? { refreshToken } : {})
      .then(() => undefined);
  },

  me: () => axiosInstance.get<AuthMeResponse>('/auth/me').then((response) => response.data),

  verifyEmail: (token: string) =>
    axiosInstance
      .post<VerifyEmailResponse>('/auth/verify-email', { token })
      .then((response) => response.data),

  getVerificationStatus: () =>
    axiosInstance
      .get<VerificationStatusResponse>('/auth/verification-status')
      .then((response) => response.data),

  resendVerification: () =>
    axiosInstance
      .post<ResendVerificationResponse>('/auth/resend-verification')
      .then((response) => response.data),

  forgotPassword: (data: ForgotPasswordPayload) =>
    axiosInstance
      .post<ForgotPasswordResponse>('/auth/forgot-password', data)
      .then((response) => response.data),

  verifyPasswordResetToken: (token: string) =>
    axiosInstance
      .post<VerifyPasswordResetResponse>('/auth/reset-password/verify', { token })
      .then((response) => response.data),

  resetPassword: (data: ResetPasswordPayload) =>
    axiosInstance
      .post<ResetPasswordResponse>('/auth/reset-password', data)
      .then((response) => response.data),
};

export type {
  LoginPayload,
  RegisterPayload,
  ForgotPasswordPayload,
  ResetPasswordPayload,
  AuthLoginResponse,
  AuthRegisterResponse,
  AuthMeResponse,
  VerifyEmailResponse,
  VerificationStatusResponse,
  ResendVerificationResponse,
  ForgotPasswordResponse,
  VerifyPasswordResetResponse,
  ResetPasswordResponse,
};
