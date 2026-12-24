'use client';
import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export interface ThemeManifest {
  colors: Record<string, string>;
  radius?: string;
  cursor?: string;
  particles?: string;
  motion?: string;
  description?: string;
}

export interface ThemePrefs {
  swordCursor: boolean;
  reducedMotion: boolean;
  particles: boolean;
}

const FALLBACK: Record<string, ThemeManifest> = {
  obsidian: { colors: { background: '#080610', surface: '#110c1e', surface2: '#19112b', border: '#2c2147', foreground: '#f2edff', muted: '#9588b8', primary: '#8b5cf6', accent: '#22d3ee', success: '#34d399', warning: '#fbbf24', danger: '#fb7185' }, radius: '0.75rem', cursor: 'default', particles: 'embers', motion: 'full' },
};

interface ThemeCtx {
  slug: string;
  manifest: ThemeManifest;
  prefs: ThemePrefs;
  setPrefs: (p: Partial<ThemePrefs>) => void;
  applyTheme: (slug: string, manifest?: ThemeManifest) => void;
  refresh: () => Promise<void>;
}

const Ctx = createContext<ThemeCtx>({
  slug: 'obsidian', manifest: FALLBACK.obsidian, prefs: { swordCursor: false, reducedMotion: false, particles: true },
  setPrefs: () => {}, applyTheme: () => {}, refresh: async () => {},
});

function loadPrefs(): ThemePrefs {
  try {
    const raw = localStorage.getItem('sp_theme_prefs');
    if (raw) return { swordCursor: false, reducedMotion: false, particles: true, ...JSON.parse(raw) };
  } catch {}
  return { swordCursor: false, reducedMotion: false, particles: true };
}

function applyToDom(slug: string, manifest: ThemeManifest, prefs: ThemePrefs) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const colors = manifest?.colors ?? FALLBACK.obsidian.colors;
  for (const [k, v] of Object.entries(colors)) root.style.setProperty(`--${k}`, v);
  root.style.setProperty('--radius', manifest?.radius ?? '0.75rem');
  const body = document.body;
  body.classList.toggle('sp-cursor-sword', Boolean(prefs.swordCursor));
  const reduced = prefs.reducedMotion || (manifest?.motion === 'reduced');
  body.classList.toggle('sp-reduced', reduced);
  body.dataset.theme = slug;
  body.dataset.particles = prefs.particles && !reduced ? (manifest?.particles ?? 'none') : 'none';
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const [slug, setSlug] = useState('obsidian');
  const [manifest, setManifest] = useState<ThemeManifest>(FALLBACK.obsidian);
  const [prefs, setPrefsState] = useState<ThemePrefs>({ swordCursor: false, reducedMotion: false, particles: true });

  const refresh = useCallback(async () => {
    let activeSlug = localStorage.getItem('sp_theme') || 'obsidian';
    let activeManifest = FALLBACK[activeSlug] ?? FALLBACK.obsidian;
    let storedPrefs: Partial<ThemePrefs> = {};
    if (token) {
      try {
        const me = await api<any>('/users/me/theme', { headers: { Authorization: `Bearer ${token}` } });
        if (me?.theme?.slug) {
          activeSlug = me.theme.slug;
          activeManifest = me.theme.manifest ?? activeManifest;
          storedPrefs = me.settings ?? {};
        }
      } catch {}
    }
    const mergedPrefs = { ...loadPrefs(), ...storedPrefs };
    localStorage.setItem('sp_theme', activeSlug);
    setSlug(activeSlug);
    setManifest(activeManifest);
    setPrefsState(mergedPrefs);
    applyToDom(activeSlug, activeManifest, mergedPrefs);
  }, [token]);

  useEffect(() => {
    const initialPrefs = loadPrefs();
    setPrefsState(initialPrefs);
    const saved = localStorage.getItem('sp_theme') || 'obsidian';
    setSlug(saved);
    setManifest(FALLBACK[saved] ?? FALLBACK.obsidian);
    applyToDom(saved, FALLBACK[saved] ?? FALLBACK.obsidian, initialPrefs);
    refresh();
  }, [refresh]);

  const setPrefs = useCallback((patch: Partial<ThemePrefs>) => {
    setPrefsState((prev) => {
      const next = { ...prev, ...patch };
      localStorage.setItem('sp_theme_prefs', JSON.stringify(next));
      applyToDom(slug, manifest, next);
      if (token) {
        api('/users/me/theme', { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ settings: next }) }).catch(() => {});
      }
      return next;
    });
  }, [slug, manifest, token]);

  const applyTheme = useCallback((nextSlug: string, nextManifest?: ThemeManifest) => {
    const m = nextManifest ?? FALLBACK[nextSlug] ?? FALLBACK.obsidian;
    localStorage.setItem('sp_theme', nextSlug);
    setSlug(nextSlug);
    setManifest(m);
    applyToDom(nextSlug, m, prefs);
  }, [prefs]);

  return (
    <Ctx.Provider value={{ slug, manifest, prefs, setPrefs, applyTheme, refresh }}>
      {children}
    </Ctx.Provider>
  );
}

export const useTheme = () => useContext(Ctx);
