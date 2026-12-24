'use client';
import { useEffect, useState } from 'react';
import AppShell, { useRequireAuth } from '@/components/AppShell';
import { Card, ErrorNote, Field, Notice, PageHeader, Table } from '@/components/ui';
import { api, fmtDate } from '@/lib/api';

export default function AccountPage() {
  const { token, user, loading, refresh } = useRequireAuth();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [sessions, setSessions] = useState<any[]>([]);
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [disablePassword, setDisablePassword] = useState('');

  const loadSessions = () => token && api<any[]>('/auth/sessions').then(setSessions).catch(() => {});
  useEffect(() => { loadSessions(); }, [token]);

  if (loading || !user) return null;

  async function changePassword(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg('');
    try {
      await api('/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: cur, newPassword: next }) });
      setCur(''); setNext(''); setMsg('Password updated.');
    } catch (e: any) { setErr(e.message); }
  }
  async function start2fa() {
    setErr('');
    try { setSetup(await api('/auth/2fa/setup', { method: 'POST' })); } catch (e: any) { setErr(e.message); }
  }
  async function enable2fa() {
    setErr('');
    try { const res = await api('/auth/2fa/enable', { method: 'POST', body: JSON.stringify({ code }) }); setBackupCodes(res.backupCodes); setSetup(null); setCode(''); await refresh(); }
    catch (e: any) { setErr(e.message); }
  }
  async function disable2fa() {
    setErr('');
    try { await api('/auth/2fa/disable', { method: 'POST', body: JSON.stringify({ password: disablePassword }) }); setDisablePassword(''); await refresh(); setMsg('Two-factor authentication disabled.'); }
    catch (e: any) { setErr(e.message); }
  }

  return (
    <AppShell variant="player">
      <PageHeader title="Account" subtitle="Manage your password, two-factor authentication and active sessions." />
      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="Profile">
          <dl className="text-sm space-y-2">
            <div className="flex justify-between"><dt className="text-muted">Username</dt><dd>{user.username}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Email</dt><dd>{user.email}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Role</dt><dd className="capitalize">{user.role}</dd></div>
          </dl>
        </Card>
        <Card title="Change password">
          <form onSubmit={changePassword} className="space-y-3">
            <ErrorNote error={err} />
            {msg && <Notice tone="success">{msg}</Notice>}
            <Field label="Current password"><input className="sp-input" type="password" required value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
            <Field label="New password"><input className="sp-input" type="password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} /></Field>
            <button className="sp-btn sp-btn-primary">Update password</button>
          </form>
        </Card>
        <Card title="Two-factor authentication" subtitle={user.twoFactorEnabled ? 'Enabled with an authenticator app.' : 'Add a TOTP code from any authenticator app.'}>
          {backupCodes.length > 0 && (
            <Notice tone="warning">Save these backup codes now. They are shown once: <span className="font-mono block mt-2">{backupCodes.join(' ')}</span></Notice>
          )}
          {user.twoFactorEnabled ? (
            <form onSubmit={(e) => { e.preventDefault(); disable2fa(); }} className="space-y-3 mt-3">
              <Field label="Confirm password to disable"><input className="sp-input" type="password" required value={disablePassword} onChange={(e) => setDisablePassword(e.target.value)} /></Field>
              <button className="sp-btn sp-btn-danger">Disable 2FA</button>
            </form>
          ) : setup ? (
            <div className="space-y-3 mt-3">
              <div className="text-xs text-muted">Add this secret to your authenticator app, then enter the 6-digit code.</div>
              <div className="sp-card-2 p-3 font-mono text-xs break-all">{setup.secret}</div>
              <div className="text-[11px] text-muted break-all">URI: {setup.otpauthUrl}</div>
              <Field label="Authenticator code"><input className="sp-input tracking-[0.3em]" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
              <button type="button" onClick={enable2fa} className="sp-btn sp-btn-primary">Enable 2FA</button>
            </div>
          ) : (
            <button type="button" onClick={start2fa} className="sp-btn sp-btn-primary mt-3">Set up 2FA</button>
          )}
        </Card>
        <Card title="Active sessions" subtitle="Revoking a session record removes it from this list.">
          <Table headers={['Created', 'Last activity', 'Expires', '']}>
            {sessions.map((s) => (
              <tr key={s.id}>
                <td>{fmtDate(s.createdAt)}</td>
                <td>{fmtDate(s.lastActivity)}</td>
                <td>{fmtDate(s.expiresAt)}</td>
                <td className="text-right"><button onClick={async () => { await api(`/auth/sessions/${s.id}`, { method: 'DELETE' }); loadSessions(); }} className="text-xs text-danger">Revoke</button></td>
              </tr>
            ))}
            {sessions.length === 0 && <tr><td colSpan={4} className="text-muted text-center py-4">No session records.</td></tr>}
          </Table>
        </Card>
      </div>
    </AppShell>
  );
}
