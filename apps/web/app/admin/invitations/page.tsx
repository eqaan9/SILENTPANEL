'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Badge, Card, Empty, ErrorNote, Field, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api, fmtDate } from '@/lib/api';

export default function AdminInvitationsPage() {
  const [invites, setInvites] = useState<any[] | null>(null);
  const [roles, setRoles] = useState<any[]>([]);
  const [form, setForm] = useState({ email: '', roleId: '', expiresInHours: 72 });
  const [created, setCreated] = useState<any>(null);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => {
    api<any[]>('/admin/invitations').then(setInvites).catch((e) => { setErr(e.message); setInvites([]); });
    api<any[]>('/admin/roles').then((r) => { setRoles(r); setForm((f) => ({ ...f, roleId: f.roleId || r.find((x) => x.name === 'customer')?.id || r[0]?.id || '' })); }).catch(() => {});
  };
  useEffect(() => { load(); }, []);

  async function create() {
    setBusy(true); setErr(''); setStatus(''); setCreated(null);
    try {
      const res = await api<any>('/admin/invitations', { method: 'POST', body: JSON.stringify(form) });
      setCreated(res); setForm({ ...form, email: '' }); setStatus('Invitation created.');
      load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  }

  const link = created ? `${typeof window !== 'undefined' ? window.location.origin : ''}/register?invite=${created.token}` : '';

  return (
    <AdminPage>
      <PageHeader title="Invitations" subtitle="Invite users to register with a fixed email and role. Invitation links bypass closed registration." />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      {created && (
        <Card title="Invitation created" className="mb-4" subtitle={`For ${created.email} as ${created.role} · expires ${fmtDate(created.expiresAt)}`}>
          <div className="space-y-2">
            <div className="text-xs text-muted">Share this link. It is shown only once:</div>
            <pre className="sp-pre sp-card-2 p-3 overflow-x-auto">{link}</pre>
            <button className="sp-btn sp-btn-ghost text-xs" onClick={() => navigator.clipboard?.writeText(link)}>Copy link</button>
          </div>
        </Card>
      )}
      <Card title="Create invitation" className="mb-4">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2 items-end">
          <Field label="Email"><input className="sp-input" type="email" placeholder="user@example.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Role">
            <select className="sp-input" value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
          <Field label="Expires (hours)"><input className="sp-input" type="number" min={1} max={720} value={form.expiresInHours} onChange={(e) => setForm({ ...form, expiresInHours: +e.target.value })} /></Field>
          <button className="sp-btn sp-btn-primary" disabled={busy || !form.email.trim()} onClick={create}>{busy ? 'Creating…' : 'Create invitation'}</button>
        </div>
      </Card>
      <Card title="Invitations">
        {invites === null ? <Spinner /> : invites.length === 0 ? <Empty title="No invitations yet" icon="✉" /> : (
          <Table headers={['Email', 'Role', 'Status', 'Expires', 'Created', '']}>
            {invites.map((i) => {
              const role = roles.find((r) => r.id === i.roleId);
              const expired = new Date(i.expiresAt) < new Date();
              return (
                <tr key={i.id}>
                  <td className="font-medium">{i.email}</td>
                  <td>{role?.name ?? i.roleId}</td>
                  <td>{i.acceptedAt ? <Badge tone="success">accepted</Badge> : expired ? <Badge tone="danger">expired</Badge> : <Badge tone="warning">pending</Badge>}</td>
                  <td className="text-[11px] text-muted">{fmtDate(i.expiresAt)}</td>
                  <td className="text-[11px] text-muted">{fmtDate(i.createdAt)}</td>
                  <td className="text-right"><button className="text-xs text-danger" onClick={async () => { if (confirm(`Revoke invitation for ${i.email}?`)) { try { await api(`/admin/invitations/${i.id}`, { method: 'DELETE' }); load(); } catch (e: any) { setErr(e.message); } } }}>Revoke</button></td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
    </AdminPage>
  );
}
