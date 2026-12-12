import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ACCESS_TOKEN_KEY, api } from '../lib/api';
import type {
  AppModuleKey,
  AuthUser,
  PermissionAction,
  Role,
} from '../types/api';

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshMe: () => Promise<void>;
  hasRole: (...roles: Role[]) => boolean;
  can: (module: AppModuleKey, action?: PermissionAction) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchMe = useCallback(async () => {
    const token = localStorage.getItem(ACCESS_TOKEN_KEY);
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return;
    }

    try {
      const res = await api.get<{ user: AuthUser }>('/auth/me');
      setUser(res.data.user);
    } catch {
      localStorage.removeItem(ACCESS_TOKEN_KEY);
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchMe();
  }, [fetchMe]);

  useEffect(() => {
    const handleUnauthorized = () => {
      setUser(null);
      queryClient.clear();
    };
    window.addEventListener('dakwah:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('dakwah:unauthorized', handleUnauthorized);
    };
  }, [queryClient]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.post<{ accessToken: string; user: AuthUser }>(
        '/auth/login',
        { email, password },
      );
      localStorage.setItem(ACCESS_TOKEN_KEY, res.data.accessToken);
      setUser(res.data.user);
      queryClient.clear();
    },
    [queryClient],
  );

  const logout = useCallback(() => {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  const hasRole = useCallback(
    (...roles: Role[]) => {
      if (!user) return false;
      return roles.includes(user.role);
    },
    [user],
  );

  const can = useCallback(
    (module: AppModuleKey, action: PermissionAction = 'view') => {
      if (!user) return false;
      if (user.role === 'SUPER_ADMIN' || user.scope?.kode === 'SUPER_ADMIN') {
        return true;
      }
      return Boolean(user.permissions?.[module]?.[action]);
    },
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: Boolean(user),
      login,
      logout,
      refreshMe: fetchMe,
      hasRole,
      can,
    }),
    [user, isLoading, login, logout, fetchMe, hasRole, can],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider');
  }
  return ctx;
}
