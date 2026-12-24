'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Badge, Card, Empty, ErrorNote, Field, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api, fmtDate } from '@/lib/api';

export default function AdminUsersPage() {
  const [users, setUsers] = useState<any[] | null>(null);
  const [roles, setRoles] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({ email: '', username: '', password: '', roleId: '' });
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState('');

  const load = () => {
    api<any[]>('/admin/users').then(setUsers).catch((e) => { setErr(e.message); setUsers([]); });
    api<any[]>('/admin/roles').then(setRoles).catch(() => {});
  };
  useEffect(() => { load(); }, []);

  async function act(label: string, fn: () => Promise<any>) {
    setBusy(label); setErr(''); setStatus('');
    try { await fn(); } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); load(); }
  }

  async function createUser() {
    setBusy('create'); setErr(''); setStatus('');
    try {
      await api('/admin/users', { method: 'POST', body: JSON.stringify(form) });
      setForm({ email: '', username: '', password: '', roleId: '' });
      setStatus('User created.');
      load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  const list = (users ?? []).filter((u) => !search || u.email.toLowerCase().includes(search.toLowerCase()) || u.username.toLowerCase().includes(search.toLowerCase()));

  return (
    <AdminPage>
      <PageHeader title="Users" subtitle="Create accounts, change roles, suspend access and reset passwords." />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      <Card title="Create user" className="mb-4">
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2 items-end">
          <Field label="Username"><input className="sp-input" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></Field>
          <Field label="Email"><input className="sp-input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Password"><input className="sp-input" type="password" placeholder="8+ characters" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          <Field label="Role">
            <select className="sp-input" value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>
              <option value="">customer</option>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
          <button disabled={busy === 'create'} className="sp-btn sp-btn-primary" onClick={createUser}>{busy === 'create' ? 'Creating…' : 'Create user'}</button>
        </div>
      </Card>
      <Card>
        <div className="flex flex-wrap gap-2 mb-4">
          <input className="sp-input max-w-xs" placeholder="Search users…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button className="sp-btn sp-btn-ghost" onClick={load}>Refresh</button>
        </div>
        {users === null ? <Spinner /> : list.length === 0 ? <Empty title="No users found" icon="◉" /> : (
          <Table headers={['User', 'Role', 'Status', '2FA', 'Servers', 'Joined', 'Actions']}>
            {list.map((u) => (
              <tr key={u.id}>
                <td><div className="font-medium">{u.username}</div><div className="text-[11px] text-muted">{u.email}</div></td>
                <td>
                  <select className="sp-input text-xs py-1" value={u.roleId} disabled={!!busy} onChange={(e) => act('role', () => api(`/admin/users/${u.id}/role`, { method: 'PATCH', body: JSON.stringify({ roleId: e.target.value }) }))}>
                    {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                    {!roles.some((r) => r.id === u.roleId) && <option value={u.roleId}>{u.role?.name}</option>}
                  </select>
                </td>
                <td>{u.suspended ? <Badge tone="danger">suspended</Badge> : <Badge tone="success">active</Badge>}</td>
                <td>{u.twoFactorEnabled ? <Badge tone="primary">on</Badge> : <span className="text-muted text-xs">off</span>}</td>
                <td>{u._count?.servers ?? 0}</td>
                <td className="text-[11px] text-muted">{fmtDate(u.createdAt)}</td>
                <td>
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {u.suspended
                      ? <button className="text-success" disabled={!!busy} onClick={() => act('unsuspend', () => api(`/admin/users/${u.id}/unsuspend`, { method: 'POST' }))}>Unsuspend</button>
                      : <button className="text-warning" disabled={!!busy} onClick={() => act('suspend', () => api(`/admin/users/${u.id}/suspend`, { method: 'POST' }))}>Suspend</button>}
                    <button className="sp-link" disabled={!!busy} onClick={() => { const pw = prompt(`New password for ${u.username} (8+ characters)`); if (pw) act('reset', () => api(`/admin/users/${u.id}/reset-password`, { method: 'POST', body: JSON.stringify({ password: pw }) })); }}>Reset password</button>
                    <button className="text-danger" disabled={!!busy} onClick={() => { if (confirm(`Delete user "${u.username}"? Their servers remain and stay inaccessible until reassigned.`)) act('delete', () => api(`/admin/users/${u.id}`, { method: 'DELETE' })); }}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </AdminPage>
  );
}
