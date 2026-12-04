import axios from 'axios';
import { toast } from 'sonner';
import { clearAccessToken, getAccessToken, setAccessToken } from '@/api/auth/tokenStore';
import type { AuthResponse } from '@/types';

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

const axiosInstance = axios.create({
  baseURL: BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'X-TaskFlow-Client': 'web',
  },
});

let refreshPromise: Promise<string> | null = null;

export const refreshSessionToken = async (): Promise<string> => {
  if (!refreshPromise) {
    refreshPromise = axios
      .post<AuthResponse>(
        `${BASE_URL}/auth/refresh`,
        {},
        {
          withCredentials: true,
          headers: {
            'Content-Type': 'application/json',
            'X-TaskFlow-Client': 'web',
          },
        },
      )
      .then((res) => {
        setAccessToken(res.data.accessToken);
        return res.data.accessToken;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
};

axiosInstance.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const PUBLIC_PATH_PREFIXES = [
  '/login',
  '/register',
  '/invites/accept',
  '/verify-email',
  '/forgot-password',
  '/reset-password',
];

axiosInstance.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      const originalConfig = error.config as
        | (typeof error.config & { _retry?: boolean })
        | undefined;
      const url = originalConfig?.url || '';

      if (!error.response && !error.status) {
        toast.error('Network unreachable. Please check your connection or server status.');
      } else if (
        status === 401 &&
        originalConfig &&
        !originalConfig._retry &&
        !url.includes('/auth/login') &&
        !url.includes('/auth/register') &&
        !url.includes('/auth/refresh')
      ) {
        originalConfig._retry = true;
        try {
          const nextToken = await refreshSessionToken();
          originalConfig.headers.Authorization = `Bearer ${nextToken}`;
          return axiosInstance(originalConfig);
        } catch {
          clearAccessToken();
          const currentPath = window.location.pathname;
          const isOnPublic = PUBLIC_PATH_PREFIXES.some((p) => currentPath.startsWith(p));
          if (!isOnPublic) {
            toast.error('Session expired. Please log in again.');
            setTimeout(() => {
              window.location.href = '/login';
            }, 600);
          }
        }
      } else if (status !== 401) {
        const message = error.response?.data?.message || 'Something went wrong. Please try again.';
        if (originalConfig?.method !== 'get') {
          toast.error(message);
        }
      }
    }
    return Promise.reject(error);
  },
);

export default axiosInstance;
