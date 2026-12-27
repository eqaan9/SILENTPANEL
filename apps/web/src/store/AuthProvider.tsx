import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError, api, getAdminToken, getToken, setAdminToken, setToken } from '@/lib/api';
import type { RegisterInput, User } from '@/types';

function adminFromToken(token: string | null): { ok: boolean; expiresAt: number } {
  if (!token) return { ok: false, expiresAt: 0 };
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    const exp = Number(payload.exp ?? 0) * 1000;
    return { ok: Boolean(payload.adminVerified) && exp > Date.now(), expiresAt: exp };
  } catch {
    return { ok: false, expiresAt: 0 };
  }
}

function mapMe(raw: any): User {
  const roleName = String(raw?.role ?? 'customer');
  const isAdmin = roleName === 'owner' || roleName === 'administrator';
  return {
    id: raw.id,
    username: raw.username,
    email: raw.email,
    role: isAdmin ? 'admin' : 'user',
    createdAt: raw.createdAt ? new Date(raw.createdAt).getTime() : Date.now(),
    lastLoginAt: null,
  };
}

interface AuthContextValue {
  user: User | null;
  session: { userId: string; adminVerified: boolean } | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  adminVerified: boolean;
  booting: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (input: RegisterInput & { inviteToken?: string }) => Promise<User>;
  logout: () => void;
  verifyAdmin: (email: string, password: string) => Promise<User>;
  exitAdminWorkspace: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [adminExpiresAt, setAdminExpiresAt] = useState<number>(() => {
    const check = adminFromToken(getAdminToken());
    return check.ok ? check.expiresAt : 0;
  });
  const timerRef = useRef<number | null>(null);

  const applyAdminExpiry = useCallback((expiresAt: number) => {
    setAdminExpiresAt(expiresAt);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (expiresAt > Date.now()) {
      timerRef.current = window.setTimeout(() => {
        setAdminToken(null);
        setAdminExpiresAt(0);
      }, Math.min(expiresAt - Date.now(), 2_000_000_000));
    }
  }, []);

  const refreshUser = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      return;
    }
    try {
      const me = await api<any>('/auth/me');
      setUser(mapMe(me));
    } catch (cause) {
      // Only a rejected session signs the user out. Network or server errors keep the session.
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) {
        setToken(null);
        setAdminToken(null);
        setUser(null);
        setAdminExpiresAt(0);
      }
    }
  }, []);

  useEffect(() => {
    refreshUser().finally(() => setBooting(false));
    const onUpdated = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail) setUser(mapMe(detail));
    };
    window.addEventListener('sp:user-updated', onUpdated as EventListener);
    return () => window.removeEventListener('sp:user-updated', onUpdated as EventListener);
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api<any>('/auth/login', { method: 'POST', body: { email, password } });
    setToken(res.accessToken);
    setAdminToken(null);
    setAdminExpiresAt(0);
    const next = mapMe(res.user);
    setUser(next);
    return next;
  }, []);

  const register = useCallback(async (input: RegisterInput & { inviteToken?: string }) => {
    const res = await api<any>('/auth/register', { method: 'POST', body: input });
    setToken(res.accessToken);
    setAdminToken(null);
    setAdminExpiresAt(0);
    const next = mapMe(res.user);
    setUser(next);
    return next;
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setAdminToken(null);
    setAdminExpiresAt(0);
    setUser(null);
  }, []);

  const verifyAdmin = useCallback(async (email: string, password: string) => {
    if (!user) throw new Error('Sign in before verifying administrator access.');
    const res = await api<any>('/auth/verify-admin', { method: 'POST', body: { email, password } });
    setAdminToken(res.adminToken);
    const exp = res.expiresAt ? new Date(res.expiresAt).getTime() : adminFromToken(res.adminToken).expiresAt;
    applyAdminExpiry(exp || Date.now() + 15 * 60 * 1000);
    return user;
  }, [user, applyAdminExpiry]);

  const exitAdminWorkspace = useCallback(() => {
    setAdminToken(null);
    applyAdminExpiry(0);
  }, [applyAdminExpiry]);

  const adminVerified = Boolean(user?.role === 'admin' && adminExpiresAt > Date.now());

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session: user ? { userId: user.id, adminVerified } : null,
      isAuthenticated: Boolean(user),
      isAdmin: user?.role === 'admin',
      adminVerified,
      booting,
      login,
      register,
      logout,
      verifyAdmin,
      exitAdminWorkspace,
      refreshUser,
    }),
    [user, adminVerified, booting, login, register, logout, verifyAdmin, exitAdminWorkspace, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
