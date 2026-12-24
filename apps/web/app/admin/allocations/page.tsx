'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, Field, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminAllocationsPage() {
  const [nodes, setNodes] = useState<any[]>([]);
  const [servers, setServers] = useState<any[]>([]);
  const [allocs, setAllocs] = useState<any[] | null>(null);
  const [filter, setFilter] = useState({ nodeId: '', assigned: '' });
  const [form, setForm] = useState({ nodeId: '', ip: '', startPort: 25565, endPort: 25575, mode: 'range' });
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState('');

  const loadNodes = () => {
    api<any[]>('/nodes').then((n) => { setNodes(n); setForm((f) => ({ ...f, nodeId: f.nodeId || n[0]?.id || '' })); }).catch(() => {});
    api<any[]>('/servers').then(setServers).catch(() => {});
  };
  const loadAllocs = async () => {
    if (!filter.nodeId && !filter.assigned) { setAllocs(null); return; }
    setErr('');
    try {
      const qs = new URLSearchParams();
      if (filter.nodeId) qs.set('nodeId', filter.nodeId);
      if (filter.assigned) qs.set('assigned', filter.assigned);
      setAllocs(await api<any[]>(`/allocations?${qs.toString()}`));
    } catch (e: any) { setErr(e.message); setAllocs([]); }
  };
  useEffect(() => { loadNodes(); }, []);
  useEffect(() => { loadAllocs(); }, [filter]);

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
      setFilter({ ...filter, nodeId: filter.nodeId || form.nodeId });
      await loadAllocs();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  async function act(label: string, fn: () => Promise<any>) {
    setBusy(label); setErr(''); setStatus('');
    try { await fn(); } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); await loadAllocs(); }
  }

  return (
    <AdminPage>
      <PageHeader title="Allocations" subtitle="Ports that can be assigned to servers. Each server needs at least one allocation on its node." />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      <div className="grid lg:grid-cols-[380px_1fr] gap-4">
        <Card title="Create allocations" subtitle="Add a single port or a range up to 1000 ports.">
          <div className="space-y-3">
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
            <div className="grid grid-cols-2 gap-2">
              <Field label={form.mode === 'range' ? 'Start port' : 'Port'}><input className="sp-input" type="number" min={1} max={65535} value={form.startPort} onChange={(e) => setForm({ ...form, startPort: +e.target.value })} /></Field>
              {form.mode === 'range' && <Field label="End port"><input className="sp-input" type="number" min={1} max={65535} value={form.endPort} onChange={(e) => setForm({ ...form, endPort: +e.target.value })} /></Field>}
            </div>
            <button disabled={!!busy || !form.nodeId} className="sp-btn sp-btn-primary w-full" onClick={createAllocation}>{busy === 'create' ? 'Creating…' : 'Create allocations'}</button>
          </div>
        </Card>

        <Card title="Allocation list" subtitle="Filter by node or assignment state.">
          <div className="grid sm:grid-cols-3 gap-2 mb-4">
            <Field label="Node">
              <select className="sp-input" value={filter.nodeId} onChange={(e) => setFilter({ ...filter, nodeId: e.target.value })}>
                <option value="">All nodes</option>
                {nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
              </select>
            </Field>
            <Field label="Assigned">
              <select className="sp-input" value={filter.assigned} onChange={(e) => setFilter({ ...filter, assigned: e.target.value })}>
                <option value="">Any</option><option value="true">Assigned</option><option value="false">Free</option>
              </select>
            </Field>
            <div className="flex items-end"><button className="sp-btn sp-btn-ghost w-full" onClick={loadAllocs}>Refresh</button></div>
          </div>
          {allocs === null ? <Notice>Select a node or assignment filter to list allocations.</Notice> : allocs.length === 0 ? <Empty title="No allocations found" hint="Create a port range for this node." icon="⇄" /> : (
            <Table headers={['Address', 'Alias', 'Status', 'Server', 'Actions']}>
              {allocs.map((a) => (
                <tr key={a.id}>
                  <td className="font-mono text-xs">{a.ip}:{a.port}{a.primary && <span className="ml-1 sp-badge sp-badge-primary">primary</span>}</td>
                  <td><input className="sp-input text-xs py-1" placeholder="—" defaultValue={a.alias ?? ''} onBlur={(e) => { if (e.target.value !== (a.alias ?? '')) act('alias', () => api(`/allocations/${a.id}`, { method: 'PATCH', body: JSON.stringify({ alias: e.target.value || null }) })); }} /></td>
                  <td>{a.assigned ? <span className="sp-badge sp-badge-success">assigned</span> : <span className="sp-badge">free</span>}</td>
                  <td className="min-w-[150px]">
                    {a.assigned ? <span className="text-xs">{a.server?.name ?? servers.find((s) => s.id === a.serverId)?.name ?? a.serverId}</span> : (
                      <select className="sp-input text-xs py-1" defaultValue="" onChange={(e) => { if (e.target.value) act('assign', () => api(`/allocations/${a.id}/assign`, { method: 'PATCH', body: JSON.stringify({ serverId: e.target.value }) })); }}>
                        <option value="">Assign to server…</option>
                        {servers.filter((s) => s.nodeId === a.nodeId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    )}
                  </td>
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
        </Card>
      </div>
    </AdminPage>
  );
}
