'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, Field, Notice, PageHeader, Spinner, Table, Toggle } from '@/components/ui';
import { api, timeAgo } from '@/lib/api';

export default function AdminNodesPage() {
  const [nodes, setNodes] = useState<any[] | null>(null);
  const [servers, setServers] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [token, setToken] = useState<any>(null);
  const [edit, setEdit] = useState<any>(null);
  const [busy, setBusy] = useState('');

  const load = () => {
    setErr('');
    api<any[]>('/nodes').then(setNodes).catch((e) => { setErr(e.message); setNodes([]); });
    api<any[]>('/servers').then(setServers).catch(() => {});
  };
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);

  async function generateToken() {
    setErr(''); setStatus('');
    try {
      const res = await api<any>('/enrollment/tokens', { method: 'POST', body: JSON.stringify({ expiresInMinutes: 60 }) });
      const base = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
      const panelUrl = base.startsWith('http') ? base : `${window.location.origin}${base}`;
      setToken({ ...res, command: `curl -fsSL https://raw.githubusercontent.com/eqaan9/SILENTPANEL/main/install.sh | sudo PANEL_URL=${panelUrl} ENROLLMENT_TOKEN=${res.token} PUBLIC_ADDRESS=<this-node-ip> bash -s -- install node` });
    } catch (e: any) { setErr(e.message); }
  }

  async function updateNode(id: string, data: any, label = 'Saving…') {
    setBusy(id); setErr(''); setStatus('');
    try {
      await api(`/nodes/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
      setStatus('Node updated.');
      setEdit(null);
      load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  async function maintenance(n: any) {
    setErr(''); setStatus('');
    try { await api(`/nodes/${n.id}/maintenance`, { method: 'POST', body: JSON.stringify({ value: !n.maintenance }) }); setStatus(`Maintenance ${!n.maintenance ? 'enabled' : 'disabled'} for ${n.name}.`); load(); }
    catch (e: any) { setErr(e.message); }
  }

  async function remove(n: any) {
    if (!confirm(`Delete node "${n.name}"? This only works when it has no servers.`)) return;
    setErr(''); setStatus('');
    try { await api(`/nodes/${n.id}`, { method: 'DELETE' }); setStatus(`Node ${n.name} deleted.`); load(); }
    catch (e: any) { setErr(e.message); }
  }

  return (
    <AdminPage>
      <PageHeader title="Nodes" subtitle="Nodes run Minecraft containers through the Go agent. Enroll a new node with a one-time token." actions={<button className="sp-btn sp-btn-primary" onClick={generateToken}>Generate enrollment token</button>} />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      {token && (
        <Card title="Enrollment command" subtitle={`Token expires at ${new Date(token.expiresAt).toLocaleString()}`} className="mb-4" action={<button className="sp-btn sp-btn-ghost text-xs" onClick={() => setToken(null)}>Close</button>}>
          <div className="space-y-2">
            <div className="text-xs"><span className="text-muted">Token:</span> <span className="font-mono break-all">{token.token}</span></div>
            <pre className="sp-pre sp-card-2 p-3 overflow-x-auto">{token.command}</pre>
            <Notice>Run this on the machine that will host Minecraft servers. The node appears in this list after the agent enrolls.</Notice>
          </div>
        </Card>
      )}

      {nodes === null ? <Spinner /> : nodes.length === 0 ? (
        <Card><Empty title="No nodes enrolled" hint="Generate an enrollment token and run the node installer on your server host." icon="▤"><button className="sp-btn sp-btn-primary" onClick={generateToken}>Generate enrollment token</button></Empty></Card>
      ) : (
        <div className="space-y-3">
          {nodes.map((n) => {
            const m = n.latestMetric;
            const nodeServers = servers.filter((s) => s.nodeId === n.id);
            return (
              <Card key={n.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-semibold">{n.name}</h2>
                      <span className={`sp-badge ${n.status === 'online' ? 'sp-badge-success' : n.status === 'maintenance' ? 'sp-badge-warning' : 'sp-badge-danger'}`}>{n.status}</span>
                      {n.maintenance && <span className="sp-badge sp-badge-warning">maintenance</span>}
                    </div>
                    <div className="text-xs text-muted mt-1">{n.publicAddress}{n.privateAddress ? ` · private ${n.privateAddress}` : ''} · {n.location || 'No location'} · agent {n.agentVersion || 'unknown'} · heartbeat {timeAgo(n.lastHeartbeat)}</div>
                    <div className="text-xs text-muted mt-1">
                      {n._count?.servers ?? 0} servers · {n._count?.allocations ?? 0} allocations
                      {(n.cpuCores > 0 || n.memoryMb > 0 || n.diskMb > 0) ? ` · capacity ${n.cpuCores || '—'} cores / ${n.memoryMb ? Math.round(n.memoryMb / 1024) + ' GB' : '—'} RAM / ${n.diskMb ? Math.round(n.diskMb / 1024) + ' GB' : '—'} disk` : ''}
                    </div>
                    {m && (
                      <div className="text-xs text-muted mt-1">Latest: CPU {Number(m.cpuPercent).toFixed(1)}% · RAM {m.ramUsedMb}/{m.ramTotalMb} MB · disk {Number(m.diskUsedGb).toFixed(1)}/{Number(m.diskTotalGb).toFixed(1)} GB</div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button className="sp-btn sp-btn-ghost text-xs" onClick={() => setEdit(edit?.id === n.id ? null : n)}>{edit?.id === n.id ? 'Cancel' : 'Edit'}</button>
                    <button className="sp-btn sp-btn-ghost text-xs" onClick={() => maintenance(n)}>{n.maintenance ? 'End maintenance' : 'Maintenance'}</button>
                    <button className="sp-btn sp-btn-danger text-xs" onClick={() => remove(n)}>Delete</button>
                  </div>
                </div>

                {edit?.id === n.id && (
                  <div className="mt-4 pt-4 border-t border-border grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <Field label="Name"><input className="sp-input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
                    <Field label="Location"><input className="sp-input" placeholder="Frankfurt, DE" value={edit.location ?? ''} onChange={(e) => setEdit({ ...edit, location: e.target.value })} /></Field>
                    <Field label="Public address"><input className="sp-input" value={edit.publicAddress} onChange={(e) => setEdit({ ...edit, publicAddress: e.target.value })} /></Field>
                    <Field label="Private address"><input className="sp-input" value={edit.privateAddress ?? ''} onChange={(e) => setEdit({ ...edit, privateAddress: e.target.value })} /></Field>
                    <Field label="CPU cores"><input className="sp-input" type="number" step="1" value={edit.cpuCores ?? 0} onChange={(e) => setEdit({ ...edit, cpuCores: +e.target.value })} /></Field>
                    <Field label="Memory (MB)"><input className="sp-input" type="number" value={edit.memoryMb ?? 0} onChange={(e) => setEdit({ ...edit, memoryMb: +e.target.value })} /></Field>
                    <Field label="Disk (MB)"><input className="sp-input" type="number" value={edit.diskMb ?? 0} onChange={(e) => setEdit({ ...edit, diskMb: +e.target.value })} /></Field>
                    <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                      <button disabled={busy === n.id} className="sp-btn sp-btn-primary" onClick={() => updateNode(n.id, { name: edit.name, location: edit.location, publicAddress: edit.publicAddress, privateAddress: edit.privateAddress, cpuCores: edit.cpuCores, memoryMb: edit.memoryMb, diskMb: edit.diskMb })}>Save node</button>
                    </div>
                  </div>
                )}

                {nodeServers.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-border">
                    <div className="text-[11px] uppercase tracking-wider text-muted font-semibold mb-2">Servers on this node</div>
                    <Table headers={['Server', 'State', 'Memory', 'Ports']}>
                      {nodeServers.map((s) => (
                        <tr key={s.id}>
                          <td className="font-medium">{s.name}</td>
                          <td><span className="sp-badge">{s.state}</span></td>
                          <td>{s.memoryMb} MB</td>
                          <td className="text-muted">{s.allocations?.map((a: any) => a.port).join(', ') || '—'}</td>
                        </tr>
                      ))}
                    </Table>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
      <div className="mt-4"><Notice>Node capacity values are display metadata; scheduling does not yet block over-allocation. The agent uses Docker memory/CPU limits per container.</Notice></div>
    </AdminPage>
  );
}
