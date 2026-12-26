import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, getToken } from '@/lib/api';
import { useAuth } from '@/store/AuthProvider';
import { useData } from '@/store/DataProvider';
import type {
  AccentColor,
  AnimationIntensity,
  AppearanceMode,
  ThemePreferences,
  ThemePreset,
} from '@/types';

const PREFS_KEY = 'silentpanel.prefs';

export const THEME_PRESETS: {
  id: ThemePreset;
  name: string;
  tagline: string;
  description: string;
  particles: boolean;
}[] = [
  {
    id: 'silent',
    name: 'SILENT',
    tagline: 'Minimal',
    description: 'Structured, compact and calm. Flat surfaces, hairline borders and restrained motion.',
    particles: false,
  },
  {
    id: 'prism',
    name: 'PRISM',
    tagline: 'Glass',
    description: 'Floating translucent panels over atmospheric light, with softer geometry and fluid transitions.',
    particles: true,
  },
  {
    id: 'nexus',
    name: 'NEXUS',
    tagline: 'Gaming',
    description: 'Angular, high-contrast surfaces with expressive server cards and luminous status accents.',
    particles: false,
  },
  {
    id: 'ember',
    name: 'EMBER',
    tagline: 'Warm',
    description: 'Warm amber surfaces with soft corners and a cosy, grounded feel.',
    particles: false,
  },
  {
    id: 'frost',
    name: 'FROST',
    tagline: 'Cool',
    description: 'Cool, airy surfaces with crisp edges and bright, open spacing.',
    particles: false,
  },
];

export function defaultPreferences(overrides: Partial<ThemePreferences> = {}): ThemePreferences {
  return {
    theme: 'silent',
    accent: 'teal',
    mode: 'dark',
    animation: 'balanced',
    particles: false,
    reducedMotion: false,
    lowPerformance: false,
    ...overrides,
  };
}

function loadLocalPreferences(): ThemePreferences | null {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return null;
    return defaultPreferences(JSON.parse(raw) as Partial<ThemePreferences>);
  } catch {
    return null;
  }
}

interface ThemeContextValue {
  prefs: ThemePreferences;
  effectiveReducedMotion: boolean;
  panelDefaults: ThemePreferences;
  setTheme: (theme: ThemePreset) => void;
  setAccent: (accent: AccentColor) => void;
  setMode: (mode: AppearanceMode) => void;
  setAnimation: (animation: AnimationIntensity) => void;
  setParticles: (particles: boolean) => void;
  setReducedMotion: (reducedMotion: boolean) => void;
  setLowPerformance: (lowPerformance: boolean) => void;
  updatePreferences: (patch: Partial<ThemePreferences>) => void;
  resetPreferences: () => void;
  applyPanelDefaults: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { data } = useData();
  const { user } = useAuth();
  const settings = data.settings;

  const panelDefaults = useMemo<ThemePreferences>(
    () =>
      defaultPreferences({
        theme: settings.defaultTheme,
        accent: settings.defaultAccent,
        mode: settings.defaultMode,
        particles: THEME_PRESETS.find((preset) => preset.id === settings.defaultTheme)?.particles ?? false,
      }),
    [settings.defaultTheme, settings.defaultAccent, settings.defaultMode],
  );

  const [prefs, setPrefs] = useState<ThemePreferences>(() => loadLocalPreferences() ?? panelDefaults);
  const loadedForUser = useRef<string | null>(null);
  const saveTimer = useRef<number | null>(null);
  const skipNextSave = useRef(false);

  const [systemReducedMotion, setSystemReducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const listener = (event: MediaQueryListEvent) => setSystemReducedMotion(event.matches);
    query.addEventListener('change', listener);
    return () => query.removeEventListener('change', listener);
  }, []);

  // Load this user's saved preferences from the backend.
  useEffect(() => {
    if (!user || !getToken()) {
      loadedForUser.current = null;
      return;
    }
    if (loadedForUser.current === user.id) return;
    loadedForUser.current = user.id;
    let cancelled = false;
    api<any>('/auth/preferences')
      .then((saved) => {
        if (cancelled) return;
        skipNextSave.current = true;
        setPrefs(saved ? defaultPreferences(saved) : panelDefaults);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, panelDefaults]);

  // Save preferences: server-side for signed-in users, localStorage for guests.
  useEffect(() => {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
    if (skipNextSave.current) {
      skipNextSave.current = false;
      return;
    }
    if (!user || !getToken()) return;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      api('/auth/preferences', { method: 'PATCH', body: prefs }).catch(() => {});
    }, 350);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [prefs, user]);

  const effectiveReducedMotion = prefs.reducedMotion || systemReducedMotion;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = prefs.theme;
    root.dataset.mode = prefs.mode;
    root.dataset.accent = prefs.accent;
    root.dataset.motion = prefs.animation;
    root.dataset.reducedMotion = String(effectiveReducedMotion);
    root.dataset.lowPerf = String(prefs.lowPerformance);
    root.classList.toggle('dark', prefs.mode === 'dark');
    const themeColor = prefs.mode === 'dark' ? '#080b0e' : '#f2f6f5';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', themeColor);
  }, [prefs, effectiveReducedMotion]);

  const updatePreferences = useCallback((patch: Partial<ThemePreferences>) => {
    setPrefs((current) => ({ ...current, ...patch }));
  }, []);

  const setTheme = useCallback((theme: ThemePreset) => {
    const preset = THEME_PRESETS.find((item) => item.id === theme);
    setPrefs((current) => ({
      ...current,
      theme,
      particles: preset ? preset.particles : current.particles,
    }));
  }, []);

  const resetPreferences = useCallback(() => setPrefs(panelDefaults), [panelDefaults]);
  const applyPanelDefaults = useCallback(() => setPrefs(panelDefaults), [panelDefaults]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      prefs,
      effectiveReducedMotion,
      panelDefaults,
      setTheme,
      setAccent: (accent) => updatePreferences({ accent }),
      setMode: (mode) => updatePreferences({ mode }),
      setAnimation: (animation) => updatePreferences({ animation }),
      setParticles: (particles) => updatePreferences({ particles }),
      setReducedMotion: (reducedMotion) => updatePreferences({ reducedMotion }),
      setLowPerformance: (lowPerformance) => updatePreferences({ lowPerformance }),
      updatePreferences,
      resetPreferences,
      applyPanelDefaults,
    }),
    [prefs, effectiveReducedMotion, panelDefaults, setTheme, updatePreferences, resetPreferences, applyPanelDefaults],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside ThemeProvider');
  return context;
}
