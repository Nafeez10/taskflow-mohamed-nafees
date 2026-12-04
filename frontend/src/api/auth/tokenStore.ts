const REFRESH_TOKEN_STORAGE_KEY = 'tasksetter_refresh_token';

let inMemoryAccessToken: string | null = null;

export const getAccessToken = (): string | null => inMemoryAccessToken;

export const setAccessToken = (token: string | null): void => {
  inMemoryAccessToken = token;
};

export const clearAccessToken = (): void => {
  inMemoryAccessToken = null;
};

export const getStoredRefreshToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    const token = window.localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
    return token && token.trim().length > 0 ? token : null;
  } catch {
    return null;
  }
};

export const setStoredRefreshToken = (token: string | null | undefined): void => {
  if (typeof window === 'undefined') return;
  try {
    if (token && token.trim().length > 0) {
      window.localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restriction errors cleanly
  }
};

export const clearStoredRefreshToken = (): void => {
  setStoredRefreshToken(null);
};

export const clearSessionTokens = (): void => {
  clearAccessToken();
  clearStoredRefreshToken();
};
