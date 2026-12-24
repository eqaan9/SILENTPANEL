'use client';
import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from './api';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  role: string;
  permissions: string[];
  twoFactorEnabled?: boolean;
}

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  loading: boolean;
  setToken: (t: string | null) => void;
  loginWithToken: (t: string) => void;
  logout: () => void;
  refresh: () => Promise<void>;
  can: (perm: string) => boolean;
  isAdmin: boolean;
}

const Ctx = createContext<AuthState>({
  token: null, user: null, loading: true, setToken: () => {}, loginWithToken: () => {},
  logout: () => {}, refresh: async () => {}, can: () => false, isAdmin: false,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setTokenState] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const loadUser = useCallback(async () => {
    const t = typeof window !== 'undefined' ? localStorage.getItem('sp_token') : null;
    if (!t) { setUser(null); setLoading(false); return; }
    try {
      const me = await api<AuthUser>('/auth/me', { headers: { Authorization: `Bearer ${t}` } });
      setUser(me);
    } catch {
      localStorage.removeItem('sp_token');
      setTokenState(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = localStorage.getItem('sp_token');
    if (t) setTokenState(t);
    loadUser();
  }, [loadUser]);

  const setToken = useCallback((t: string | null) => {
    setTokenState(t);
    if (t) localStorage.setItem('sp_token', t);
    else localStorage.removeItem('sp_token');
    if (!t) setUser(null);
  }, []);

  const loginWithToken = useCallback((t: string) => {
    setToken(t);
    loadUser();
  }, [setToken, loadUser]);

  const logout = useCallback(() => {
    setToken(null);
  }, [setToken]);

  const can = useCallback((perm: string) => {
    if (!user) return false;
    if (user.role === 'owner' || user.role === 'administrator') return true;
    return user.permissions.includes('*') || user.permissions.includes(perm);
  }, [user]);

  return (
    <Ctx.Provider value={{
      token, user, loading, setToken, loginWithToken, logout, refresh: loadUser, can,
      isAdmin: user?.role === 'owner' || user?.role === 'administrator',
    }}>
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
