'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { Badge, Card, Empty, ErrorNote, Field, Notice, PageHeader, Sparkline, Spinner, Table } from '@/components/ui';
import { api, fmtDate, timeAgo } from '@/lib/api';

export default function AdminNodesPage() {
  const [nodes, setNodes] = useState<any[] | null>(null);
  const [servers, setServers] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [token, setToken] = useState<any>(null);
  const [edit, setEdit] = useState<any>(null);
  const [busy, setBusy] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [history, setHistory] = useState<any>(null);

  const load = () => {
    setErr('');
    api<any[]>('/nodes').then((n) => {
      setNodes(n);
      setSelectedId((prev) => (prev && n.some((x) => x.id === prev) ? prev : (n[0]?.id ?? '')));
    }).catch((e) => { setErr(e.message); setNodes([]); });
    api<any[]>('/servers').then(setServers).catch(() => {});
  };
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);

  useEffect(() => {
    if (!selectedId) { setHistory(null); return; }
    api<any>(`/nodes/${selectedId}/health`).then(setHistory).catch(() => setHistory(null));
  }, [selectedId]);

  const selected = (nodes ?? []).find((n) => n.id === selectedId) ?? null;

  async function generateToken() {
    setErr(''); setStatus('');
    try {
      const res = await api<any>('/enrollment/tokens', { method: 'POST', body: JSON.stringify({ expiresInMinutes: 60 }) });
      const base = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
      const panelUrl = base.startsWith('http') ? base : `${window.location.origin}${base}`;
      setToken({ ...res, command: `curl -fsSL https://raw.githubusercontent.com/eqaan9/SILENTPANEL/main/install.sh | sudo PANEL_URL=${panelUrl} ENROLLMENT_TOKEN=${res.token} PUBLIC_ADDRESS=<this-node-ip> bash -s -- install node` });
    } catch (e: any) { setErr(e.message); }
  }

  async function updateNode(id: string, data: any) {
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

  const pct = (used: number, total: number) => (total > 0 ? Math.round((used / total) * 100) : 0);

  return (
    <AdminPage>
      <PageHeader
        title="Nodes"
        subtitle="Manage your server nodes. Nodes run Minecraft containers and the Playit agent through the Go agent."
        actions={<button className="sp-btn sp-btn-primary" onClick={generateToken}>+ Add Node</button>}
      />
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
        <>
          <div className="sp-card overflow-hidden mb-4">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-border/60">
              <div>
                <h2 className="text-sm font-bold">Node Management</h2>
                <p className="text-xs text-muted mt-0.5">Select a node to see live CPU, RAM and its servers.</p>
              </div>
              <button className="sp-btn sp-btn-primary text-xs" onClick={generateToken}>+ Add Node</button>
            </div>
            <div className="overflow-x-auto">
              <table className="sp-table">
                <thead>
                  <tr><th>Name</th><th>Location</th><th>Status</th><th>Servers</th><th>CPU</th><th>RAM</th><th>Disk</th><th>Last Seen</th><th></th></tr>
                </thead>
                <tbody>
                  {nodes.map((n) => {
                    const m = n.latestMetric;
                    const cpu = m ? Math.min(100, Number(m.cpuPercent)) : 0;
                    const ram = m ? pct(m.ramUsedMb, m.ramTotalMb) : 0;
                    const disk = m ? pct(m.diskUsedGb, m.diskTotalGb) : 0;
                    return (
                      <tr key={n.id} className={`cursor-pointer ${selectedId === n.id ? 'bg-primary/10' : ''}`} onClick={() => setSelectedId(n.id)}>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <span className="sp-icon-tile text-sm w-8 h-8 rounded-lg">▤</span>
                            <div>
                              <div className="font-bold text-sm">{n.name}</div>
                              <div className="text-[10px] text-muted font-mono">{n.publicAddress}</div>
                            </div>
                          </div>
                        </td>
                        <td className="text-muted text-xs">{n.location || '—'}</td>
                        <td>
                          <Badge tone={n.status === 'online' ? 'success' : n.status === 'maintenance' ? 'warning' : 'danger'}>{n.status}</Badge>
                          {n.maintenance && <div className="mt-1"><Badge tone="warning">maintenance</Badge></div>}
                        </td>
                        <td className="tabular-nums font-semibold">{n._count?.servers ?? 0}</td>
                        <td className="tabular-nums text-xs">{m ? `${cpu.toFixed(0)}%` : '—'}</td>
                        <td className="tabular-nums text-xs">{m ? `${ram}%` : '—'}</td>
                        <td className="tabular-nums text-xs">{m ? `${disk}%` : '—'}</td>
                        <td className="text-[11px] text-muted">{timeAgo(n.lastHeartbeat)}</td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <div className="flex flex-wrap gap-2 text-[11px]">
                            <button className="sp-link" onClick={() => setEdit(edit?.id === n.id ? null : { ...n })}>{edit?.id === n.id ? 'Cancel' : 'Edit'}</button>
                            <button className="text-warning" onClick={() => maintenance(n)}>{n.maintenance ? 'End maintenance' : 'Maintenance'}</button>
                            <button className="text-danger" onClick={() => remove(n)}>Delete</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {edit && nodes.some((n) => n.id === edit.id) && (
            <Card title={`Edit node: ${edit.name}`} className="mb-4" action={<button className="sp-btn sp-btn-ghost text-xs" onClick={() => setEdit(null)}>Close</button>}>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <Field label="Name"><input className="sp-input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
                <Field label="Location"><input className="sp-input" placeholder="Frankfurt, DE" value={edit.location ?? ''} onChange={(e) => setEdit({ ...edit, location: e.target.value })} /></Field>
                <Field label="Public address"><input className="sp-input" value={edit.publicAddress} onChange={(e) => setEdit({ ...edit, publicAddress: e.target.value })} /></Field>
                <Field label="Private address"><input className="sp-input" value={edit.privateAddress ?? ''} onChange={(e) => setEdit({ ...edit, privateAddress: e.target.value })} /></Field>
                <Field label="CPU cores"><input className="sp-input" type="number" step="1" value={edit.cpuCores ?? 0} onChange={(e) => setEdit({ ...edit, cpuCores: +e.target.value })} /></Field>
                <Field label="Memory (MB)"><input className="sp-input" type="number" value={edit.memoryMb ?? 0} onChange={(e) => setEdit({ ...edit, memoryMb: +e.target.value })} /></Field>
                <Field label="Disk (MB)"><input className="sp-input" type="number" value={edit.diskMb ?? 0} onChange={(e) => setEdit({ ...edit, diskMb: +e.target.value })} /></Field>
                <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                  <button disabled={busy === edit.id} className="sp-btn sp-btn-primary" onClick={() => updateNode(edit.id, { name: edit.name, location: edit.location, publicAddress: edit.publicAddress, privateAddress: edit.privateAddress, cpuCores: edit.cpuCores, memoryMb: edit.memoryMb, diskMb: edit.diskMb })}>Save node</button>
                </div>
              </div>
            </Card>
          )}

          {selected && (
            <div className="grid lg:grid-cols-3 gap-4 mb-4">
              <Card title="Node Details" subtitle={selected.name}>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between gap-2"><span className="text-muted">Name</span><span className="font-semibold">{selected.name}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-muted">Status</span><Badge tone={selected.status === 'online' ? 'success' : selected.status === 'maintenance' ? 'warning' : 'danger'}>{selected.status}</Badge></div>
                  <div className="flex justify-between gap-2"><span className="text-muted">Location</span><span>{selected.location || '—'}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-muted">Public address</span><span className="font-mono">{selected.publicAddress}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-muted">Private address</span><span className="font-mono">{selected.privateAddress || '—'}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-muted">Agent version</span><span>{selected.agentVersion || 'unknown'}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-muted">Last heartbeat</span><span>{selected.lastHeartbeat ? fmtDate(selected.lastHeartbeat) : 'never'}</span></div>
                  <div className="flex justify-between gap-2"><span className="text-muted">Capacity</span><span>{selected.cpuCores || '—'} cores · {selected.memoryMb ? `${Math.round(selected.memoryMb / 1024)} GB` : '—'} RAM · {selected.diskMb ? `${Math.round(selected.diskMb / 1024)} GB` : '—'} disk</span></div>
                  <div className="flex justify-between gap-2"><span className="text-muted">Live metrics</span><span>{selected.latestMetric ? `CPU ${Number(selected.latestMetric.cpuPercent).toFixed(1)}% · RAM ${selected.latestMetric.ramUsedMb}/${selected.latestMetric.ramTotalMb} MB` : 'No metrics yet'}</span></div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href="/admin/monitoring" className="sp-btn sp-btn-ghost text-xs">Monitoring</Link>
                  <Link href="/admin/tunnels" className="sp-btn sp-btn-ghost text-xs">Tunnels</Link>
                  <Link href="/admin/allocations" className="sp-btn sp-btn-ghost text-xs">Allocations</Link>
                </div>
              </Card>
              <Card title="CPU Usage" subtitle={history?.metrics?.length ? `Last ${history.metrics.length} samples` : 'No metric history yet'}>
                <div className="flex items-baseline gap-2 mb-2">
                  <span className="text-2xl font-extrabold tabular-nums text-primary">{selected.latestMetric ? `${Number(selected.latestMetric.cpuPercent).toFixed(0)}%` : '—'}</span>
                  <span className="text-[11px] text-muted">current load</span>
                </div>
                <Sparkline points={(history?.metrics ?? []).map((m: any) => Number(m.cpuPercent))} height={100} color="var(--primary)" />
              </Card>
              <Card title="RAM Usage" subtitle={history?.metrics?.length ? `Last ${history.metrics.length} samples` : 'No metric history yet'}>
                <div className="flex items-baseline gap-2 mb-2">
                  <span className="text-2xl font-extrabold tabular-nums text-accent">{selected.latestMetric ? `${pct(selected.latestMetric.ramUsedMb, selected.latestMetric.ramTotalMb)}%` : '—'}</span>
                  <span className="text-[11px] text-muted">{selected.latestMetric ? `${selected.latestMetric.ramUsedMb}/${selected.latestMetric.ramTotalMb} MB` : 'no data'}</span>
                </div>
                <Sparkline points={(history?.metrics ?? []).map((m: any) => Number(m.ramUsedMb))} height={100} color="var(--accent)" />
              </Card>
            </div>
          )}

          {selected && (
            <Card title={`Servers on ${selected.name}`} subtitle="Containers scheduled on this node">
              {servers.filter((s) => s.nodeId === selected.id).length === 0 ? (
                <div className="text-xs text-muted">No servers on this node yet.</div>
              ) : (
                <Table headers={['Server', 'Owner', 'State', 'Memory', 'Ports', '']}>
                  {servers.filter((s) => s.nodeId === selected.id).map((s) => (
                    <tr key={s.id}>
                      <td><Link href={`/servers/${s.id}`} className="sp-link font-semibold">{s.name}</Link></td>
                      <td className="text-muted">{s.owner?.username ?? '—'}</td>
                      <td><Badge tone={s.state === 'running' ? 'success' : s.state === 'error' || s.state === 'crashed' ? 'danger' : 'default'}>{s.state}</Badge></td>
                      <td>{s.memoryMb} MB</td>
                      <td className="text-muted">{s.allocations?.map((a: any) => a.port).join(', ') || '—'}</td>
                      <td className="text-right"><Link href={`/servers/${s.id}/network`} className="text-xs sp-link">Networking →</Link></td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
          )}
        </>
      )}
      <div className="mt-4"><Notice>Node capacity values are display metadata; scheduling does not yet block over-allocation. The agent uses Docker memory/CPU limits per container. Live usage comes from node heartbeats.</Notice></div>
    </AdminPage>
  );
}
