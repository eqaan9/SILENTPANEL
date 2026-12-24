'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { Badge, Card, Diagnostics, Empty, ErrorNote, Field, Notice, PageHeader, Spinner, Stat, Table } from '@/components/ui';
import { api, fmtDate, timeAgo } from '@/lib/api';

const AGENT_TONE: Record<string, 'success' | 'warning' | 'danger' | 'default'> = {
  online: 'success',
  connecting: 'warning',
  configuration_error: 'danger',
  offline: 'danger',
  not_configured: 'default',
  claim_required: 'warning',
};

export default function AdminTunnelsPage() {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [secretFor, setSecretFor] = useState<string | null>(null);
  const [secretKey, setSecretKey] = useState('');
  const [nodeDiagnostics, setNodeDiagnostics] = useState<Record<string, any>>({});
  const [diagnosis, setDiagnosis] = useState<any>(null);

  const load = useCallback(async () => {
    try {
      const res = await api<any>('/admin/tunnels');
      setData(res);
      setErr('');
    } catch (e: any) {
      setErr(e.message || 'Could not load tunnels');
      setData({ agents: [], tunnels: [], summary: {} });
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  async function checkNode(nodeId: string) {
    setBusy(`check-${nodeId}`); setErr('');
    try {
      const res = await api<any>(`/admin/nodes/${nodeId}/playit/check`, { method: 'POST' });
      setNodeDiagnostics((prev) => ({ ...prev, [nodeId]: res.diagnostics ?? [] }));
      await load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  async function installAgent(nodeId: string) {
    if (!secretKey.trim()) { setErr('Paste the Playit agent secret key first.'); return; }
    setBusy(`install-${nodeId}`); setErr(''); setNotice('');
    try {
      await api(`/admin/nodes/${nodeId}/playit/install`, {
        method: 'POST',
        body: JSON.stringify({ secretKey: secretKey.trim() }),
      });
      setSecretKey('');
      setSecretFor(null);
      setNotice('Playit agent installed on the node. The secret key is stored encrypted and will not be shown again.');
      await load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  async function removeAgent(agent: any) {
    if (!confirm(`Remove the Playit agent from node "${agent.nodeName}"?\n\nThis stops the shared Playit agent on that node. Every server tunnel on this node will stop working until an agent is installed again. Tunnel associations are kept but marked offline.`)) return;
    setBusy(`remove-${agent.nodeId}`); setErr(''); setNotice('');
    try {
      await api(`/admin/nodes/${agent.nodeId}/playit/remove`, { method: 'POST', body: JSON.stringify({ confirm: true }) });
      setNotice(`Playit agent removed from node ${agent.nodeName}.`);
      await load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  async function diagnoseTunnel(t: any) {
    setBusy(`diag-${t.id}`); setErr(''); setNotice('');
    try {
      const res = await api<any>(`/admin/tunnels/${t.id}/diagnose`, { method: 'POST' });
      setDiagnosis({ ...res, serverId: t.serverId });
      await load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  async function removeTunnel(t: any) {
    if (!confirm(`Remove the tunnel association ${t.hostname}:${t.port} for server "${t.server?.name ?? t.serverId}"?\n\nThis does not change the shared Playit agent or other tunnels on the node. Delete the tunnel in Playit to stop forwarding.`)) return;
    setBusy(`del-${t.id}`); setErr(''); setNotice('');
    try {
      const res = await api<any>(`/admin/tunnels/${t.id}/remove`, { method: 'POST', body: JSON.stringify({ confirm: true }) });
      setNotice(res.message || 'Tunnel association removed.');
      if (diagnosis?.tunnel?.id === t.id) setDiagnosis(null);
      await load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  const agents: any[] = data?.agents ?? [];
  const tunnels: any[] = data?.tunnels ?? [];
  const summary = data?.summary ?? {};

  return (
    <AdminPage>
      <PageHeader
        title="Tunnels"
        subtitle="Playit.gg agents on nodes and verified tunnel associations for servers. Credentials stay encrypted and are never returned by the API."
        actions={
          <>
            <a href={data?.tunnelsUrl ?? 'https://playit.gg/account/tunnels'} target="_blank" rel="noreferrer" className="sp-btn sp-btn-ghost">Playit dashboard ↗</a>
            <a href={data?.setupUrl ?? 'https://playit.gg/account/setup/wizard/new-account/docker/docker-name'} target="_blank" rel="noreferrer" className="sp-btn sp-btn-primary">Get agent secret ↗</a>
          </>
        }
      />
      <ErrorNote error={err} />
      {notice && <div className="mb-3"><Notice tone="success">{notice}</Notice></div>}

      {!data ? <Spinner label="Checking node agents…" /> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
            <Stat label="Nodes" value={summary.nodes ?? agents.length} hint="Total compute nodes" icon="▤" />
            <Stat label="Agents online" value={summary.agentsOnline ?? 0} hint="Live Playit sessions" tone="success" icon="⇌" />
            <Stat label="Not ready" value={(summary.notConfigured ?? 0) + (summary.configurationErrors ?? 0)} hint={`${summary.configurationErrors ?? 0} configuration errors`} tone={(summary.configurationErrors ?? 0) > 0 ? 'danger' : (summary.notConfigured ?? 0) > 0 ? 'warning' : 'default'} icon="!" />
            <Stat label="Tunnels" value={summary.tunnels ?? tunnels.length} hint="Linked server tunnels" tone="accent" icon="⌁" />
            <Stat label="Verified" value={summary.verified ?? 0} hint={`${summary.errors ?? 0} with errors`} tone={(summary.errors ?? 0) > 0 ? 'warning' : 'success'} icon="✓" />
          </div>

          <div className="mb-4">
            <Notice tone="primary">
              Playit's public API does not provision tunnels automatically. The agent is installed on the Minecraft node (Docker, host networking, restart policy <span className="font-mono">unless-stopped</span>), and each server's tunnel is created in the Playit dashboard with origin <span className="font-mono">127.0.0.1:&lt;local port&gt;</span>. The panel verifies the public endpoint from the node before marking a tunnel verified.
            </Notice>
          </div>

          <Card title="Playit agents by node" subtitle="One shared agent per node. Tunnel associations for each server are tracked separately." className="mb-4">
            {agents.length === 0 ? <Empty title="No nodes enrolled" hint="Enroll a node first, then install the Playit agent." icon="▤" /> : (
              <div className="space-y-3">
                {agents.map((a: any) => {
                  const nodeTunnels = tunnels.filter((t: any) => t.node?.id === a.nodeId);
                  const open = secretFor === a.nodeId;
                  const diags = nodeDiagnostics[a.nodeId] ?? [];
                  return (
                    <div key={a.nodeId} className="sp-card-2 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-bold text-sm">{a.nodeName}</h3>
                            <Badge tone={AGENT_TONE[a.status] ?? 'default'}>{a.statusLabel}</Badge>
                            <Badge tone={a.nodeOnline ? 'success' : 'danger'}>node {a.nodeStatus}</Badge>
                            {a.providerReachable === false && <Badge tone="danger">playit.gg unreachable</Badge>}
                          </div>
                          <div className="text-[11px] text-muted mt-1">
                            {a.nodeLocation || 'No location'} · container <span className="font-mono">{a.containerName}</span> · method {a.method} · linked tunnels {nodeTunnels.length}
                          </div>
                          <div className="text-[11px] text-muted mt-0.5">
                            Last check {a.lastCheckAt ? `${timeAgo(a.lastCheckAt)} (${fmtDate(a.lastCheckAt)})` : 'never'} · Playit tunnel count {a.tunnelCount ?? '—'} · secret {a.secretConfigured ? 'stored encrypted' : 'not set'}
                          </div>
                          {a.lastError && <div className="text-[11px] text-danger mt-1.5">{a.lastError}</div>}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button className="sp-btn sp-btn-ghost text-xs" disabled={busy === `check-${a.nodeId}`} onClick={() => checkNode(a.nodeId)}>{busy === `check-${a.nodeId}` ? 'Checking…' : 'Check now'}</button>
                          <button className="sp-btn sp-btn-primary text-xs" onClick={() => { setSecretFor(open ? null : a.nodeId); setSecretKey(''); }}>{open ? 'Cancel' : a.status === 'online' ? 'Reconfigure agent' : 'Install agent'}</button>
                          {a.status !== 'not_configured' && (
                            <button className="sp-btn sp-btn-danger text-xs" disabled={busy === `remove-${a.nodeId}`} onClick={() => removeAgent(a)}>{busy === `remove-${a.nodeId}` ? 'Removing…' : 'Remove agent'}</button>
                          )}
                        </div>
                      </div>

                      <Diagnostics items={diags} className="mt-3" />

                      {open && (
                        <div className="mt-4 pt-4 border-t border-border/60 space-y-3">
                          <div className="text-xs text-muted leading-relaxed">
                            The agent is installed on node <b className="text-foreground">{a.nodeName}</b> (not the panel VPS). Open the Playit agent setup wizard, sign in or create a Playit account, generate a Docker agent secret key, then paste it here. The panel sends it to the node agent over a signed request, encrypts it in the database, and never shows it again.
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <a className="sp-btn sp-btn-ghost text-xs" href={a.setupUrl} target="_blank" rel="noreferrer">Open Playit agent setup ↗</a>
                            <a className="sp-btn sp-btn-ghost text-xs" href={a.tunnelsUrl} target="_blank" rel="noreferrer">Open Playit tunnels ↗</a>
                          </div>
                          <div className="grid sm:grid-cols-[1fr_auto] gap-2 items-end">
                            <Field label="Agent secret key" hint="Paste the Docker agent secret key from Playit. It is stored encrypted and never displayed in API responses or logs.">
                              <input className="sp-input font-mono text-xs" type="password" autoComplete="off" placeholder="Paste secret key" value={secretKey} onChange={(e) => setSecretKey(e.target.value)} />
                            </Field>
                            <button className="sp-btn sp-btn-primary" disabled={busy === `install-${a.nodeId}` || !secretKey.trim()} onClick={() => installAgent(a.nodeId)}>{busy === `install-${a.nodeId}` ? 'Installing on node…' : 'Install on node'}</button>
                          </div>
                          {a.status === 'configuration_error' && <Notice tone="warning">The agent rejected its stored secret. Generate a new agent secret key in Playit and install it here to replace the old one.</Notice>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {diagnosis && (
            <Card
              title={`Diagnosis: ${diagnosis.tunnel?.hostname}:${diagnosis.tunnel?.port}`}
              subtitle="Live test from the node agent just now. Nothing here is based on the stored row alone."
              className="mb-4"
              action={<button className="sp-btn sp-btn-ghost text-xs" onClick={() => setDiagnosis(null)}>Close</button>}
            >
              <div className="grid sm:grid-cols-4 gap-2 text-xs mb-3">
                <div className="sp-card-2 p-3"><div className="text-[10px] uppercase text-muted font-bold">Agent</div><div className="mt-1 font-semibold">{diagnosis.agent?.statusLabel ?? 'Unknown'}</div></div>
                <div className="sp-card-2 p-3"><div className="text-[10px] uppercase text-muted font-bold">Tunnel online</div><div className="mt-1 font-semibold">{diagnosis.tunnel?.tunnelOnline ? 'Yes' : 'No'}</div></div>
                <div className="sp-card-2 p-3"><div className="text-[10px] uppercase text-muted font-bold">Minecraft via tunnel</div><div className="mt-1 font-semibold">{diagnosis.tunnel?.serverReachable ? 'Reachable' : 'Not reachable'}</div></div>
                <div className="sp-card-2 p-3"><div className="text-[10px] uppercase text-muted font-bold">Verified</div><div className="mt-1 font-semibold">{diagnosis.tunnel?.verified ? 'Yes' : 'No'}</div></div>
              </div>
              {diagnosis.live?.minecraft?.reachable && (
                <Notice tone="success">Public Minecraft test passed: {diagnosis.live.minecraft.version || 'unknown version'} · {diagnosis.live.minecraft.latencyMs ?? '?'} ms {diagnosis.live.minecraft.motd ? `· ${diagnosis.live.minecraft.motd}` : ''}</Notice>
              )}
              {diagnosis.tunnel?.lastError && <div className="mt-2"><Notice tone="warning">{diagnosis.tunnel.lastError}</Notice></div>}
              <Diagnostics items={diagnosis.diagnostics} className="mt-3" />
            </Card>
          )}

          <Card title="Server tunnel associations" subtitle="Each row is owned by one server. Removing an association leaves the shared agent and other servers unchanged.">
            {tunnels.length === 0 ? <Empty title="No tunnels associated" hint="Server owners can set up Playit.gg from Server → Networking." icon="⇌" /> : (
              <Table headers={['Server', 'Node', 'Provider', 'Local target', 'Public address', 'Protocol', 'Agent', 'Tunnel', 'Last check', 'Actions']}>
                {tunnels.map((t: any) => (
                  <tr key={t.id}>
                    <td>
                      <Link href={`/servers/${t.serverId}/network`} className="sp-link font-semibold">{t.server?.name ?? t.serverId}</Link>
                      <div className="text-[10px] text-muted">{t.server?.owner ? `owner ${t.server.owner}` : ''} · {t.server?.state}</div>
                    </td>
                    <td>{t.node?.name ?? '—'}<div className="text-[10px] text-muted">{t.node?.location || ''}</div></td>
                    <td className="capitalize">{t.provider}</td>
                    <td className="font-mono text-xs">127.0.0.1:{t.localPort}</td>
                    <td className="font-mono text-xs">{t.publicAddress ?? '—'}</td>
                    <td className="text-[11px] uppercase">{t.edition} / {t.protocol}</td>
                    <td><Badge tone={AGENT_TONE[t.agentStatus] ?? 'default'}>{t.agentStatusLabel}</Badge></td>
                    <td>
                      <Badge tone={t.verified ? 'success' : t.status === 'error' ? 'danger' : 'warning'}>{t.statusLabel}</Badge>
                      {t.lastError && <div className="text-[10px] text-warning mt-1 max-w-[220px]">{t.lastError}</div>}
                    </td>
                    <td className="text-[11px] text-muted">{t.lastCheckAt ? `${timeAgo(t.lastCheckAt)}` : 'never'}<div className="text-[10px]">{t.lastCheckAt ? fmtDate(t.lastCheckAt) : ''}</div></td>
                    <td>
                      <div className="flex flex-wrap gap-2 text-[11px]">
                        <button className="sp-link" disabled={busy === `diag-${t.id}`} onClick={() => diagnoseTunnel(t)}>{busy === `diag-${t.id}` ? 'Testing…' : 'Diagnose'}</button>
                        <button className="text-danger" disabled={busy === `del-${t.id}`} onClick={() => removeTunnel(t)}>{busy === `del-${t.id}` ? 'Removing…' : 'Remove'}</button>
                      </div>
                    </td>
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
