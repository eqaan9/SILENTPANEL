'use client';
import { useEffect, useState } from 'react';
import AppShell, { useRequireAuth } from '@/components/AppShell';
import { Card, ErrorNote, Notice, PageHeader, Spinner, Toggle } from '@/components/ui';
import { api } from '@/lib/api';
import { useTheme } from '@/components/ThemeProvider';

export default function ThemesPage() {
  const { token, loading } = useRequireAuth();
  const { applyTheme, refresh: refreshTheme, prefs, setPrefs } = useTheme();
  const [themes, setThemes] = useState<any[] | null>(null);
  const [activeSlug, setActiveSlug] = useState('');
  const [err, setErr] = useState('');

  const load = async () => {
    if (!token) return;
    try {
      const ts = await api<any[]>('/themes');
      setThemes(ts);
      const me = await api<any>('/users/me/theme').catch(() => null);
      const slug = me?.theme?.slug || '';
      setActiveSlug(slug);
      if (me?.theme) applyTheme(me.theme.slug, me.theme.manifest);
    } catch (e: any) { setErr(e.message); setThemes([]); }
  };
  useEffect(() => { load(); }, [token]);

  async function activate(t: any) {
    if (!token) return;
    setErr('');
    try {
      await api(`/themes/${t.id}/activate`, { method: 'POST' });
      setActiveSlug(t.slug);
      applyTheme(t.slug, t.manifest);
      await refreshTheme();
    } catch (e: any) { setErr(e.message); }
  }

  if (loading) return null;
  return (
    <AppShell variant="player">
      <PageHeader title="Themes" subtitle="Pick a theme for your player panel. The active theme is saved to your account." />
      <ErrorNote error={err} />
      <Card title="Effects & accessibility" className="mb-4">
        <div className="flex flex-wrap gap-5">
          <Toggle checked={prefs.swordCursor} onChange={(v) => setPrefs({ swordCursor: v })} label="Minecraft sword cursor" />
          <Toggle checked={prefs.particles} onChange={(v) => setPrefs({ particles: v })} label="Ambient particles" />
          <Toggle checked={prefs.reducedMotion} onChange={(v) => setPrefs({ reducedMotion: v })} label="Reduce motion" />
        </div>
        <div className="mt-3"><Notice>Effects turn off automatically on small screens and when your system asks for reduced motion. Theme settings are stored in your account.</Notice></div>
      </Card>
      {themes === null ? <Spinner /> : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {themes.map((t) => {
            const c = t.manifest?.colors ?? {};
            const active = t.slug === activeSlug;
            return (
              <div key={t.id} className={`sp-card overflow-hidden ${active ? 'ring-2 ring-primary' : ''}`}>
                <div className="h-28 p-4 sp-pixel-panel flex items-end" style={{ background: `linear-gradient(135deg, ${c.background ?? '#080b12'}, ${c.surface ?? '#0f141f'} 55%, ${c.primary ?? '#7c5cff'}44)` }}>
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg border" style={{ background: c.primary, borderColor: c.border }} />
                    <span className="w-7 h-7 rounded-lg border" style={{ background: c.accent, borderColor: c.border }} />
                    <span className="w-7 h-7 rounded-lg border" style={{ background: c.surface2, borderColor: c.border }} />
                    <span className="text-xs font-bold px-2 py-1 rounded" style={{ background: c.surface, color: c.foreground }}>Aa</span>
                  </div>
                </div>
                <div className="p-4">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold">{t.name}</div>
                    {t.featured && <span className="sp-badge sp-badge-primary">featured</span>}
                  </div>
                  <div className="text-xs text-muted mt-1">{t.manifest?.description || t.author || 'Theme'}</div>
                  <div className="flex items-center justify-between mt-3">
                    <span className="text-[11px] text-muted">v{t.version} · {t.manifest?.particles ?? 'none'} particles</span>
                    <button onClick={() => activate(t)} disabled={active} className={`sp-btn text-xs ${active ? 'sp-btn-success' : 'sp-btn-primary'}`}>{active ? 'Active' : 'Activate'}</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
