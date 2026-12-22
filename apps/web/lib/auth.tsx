'use client';
import { createContext, useContext, useState, useEffect } from 'react';

interface AuthState { token: string | null; setToken: (t: string | null) => void; }
const Ctx = createContext<AuthState>({ token: null, setToken: () => {} });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    const t = localStorage.getItem('sp_token');
    if (t) setToken(t);
  }, []);
  useEffect(() => {
    if (token) localStorage.setItem('sp_token', token);
    else localStorage.removeItem('sp_token');
  }, [token]);
  return <Ctx.Provider value={{ token, setToken }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);