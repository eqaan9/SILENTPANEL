'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, ErrorNote, Field, Notice, PageHeader, Spinner, Toggle } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminEmailPage() {
  const [s, setS] = useState<any>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<any>('/admin/settings').then((r) => setS({ ...r, email: { host: '', port: 587, user: '', secure: false, from: '', ...(r.email ?? {}) } })).catch((e) => setErr(e.message)); }, []);

  async function save() {
    setBusy(true); setErr(''); setMsg('');
    try { await api('/admin/settings', { method: 'PATCH', body: JSON.stringify({ key: 'email', value: s.email }) }); setMsg('Email settings saved.'); }
    catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }
  if (!s) return <AdminPage><Spinner /></AdminPage>;

  return (
    <AdminPage>
      <PageHeader title="Email" subtitle="SMTP settings for account emails." />
      <ErrorNote error={err} />
      {msg && <div className="mb-3"><Notice tone="success">{msg}</Notice></div>}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="SMTP configuration">
          <div className="space-y-3">
            <Field label="SMTP host"><input className="sp-input" placeholder="smtp.example.com" value={s.email.host ?? ''} onChange={(e) => setS({ ...s, email: { ...s.email, host: e.target.value } })} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Port"><input className="sp-input" type="number" value={s.email.port ?? 587} onChange={(e) => setS({ ...s, email: { ...s.email, port: +e.target.value } })} /></Field>
              <div className="flex items-end pb-2"><Toggle checked={Boolean(s.email.secure)} onChange={(v) => setS({ ...s, email: { ...s.email, secure: v } })} label="TLS (secure)" /></div>
            </div>
            <Field label="Username"><input className="sp-input" value={s.email.user ?? ''} onChange={(e) => setS({ ...s, email: { ...s.email, user: e.target.value } })} /></Field>
            <Field label="From address"><input className="sp-input" type="email" placeholder="panel@example.com" value={s.email.from ?? ''} onChange={(e) => setS({ ...s, email: { ...s.email, from: e.target.value } })} /></Field>
            <Notice>Do not store the SMTP password in the database. Set <span className="font-mono">SMTP_PASSWORD</span> in the API environment file.</Notice>
            <button className="sp-btn sp-btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save email settings'}</button>
          </div>
        </Card>
        <Card title="Delivery status">
          <Notice tone="warning">Outbound email sending is not implemented yet. Password reset tokens are created, but they are not emailed. In non-production environments or when <span className="font-mono">EXPOSE_RESET_TOKEN=true</span>, the reset link is shown on the forgot-password page. Configure SMTP delivery in a future update.</Notice>
        </Card>
      </div>
    </AdminPage>
  );
}
