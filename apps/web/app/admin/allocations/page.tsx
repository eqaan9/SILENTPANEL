'use client';
import { useEffect, useMemo, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Badge, Card, Empty, ErrorNote, Field, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api, timeAgo } from '@/lib/api';

export default function AdminAllocationsPage() {
  const [nodes, setNodes] = useState<any[]>([]);
  const [servers, setServers] = useState<any[]>([]);
  const [allocs, setAllocs] = useState<any[] | null>(null);
  const [tab, setTab] = useState<'all' | 'free' | 'used'>('all');
  const [nodeFilter, setNodeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ nodeId: '', ip: '', startPort: 25565, endPort: 25575, mode: 'range' });
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState('');

  const loadNodes = () => {
    api<any[]>('/nodes').then((n) => { setNodes(n); setForm((f) => ({ ...f, nodeId: f.nodeId || n[0]?.id || '', ip: f.ip || n[0]?.publicAddress || '' })); }).catch(() => {});
    api<any[]>('/servers').then(setServers).catch(() => {});
  };
  const loadAllocs = async () => {
    setErr('');
    try {
      setAllocs(await api<any[]>('/allocations'));
    } catch (e: any) { setErr(e.message); setAllocs([]); }
  };
  useEffect(() => { loadNodes(); loadAllocs(); }, []);

  async function createAllocation() {
    setBusy('create'); setErr(''); setStatus('');
    try {
      if (!form.nodeId || !form.ip) throw new Error('Node and IP are required');
      if (form.mode === 'range') {
        if (form.endPort < form.startPort) throw new Error('End port must be >= start port');
        const rows = await api<any[]>('/allocations/range', { method: 'POST', body: JSON.stringify({ nodeId: form.nodeId, ip: form.ip, startPort: Number(form.startPort), endPort: Number(form.endPort) }) });
        setStatus(`${rows.length} allocation(s) created.`);
      } else {
        await api('/allocations', { method: 'POST', body: JSON.stringify({ nodeId: form.nodeId, ip: form.ip, port: Number(form.startPort) }) });
        setStatus(`Allocation ${form.ip}:${form.startPort} created.`);
      }
      await loadAllocs();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  async function act(label: string, fn: () => Promise<any>) {
    setBusy(label); setErr(''); setStatus('');
    try { await fn(); } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); await loadAllocs(); }
  }

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (allocs ?? []).filter((a) => {
      if (tab === 'free' && a.assigned) return false;
      if (tab === 'used' && !a.assigned) return false;
      if (nodeFilter && a.nodeId !== nodeFilter) return false;
      if (!q) return true;
      const srv = a.server?.name ?? servers.find((s) => s.id === a.serverId)?.name ?? '';
      return `${a.ip}:${a.port} ${a.alias ?? ''} ${srv}`.toLowerCase().includes(q);
    });
  }, [allocs, tab, nodeFilter, search, servers]);

  const freeCount = (allocs ?? []).filter((a) => !a.assigned).length;
  const usedCount = (allocs ?? []).filter((a) => a.assigned).length;

  return (
    <AdminPage>
      <PageHeader
        title="Allocations"
        subtitle="Manage IPs and ports. Each server needs at least one allocation on its node."
        actions={<button className="sp-btn sp-btn-primary" onClick={() => setShowForm((v) => !v)}>{showForm ? 'Close form' : '+ Create Allocation'}</button>}
      />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}

      {showForm && (
        <Card title="Create allocations" subtitle="Add a single port or a range up to 1000 ports." className="mb-4">
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <Field label="Node">
              <select className="sp-input" value={form.nodeId} onChange={(e) => setForm({ ...form, nodeId: e.target.value, ip: nodes.find((n) => n.id === e.target.value)?.publicAddress ?? form.ip })}>
                <option value="">Select node</option>
                {nodes.map((n) => <option key={n.id} value={n.id}>{n.name} ({n.publicAddress})</option>)}
              </select>
            </Field>
            <Field label="Bind IP"><input className="sp-input font-mono" placeholder="0.0.0.0" value={form.ip} onChange={(e) => setForm({ ...form, ip: e.target.value })} /></Field>
            <Field label="Mode">
              <select className="sp-input" value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>
                <option value="range">Port range</option><option value="single">Single port</option>
              </select>
            </Field>
            <Field label={form.mode === 'range' ? 'Start port' : 'Port'}><input className="sp-input" type="number" min={1} max={65535} value={form.startPort} onChange={(e) => setForm({ ...form, startPort: +e.target.value })} /></Field>
            {form.mode === 'range' ? <Field label="End port"><input className="sp-input" type="number" min={1} max={65535} value={form.endPort} onChange={(e) => setForm({ ...form, endPort: +e.target.value })} /></Field> : <div />}
          </div>
          <div className="mt-4 flex items-center justify-end">
            <button disabled={!!busy || !form.nodeId} className="sp-btn sp-btn-primary" onClick={createAllocation}>{busy === 'create' ? 'Creating…' : 'Create allocations'}</button>
          </div>
        </Card>
      )}

      <div className="sp-card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 px-4 sm:px-5 py-3.5 border-b border-border/60">
          <div className="flex rounded-xl border border-border overflow-hidden bg-background/40 p-1 gap-1">
            {([['all', 'All', null], ['free', 'Available', freeCount], ['used', 'In Use', usedCount]] as const).map(([id, label, count]) => (
              <button key={id} onClick={() => setTab(id)} className={`px-3 py-1.5 rounded-lg text-xs font-bold ${tab === id ? 'bg-gradient-to-r from-primary to-fuchsia-600 text-white' : 'text-muted hover:text-foreground'}`}>
                {label}{count !== null ? ` (${count})` : ''}
              </button>
            ))}
          </div>
          <select className="sp-input max-w-[190px] py-1.5 text-xs" value={nodeFilter} onChange={(e) => setNodeFilter(e.target.value)}>
            <option value="">All nodes</option>
            {nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
          </select>
          <div className="relative flex-1 min-w-[180px] max-w-sm ml-auto">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted text-xs">⌕</span>
            <input className="sp-input pl-8 py-1.5 text-xs" placeholder="Search allocations…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <button className="sp-btn sp-btn-ghost text-xs" onClick={loadAllocs}>Refresh</button>
        </div>
        <div className="p-4 sm:p-5">
          {allocs === null ? <Spinner /> : list.length === 0 ? <Empty title="No allocations found" hint="Create a port range for a node or change the filters." icon="⇄" /> : (
            <Table headers={['Address:Port', 'Status', 'Server', 'Alias', 'Created', 'Actions']}>
              {list.map((a) => (
                <tr key={a.id}>
                  <td className="font-mono text-xs font-semibold">
                    {a.ip}:{a.port}
                    {a.primary && <span className="ml-1.5"><Badge tone="primary">primary</Badge></span>}
                  </td>
                  <td>{a.assigned ? <Badge tone="success">In Use</Badge> : <Badge tone="primary">Available</Badge>}</td>
                  <td className="min-w-[160px]">
                    {a.assigned ? <span className="text-xs font-semibold">{a.server?.name ?? servers.find((s) => s.id === a.serverId)?.name ?? a.serverId}</span> : (
                      <select className="sp-input text-xs py-1" defaultValue="" onChange={(e) => { if (e.target.value) act('assign', () => api(`/allocations/${a.id}/assign`, { method: 'PATCH', body: JSON.stringify({ serverId: e.target.value }) })); }}>
                        <option value="">Assign to server…</option>
                        {servers.filter((s) => s.nodeId === a.nodeId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    )}
                  </td>
                  <td><input className="sp-input text-xs py-1 max-w-[150px]" placeholder="—" defaultValue={a.alias ?? ''} onBlur={(e) => { if (e.target.value !== (a.alias ?? '')) act('alias', () => api(`/allocations/${a.id}`, { method: 'PATCH', body: JSON.stringify({ alias: e.target.value || null }) })); }} /></td>
                  <td className="text-[11px] text-muted">{timeAgo(a.createdAt)}</td>
                  <td>
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      {a.assigned && !a.primary && <button className="sp-link" disabled={!!busy} onClick={() => act('primary', () => api(`/allocations/${a.id}/primary`, { method: 'PATCH' }))}>Make primary</button>}
                      {a.assigned && <button className="text-warning" disabled={!!busy} onClick={() => act('unassign', () => api(`/allocations/${a.id}/unassign`, { method: 'PATCH' }))}>Unassign</button>}
                      {!a.assigned && <button className="text-danger" disabled={!!busy} onClick={() => confirm(`Delete allocation ${a.ip}:${a.port}?`) && act('delete', () => api(`/allocations/${a.id}`, { method: 'DELETE' }))}>Delete</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </div>
      </div>
    </AdminPage>
  );
}
