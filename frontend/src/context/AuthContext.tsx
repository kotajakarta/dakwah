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
import { api } from '../lib/api';
import {
  clearSsoTokens,
  getStoredAccessToken,
  logoutSso,
  startSsoLogin,
} from '../lib/sso';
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
  loginWithSso: () => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<AuthUser | null>;
  hasRole: (...roles: Role[]) => boolean;
  can: (module: AppModuleKey, action?: PermissionAction) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchMe = useCallback(async (): Promise<AuthUser | null> => {
    const token = getStoredAccessToken();
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return null;
    }

    try {
      const res = await api.get<{ user: AuthUser }>('/auth/me');
      setUser(res.data.user);
      return res.data.user;
    } catch {
      clearSsoTokens();
      setUser(null);
      return null;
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

  const loginWithSso = useCallback(async () => {
    await startSsoLogin();
  }, []);

  const logout = useCallback(async () => {
    setUser(null);
    queryClient.clear();
    await logoutSso();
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
      loginWithSso,
      logout,
      refreshMe: fetchMe,
      hasRole,
      can,
    }),
    [user, isLoading, loginWithSso, logout, fetchMe, hasRole, can],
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
