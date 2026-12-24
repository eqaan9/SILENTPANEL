'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, ErrorNote, Field, Notice, PageHeader, Spinner, Toggle } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminSettingsPage() {
  const [s, setS] = useState<any>(null);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<any>('/admin/settings').then(setS).catch((e) => setErr(e.message));
    api<any[]>('/themes').then((t) => setS((prev: any) => prev ? { ...prev, _themes: t } : prev)).catch(() => {});
  }, []);
  useEffect(() => {
    api<any[]>('/themes').then((t) => setS((prev: any) => prev ? { ...prev, _themes: t } : prev)).catch(() => {});
  }, [s?.panelName === undefined]);

  async function save() {
    setBusy(true); setErr(''); setStatus('');
    try {
      await api('/admin/settings', { method: 'PUT', body: JSON.stringify({
        panelName: s.panelName,
        registrationEnabled: Boolean(s.registrationEnabled),
        registrationRequireInvite: Boolean(s.registrationRequireInvite),
        maintenanceMode: Boolean(s.maintenanceMode),
        defaultTheme: s.defaultTheme,
        serverDefaults: {
          memoryMb: Number(s.serverDefaults?.memoryMb ?? 2048),
          cpuLimit: Number(s.serverDefaults?.cpuLimit ?? 2),
          diskMb: Number(s.serverDefaults?.diskMb ?? 20480),
        },
      }) });
      setStatus('Settings saved.');
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  if (!s) return <AdminPage><Spinner />{err && <ErrorNote error={err} />}</AdminPage>;
  const themes = s._themes ?? [];

  return (
    <AdminPage>
      <PageHeader title="General Settings" subtitle="Platform branding, registration control and default server limits." />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="Panel">
          <div className="space-y-3">
            <Field label="Panel name"><input className="sp-input" value={s.panelName ?? ''} onChange={(e) => setS({ ...s, panelName: e.target.value })} /></Field>
            <Field label="Default theme" hint="Applied when a user has not chosen a theme.">
              <select className="sp-input" value={s.defaultTheme ?? 'obsidian'} onChange={(e) => setS({ ...s, defaultTheme: e.target.value })}>
                {themes.map((t: any) => <option key={t.slug} value={t.slug}>{t.name}</option>)}
                {themes.length === 0 && <option value="obsidian">Obsidian</option>}
              </select>
            </Field>
            <Toggle checked={Boolean(s.maintenanceMode)} onChange={(v) => setS({ ...s, maintenanceMode: v })} label="Maintenance mode banner" />
            <Notice>Maintenance mode shows a banner in the panel. It does not block player logins or stop servers.</Notice>
          </div>
        </Card>
        <Card title="Registration">
          <div className="space-y-3">
            <Toggle checked={s.registrationEnabled !== false} onChange={(v) => setS({ ...s, registrationEnabled: v })} label="Allow public registration" />
            <Toggle checked={Boolean(s.registrationRequireInvite)} onChange={(v) => setS({ ...s, registrationRequireInvite: v })} label="Require an invitation to register" />
            <Notice>When registration is closed, only invitation links still work. Invitations are created in Users &amp; Access → Invitations.</Notice>
          </div>
        </Card>
        <Card title="Default server resources" subtitle="Shown as defaults in the creation wizard.">
          <div className="grid grid-cols-3 gap-2">
            <Field label="Memory (MB)"><input className="sp-input" type="number" value={s.serverDefaults?.memoryMb ?? 2048} onChange={(e) => setS({ ...s, serverDefaults: { ...s.serverDefaults, memoryMb: +e.target.value } })} /></Field>
            <Field label="CPU cores"><input className="sp-input" type="number" step="0.5" value={s.serverDefaults?.cpuLimit ?? 2} onChange={(e) => setS({ ...s, serverDefaults: { ...s.serverDefaults, cpuLimit: +e.target.value } })} /></Field>
            <Field label="Disk (MB)"><input className="sp-input" type="number" value={s.serverDefaults?.diskMb ?? 20480} onChange={(e) => setS({ ...s, serverDefaults: { ...s.serverDefaults, diskMb: +e.target.value } })} /></Field>
          </div>
        </Card>
        <Card title="Save">
          <div className="space-y-3">
            <Notice>Settings are stored in the database (SystemSetting table). Saved values apply immediately to new requests.</Notice>
            <button className="sp-btn sp-btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save settings'}</button>
          </div>
        </Card>
      </div>
    </AdminPage>
  );
}
