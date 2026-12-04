import { type ReactNode, useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSWRConfig } from 'swr';
import {
  clearAccessToken,
  clearSessionTokens,
  setAccessToken,
  setStoredRefreshToken,
} from '@/api/auth/tokenStore';
import { AuthAPI } from '@/api/routes/AuthAPI';
import type { User } from '@/types';
import { buildVerifyEmailPath, sanitizeRedirectPath } from '@/utils/redirect';
import { AuthContext } from './AuthContext';

const AUTH_CHANNEL_NAME = 'taskflow_auth_sync';
const PUBLIC_AUTH_ROUTES = ['/login', '/register'];

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { mutate: globalMutate } = useSWRConfig();

  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const bootstrapSession = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await AuthAPI.refresh();
      setAccessToken(res.accessToken);
      setUser(res.user);
    } catch {
      clearAccessToken();
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    try {
      const me = await AuthAPI.me();
      setUser(me);
      return me;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    void bootstrapSession();
  }, [bootstrapSession]);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === 'logout') {
        clearSessionTokens();
        setUser(null);
        void globalMutate(() => true, undefined, { revalidate: false });
      } else if (event.data?.type === 'login') {
        void bootstrapSession();
      } else if (event.data?.type === 'email_verified') {
        void refreshUser();
      }
    };
    return () => channel.close();
  }, [bootstrapSession, refreshUser, globalMutate]);

  useEffect(() => {
    if (isLoading) return;
    if (user && PUBLIC_AUTH_ROUTES.includes(location.pathname)) {
      const params = new URLSearchParams(location.search);
      const redirect = sanitizeRedirectPath(params.get('redirect'));
      const inviteToken = params.get('inviteToken');
      if (inviteToken) return;
      if (!user.email_verified) {
        navigate(buildVerifyEmailPath({ redirect }), { replace: true });
        return;
      }
      navigate(redirect || '/organizations', { replace: true });
    }
  }, [user, isLoading, location.pathname, location.search, navigate]);

  const login = (accessToken: string, newUser: User, refreshToken?: string) => {
    setAccessToken(accessToken);
    if (refreshToken) {
      setStoredRefreshToken(refreshToken);
    }
    setUser(newUser);
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
      channel.postMessage({ type: 'login' });
      channel.close();
    }
  };

  const logout = async () => {
    try {
      await AuthAPI.logout();
    } catch {
      // Clear local state regardless of network outcome
    }
    clearSessionTokens();
    setUser(null);
    await globalMutate(() => true, undefined, { revalidate: false });
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
      channel.postMessage({ type: 'logout' });
      channel.close();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        logout,
        refreshUser,
        isAuthenticated: !!user,
        isLoading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
