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

/** Kept well inside the server's 10s rotation grace window, where retrying is safe. */
const CONFLICT_RETRY_DELAYS_MS = [300, 1000];

let inFlightRefresh: Promise<AuthLoginResponse> | null = null;

async function revokeSession(refreshToken: string): Promise<void> {
  try {
    // No cookies: if the user has just logged in again, the cookie belongs to that new session.
    await axios.post(
      `${BASE_URL}/auth/logout`,
      { refreshToken },
      { headers: { 'X-TaskFlow-Client': 'web' } },
    );
    if (getStoredRefreshToken() === refreshToken) {
      clearSessionTokens();
    }
  } catch {
    // Keep the token: replaying it later makes the server revoke the session.
  }
}

async function executeRefreshRequest(attempt = 0): Promise<AuthLoginResponse> {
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
      const retryDelay = CONFLICT_RETRY_DELAYS_MS[attempt];
      if (status === 409 && retryDelay !== undefined) {
        // Another tab rotated this token first; by now it has stored the new one.
        await new Promise((resolve) => setTimeout(resolve, retryDelay));
        return executeRefreshRequest(attempt + 1);
      }
      if (status === 409 && storedRefresh && navigator.locks) {
        // The lock rules out our own tabs, so whoever holds the newer token is not us: end the session.
        await revokeSession(storedRefresh);
      }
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

