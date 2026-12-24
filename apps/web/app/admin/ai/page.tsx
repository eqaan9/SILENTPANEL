'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, ErrorNote, Field, Notice, PageHeader, Spinner } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminAiPage() {
  const [s, setS] = useState<any>(null);
  const [status, setStatus] = useState<any>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => {
    api<any>('/admin/settings').then((r) => setS({ ...r, ai: { provider: 'openai', model: '', baseUrl: '', ...(r.ai ?? {}) } })).catch((e) => setErr(e.message));
    api<any>('/ai/status').then(setStatus).catch(() => {});
  };
  useEffect(() => { load(); }, []);

  async function save() {
    setBusy(true); setErr(''); setMsg('');
    try {
      await api('/admin/settings', { method: 'PATCH', body: JSON.stringify({ key: 'ai', value: s.ai }) });
      setMsg('AI settings saved.');
      load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  if (!s) return <AdminPage><Spinner /></AdminPage>;
  const providers = ['openai', 'openai-compatible', 'gemini', 'openrouter', 'ollama'];
  return (
    <AdminPage>
      <PageHeader title="AI" subtitle="Configure the AI provider used by the player and admin assistants." />
      <ErrorNote error={err} />
      {msg && <div className="mb-3"><Notice tone="success">{msg}</Notice></div>}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="Provider settings">
          <div className="space-y-3">
            <Field label="Provider">
              <select className="sp-input" value={s.ai.provider} onChange={(e) => setS({ ...s, ai: { ...s.ai, provider: e.target.value } })}>
                {providers.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </Field>
            <Field label="Model" hint="Leave empty to use the provider default."><input className="sp-input" placeholder="gpt-4o-mini / gemini-2.0-flash" value={s.ai.model ?? ''} onChange={(e) => setS({ ...s, ai: { ...s.ai, model: e.target.value } })} /></Field>
            <Field label="Base URL (optional)" hint="Required for openai-compatible servers. Leave empty for the official endpoint."><input className="sp-input" placeholder="https://api.openai.com/v1" value={s.ai.baseUrl ?? ''} onChange={(e) => setS({ ...s, ai: { ...s.ai, baseUrl: e.target.value } })} /></Field>
            <button className="sp-btn sp-btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save AI settings'}</button>
          </div>
        </Card>
        <Card title="Runtime status">
          {!status ? <Spinner /> : (
            <div className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-muted">Configured</span><span className={status.configured ? 'text-success' : 'text-danger'}>{status.configured ? 'yes' : 'no'}</span></div>
              <div className="flex justify-between"><span className="text-muted">Active provider</span><span>{status.provider}</span></div>
              <div className="flex justify-between"><span className="text-muted">Active model</span><span>{status.model}</span></div>
              <div className="flex justify-between"><span className="text-muted">Effective endpoint</span><span className="font-mono text-[11px]">{status.baseUrl}</span></div>
              <Notice>API keys are read from environment variables on the API server, never from the database: set <span className="font-mono">{status.envKeyName}</span> in <span className="font-mono">/opt/silentpanel/.env</span> and restart <span className="font-mono">silentpanel-api</span>. You can also override provider/model with AI_PROVIDER and AI_MODEL.</Notice>
            </div>
          )}
        </Card>
      </div>
    </AdminPage>
  );
}
