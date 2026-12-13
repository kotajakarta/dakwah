import axios, { type InternalAxiosRequestConfig } from 'axios';
import {
  ACCESS_TOKEN_KEY,
  clearSsoTokens,
  getStoredAccessToken,
  hasSsoCallbackParams,
  refreshSsoToken,
} from './sso';

export { ACCESS_TOKEN_KEY };

const baseURL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001/api';

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

export const api = axios.create({
  baseURL,
  headers: {
    Accept: 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = getStoredAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 401 &&
      error.config
    ) {
      const originalConfig = error.config as RetryableRequestConfig;
      if (!originalConfig._retry) {
        originalConfig._retry = true;
        const newAccessToken = await refreshSsoToken();
        if (newAccessToken) {
          originalConfig.headers.Authorization = `Bearer ${newAccessToken}`;
          return api.request(originalConfig);
        }
      }

      const currentPath = window.location.pathname;
      const isSsoCallback =
        currentPath === '/auth/callback' ||
        (currentPath === '/' && hasSsoCallbackParams(window.location.search));
      if (currentPath !== '/login' && !isSsoCallback) {
        clearSsoTokens();
        window.dispatchEvent(new Event('dakwah:unauthorized'));
      }
    }
    return Promise.reject(error);
  },
);
