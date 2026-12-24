'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, Notice, PageHeader, Spinner, StateBadge, Table, Badge } from '@/components/ui';
import { api, timeAgo } from '@/lib/api';

export default function AdminServersPage() {
  const [servers, setServers] = useState<any[] | null>(null);
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState('');

  const load = () => api<any[]>('/servers').then(setServers).catch((e) => { setErr(e.message); setServers([]); });
  useEffect(() => { load(); }, []);

  async function act(label: string, fn: () => Promise<any>) {
    setBusy(label); setErr(''); setStatus('');
    try { await fn(); } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); load(); }
  }

  const list = (servers ?? []).filter((s) => {
    const q = search.toLowerCase();
    return (!stateFilter || s.state === stateFilter) && (!q || s.name.toLowerCase().includes(q) || (s.owner?.username ?? '').toLowerCase().includes(q) || (s.owner?.email ?? '').toLowerCase().includes(q));
  });

  return (
    <AdminPage>
      <PageHeader title="All Servers" subtitle="Every server on the platform with owner, node and allocation details." actions={<Link href="/admin/servers/new" className="sp-btn sp-btn-primary">+ Create server</Link>} />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      <Card>
        <div className="flex flex-wrap gap-2 mb-4">
          <input className="sp-input max-w-xs" placeholder="Search server or owner…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="sp-input max-w-[180px]" value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
            <option value="">All states</option>
            {['running', 'offline', 'starting', 'stopping', 'installing', 'error', 'crashed'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button className="sp-btn sp-btn-ghost" onClick={load}>Refresh</button>
        </div>
        {servers === null ? <Spinner /> : list.length === 0 ? <Empty title="No servers found" hint="Create a server from the wizard." icon="▣" /> : (
          <Table headers={['Server', 'Owner', 'Node', 'Software', 'State', 'Allocation', 'Resources', 'Actions']}>
            {list.map((s) => (
              <tr key={s.id}>
                <td>
                  <Link href={`/servers/${s.id}/console`} className="font-medium hover:text-accent">{s.name}</Link>
                  <div className="text-[10px] text-muted">created {timeAgo(s.createdAt)}</div>
                </td>
                <td>{s.owner?.username ?? '—'}<div className="text-[10px] text-muted">{s.owner?.email}</div></td>
                <td>{s.node?.name ?? '—'}</td>
                <td className="capitalize">{s.software} {s.version}<div className="text-[10px] text-muted">Java {s.javaVersion}</div></td>
                <td><StateBadge state={s.state} />{s.suspended && <div><Badge tone="danger">suspended</Badge></div>}</td>
                <td className="tabular-nums">{s.allocations?.find((a: any) => a.id === s.primaryAllocationId)?.port ?? s.allocations?.[0]?.port ?? '—'}</td>
                <td className="text-[11px] text-muted">{s.memoryMb} MB · {s.cpuLimit} CPU · {s.diskMb} MB</td>
                <td>
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    <Link href={`/servers/${s.id}/console`} className="sp-link">Manage</Link>
                    {s.suspended
                      ? <button className="text-success" disabled={!!busy} onClick={() => act('unsuspend', () => api(`/servers/${s.id}/unsuspend`, { method: 'POST' }))}>Unsuspend</button>
                      : <button className="text-warning" disabled={!!busy} onClick={() => act('suspend', () => api(`/servers/${s.id}/suspend`, { method: 'POST' }))}>Suspend</button>}
                    <button className="text-danger" disabled={!!busy} onClick={() => { if (confirm(`Delete server "${s.name}"? The container is removed. Data volume is kept on the node.`)) act('delete', () => api(`/servers/${s.id}`, { method: 'DELETE' })); }}>Delete</button>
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
