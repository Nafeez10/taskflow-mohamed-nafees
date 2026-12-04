import axios from 'axios';
import type { AuthLoginResponse } from '@/api/routes/AuthAPI/types';
import {
  clearSessionTokens,
  getStoredRefreshToken,
  setAccessToken,
  setStoredRefreshToken,
} from './tokenStore';

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';
const REFRESH_LOCK_NAME = 'tasksetter_refresh_lock';

let inFlightRefresh: Promise<AuthLoginResponse> | null = null;

async function executeRefreshRequest(): Promise<AuthLoginResponse> {
  const storedRefresh = getStoredRefreshToken();

  try {
    const res = await axios.post<AuthLoginResponse>(
      `${BASE_URL}/auth/refresh`,
      storedRefresh ? { refreshToken: storedRefresh } : {},
      {
        withCredentials: true,
        headers: {
          'Content-Type': 'application/json',
          'X-TaskFlow-Client': 'web',
        },
      },
    );

    setAccessToken(res.data.accessToken);
    if (res.data.refreshToken) {
      setStoredRefreshToken(res.data.refreshToken);
    }
    return res.data;
  } catch (err) {
    if (axios.isAxiosError(err)) {
      const status = err.response?.status;
      if (status === 401 || status === 403) {
        clearSessionTokens();
      }
    }
    throw err;
  }
}

/**
 * Serializes refresh-token rotation across both concurrent in-tab calls and
 * multiple browser tabs so rotating tokens never collide on reuse detection.
 */
export const performSessionRefresh = (): Promise<AuthLoginResponse> => {
  if (!inFlightRefresh) {
    const run = async (): Promise<AuthLoginResponse> => {
      if (typeof navigator !== 'undefined' && navigator.locks?.request) {
        return navigator.locks.request(REFRESH_LOCK_NAME, () => executeRefreshRequest());
      }
      return executeRefreshRequest();
    };

    inFlightRefresh = run().finally(() => {
      inFlightRefresh = null;
    });
  }

  return inFlightRefresh;
};

