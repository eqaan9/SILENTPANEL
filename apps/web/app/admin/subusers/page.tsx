'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, Field, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api } from '@/lib/api';

const PERMS = ['control', 'console', 'files', 'backups', 'network', 'settings'];

export default function AdminSubusersPage() {
  const [servers, setServers] = useState<any[] | null>(null);
  const [serverId, setServerId] = useState('');
  const [subs, setSubs] = useState<any[] | null>(null);
  const [email, setEmail] = useState('');
  const [perms, setPerms] = useState<string[]>(['control', 'console', 'files', 'backups']);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => { api<any[]>('/servers').then(setServers).catch((e) => { setErr(e.message); setServers([]); }); }, []);
  const loadSubs = () => {
    if (!serverId) { setSubs(null); return; }
    setErr('');
    api<any[]>(`/servers/${serverId}/subusers`).then(setSubs).catch((e) => { setErr(e.message); setSubs([]); });
  };
  useEffect(() => { loadSubs(); }, [serverId]);

  async function add() {
    if (!email.trim() || !serverId) return;
    setErr(''); setStatus('');
    try {
      await api(`/servers/${serverId}/subusers`, { method: 'POST', body: JSON.stringify({ email: email.trim(), permissions: perms }) });
      setEmail(''); setStatus('Subuser added.');
      loadSubs();
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <AdminPage>
      <PageHeader title="Subusers" subtitle="Share a server with another user with limited permissions. Subusers can access the console and files according to their permission list." />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      <Card className="mb-4">
        <Field label="Server">
          <select className="sp-input max-w-md" value={serverId} onChange={(e) => setServerId(e.target.value)}>
            <option value="">Select server</option>
            {(servers ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} — {s.owner?.username ?? 'owner'}</option>)}
          </select>
        </Field>
      </Card>
      {servers === null ? <Spinner /> : servers.length === 0 ? <Card><Empty title="No servers" icon="▣" /></Card> : serverId && (
        <>
          <Card title="Add subuser" className="mb-4">
            <div className="grid sm:grid-cols-[1fr_auto] gap-2 items-end">
              <Field label="User email"><input className="sp-input" type="email" placeholder="player@example.com" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
              <button className="sp-btn sp-btn-primary" onClick={add}>Add subuser</button>
            </div>
            <div className="flex flex-wrap gap-3 mt-3">
              {PERMS.map((p) => (
                <label key={p} className="flex items-center gap-1.5 text-xs cursor-pointer">
                  <input type="checkbox" checked={perms.includes(p)} onChange={(e) => setPerms(e.target.checked ? [...perms, p] : perms.filter((x) => x !== p))} />
                  <span>{p}</span>
                </label>
              ))}
            </div>
          </Card>
          <Card title="Current subusers">
            {subs === null ? <Spinner /> : subs.length === 0 ? <Empty title="No subusers" hint="Add a user by email above." icon="◎" /> : (
              <Table headers={['User', 'Email', 'Permissions', 'Added', '']}>
                {subs.map((s) => (
                  <tr key={s.id}>
                    <td className="font-medium">{s.user?.username ?? s.userId}</td>
                    <td className="text-muted">{s.user?.email ?? '—'}</td>
                    <td>{s.permissions.map((p: string) => <span key={p} className="sp-badge mr-1">{p}</span>)}</td>
                    <td className="text-[11px] text-muted">{new Date(s.createdAt).toLocaleDateString()}</td>
                    <td className="text-right"><button className="text-xs text-danger" onClick={async () => { try { await api(`/servers/${serverId}/subusers/${s.userId}`, { method: 'DELETE' }); loadSubs(); } catch (e: any) { setErr(e.message); } }}>Remove</button></td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </>
      )}
    </AdminPage>
  );
}
