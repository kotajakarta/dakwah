import axios from 'axios';

const baseURL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001/api';

export const ACCESS_TOKEN_KEY = 'dakwah_access_token';

export const api = axios.create({
  baseURL,
  headers: {
    Accept: 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(ACCESS_TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (
      typeof error === 'object' &&
      error !== null &&
      'response' in error &&
      (error as { response?: { status?: number } }).response?.status === 401
    ) {
      const currentPath = window.location.pathname;
      if (currentPath !== '/login') {
        localStorage.removeItem(ACCESS_TOKEN_KEY);
        window.dispatchEvent(new Event('dakwah:unauthorized'));
      }
    }
    return Promise.reject(error);
  },
);
