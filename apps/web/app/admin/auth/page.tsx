'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { Card, ErrorNote, Notice, PageHeader, Spinner, Toggle } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminAuthPage() {
  const [s, setS] = useState<any>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => { api<any>('/admin/settings').then(setS).catch((e) => setErr(e.message)); }, []);

  async function update(key: string, value: any) {
    setErr(''); setMsg('');
    try { await api('/admin/settings', { method: 'PATCH', body: JSON.stringify({ key, value }) }); setS({ ...s, [key]: value }); setMsg('Auth setting saved.'); }
    catch (e: any) { setErr(e.message); }
  }
  if (!s) return <AdminPage><Spinner /></AdminPage>;
  return (
    <AdminPage>
      <PageHeader title="Auth" subtitle="Registration control and authentication controls." />
      <ErrorNote error={err} />
      {msg && <div className="mb-3"><Notice tone="success">{msg}</Notice></div>}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="Registration">
          <div className="space-y-4">
            <Toggle checked={s.registrationEnabled !== false} onChange={(v) => update('registrationEnabled', v)} label="Allow public registration" />
            <Toggle checked={Boolean(s.registrationRequireInvite)} onChange={(v) => update('registrationRequireInvite', v)} label="Require invitation to register" />
            <Notice>Registration changes take effect immediately for /auth/register and the register page.</Notice>
          </div>
        </Card>
        <Card title="Security features">
          <div className="space-y-3 text-sm text-muted">
            <p>Passwords are hashed with bcrypt (cost 12). JWT access tokens expire after 15 minutes.</p>
            <p>Users can enable TOTP two-factor authentication with backup codes from their Account page. Admin password reset revokes the user's recorded sessions.</p>
            <p>Password reset tokens expire after 30 minutes and are stored hashed.</p>
            <Link href="/admin/invitations" className="sp-link text-xs">Manage invitations →</Link>
          </div>
        </Card>
      </div>
    </AdminPage>
  );
}
