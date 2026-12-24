'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, ErrorNote, Notice, PageHeader, Spinner, Toggle } from '@/components/ui';
import { api } from '@/lib/api';
import { useTheme, } from '@/components/ThemeProvider';

export default function AdminThemesPage() {
  const [themes, setThemes] = useState<any[] | null>(null);
  const [settings, setSettings] = useState<any>({});
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const { applyTheme, prefs, setPrefs, refresh: refreshTheme } = useTheme();

  const load = () => {
    api<any[]>('/themes').then(setThemes).catch((e) => { setErr(e.message); setThemes([]); });
    api<any>('/admin/settings').then(setSettings).catch(() => {});
  };
  useEffect(() => { load(); }, []);

  async function activate(t: any) {
    setErr(''); setStatus('');
    try {
      await api(`/themes/${t.id}/activate`, { method: 'POST' });
      applyTheme(t.slug, t.manifest);
      await refreshTheme();
      setStatus(`${t.name} is now your active theme.`);
    } catch (e: any) { setErr(e.message); }
  }

  async function setDefault(slug: string) {
    setErr(''); setStatus('');
    try {
      await api('/admin/settings', { method: 'PATCH', body: JSON.stringify({ key: 'defaultTheme', value: slug }) });
      setSettings({ ...settings, defaultTheme: slug });
      setStatus(`Default theme for new users set to ${slug}.`);
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <AdminPage>
      <PageHeader title="Themes" subtitle="Built-in themes are seeded in the database. Activate a theme for your account or set the default for new users." />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      <Card title="Effect defaults" className="mb-4">
        <div className="flex flex-wrap gap-5">
          <Toggle checked={prefs.swordCursor} onChange={(v) => setPrefs({ swordCursor: v })} label="Sword cursor" />
          <Toggle checked={prefs.particles} onChange={(v) => setPrefs({ particles: v })} label="Particles" />
          <Toggle checked={prefs.reducedMotion} onChange={(v) => setPrefs({ reducedMotion: v })} label="Reduced motion" />
        </div>
      </Card>
      {themes === null ? <Spinner /> : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {themes.map((t) => {
            const c = t.manifest?.colors ?? {};
            return (
              <Card key={t.id}>
                <div className="h-16 rounded-lg mb-3 sp-pixel-panel border border-border" style={{ background: `linear-gradient(135deg, ${c.background ?? '#080b12'}, ${c.surface ?? '#0f141f'} 60%, ${c.primary ?? '#7c5cff'}55)` }} />
                <div className="flex items-center justify-between">
                  <div className="font-semibold">{t.name}</div>
                  {settings.defaultTheme === t.slug && <span className="sp-badge sp-badge-primary">default</span>}
                </div>
                <div className="text-xs text-muted mt-1">{t.manifest?.description || t.author || ''}</div>
                <div className="text-[11px] text-muted mt-1 font-mono">{t.slug} · v{t.version} · cursor: {t.manifest?.cursor ?? 'default'}</div>
                <div className="flex flex-wrap gap-2 mt-3">
                  <button className="sp-btn sp-btn-primary text-xs" onClick={() => activate(t)}>Activate for me</button>
                  <button className="sp-btn sp-btn-ghost text-xs" disabled={settings.defaultTheme === t.slug} onClick={() => setDefault(t.slug)}>Set default</button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <div className="mt-4"><Notice>Themes are stored server-side and applied through CSS variables from each theme manifest. The default theme is applied when a user has not chosen one.</Notice></div>
    </AdminPage>
  );
}
