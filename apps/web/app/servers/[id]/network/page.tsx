'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api, fmtDate } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Badge, CopyButton, Diagnostics, ErrorNote, Notice, Spinner, Table } from '@/components/ui';
import PlayitWizard from '@/components/PlayitWizard';

const AGENT_TONE: Record<string, 'success' | 'warning' | 'danger' | 'default'> = {
  online: 'success',
  connecting: 'warning',
  configuration_error: 'danger',
  offline: 'danger',
  not_configured: 'default',
  claim_required: 'warning',
};

export default function NetworkPage() {
  const params = useParams();
  const id = params.id as string;
  const { isAdmin } = useAuth();
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [wizard, setWizard] = useState(false);
  const [tunnelChecks, setTunnelChecks] = useState<Record<string, any>>({});

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const res = await api<any>(`/servers/${id}/network`);
      setData(res);
      setErr('');
    } catch (e: any) {
      setErr(e.message || 'Could not load server networking');
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [id, load]);

  async function setMethod(method: 'direct' | 'playit') {
    setBusy('method'); setErr(''); setNotice('');
    try {
      await api(`/servers/${id}/network`, { method: 'PATCH', body: JSON.stringify({ connectionMethod: method }) });
      setNotice(`Connection method set to ${method === 'playit' ? 'PlayIt.gg' : 'Direct'}.`);
      await load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  async function testTunnel(t: any) {
    setBusy(`test-${t.id}`); setErr('');
    try {
      const res = await api<any>(`/tunnels/${t.id}/check`, { method: 'POST' });
      setTunnelChecks((prev) => ({ ...prev, [t.id]: res }));
      setNotice(res.tunnel?.verified ? `Tunnel ${t.hostname}:${t.port} is verified and reachable.` : `Test finished: ${res.tunnel?.statusLabel ?? 'not verified'}.`);
      await load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  async function removeTunnel(t: any) {
    if (!confirm(`Remove the association for ${t.hostname}:${t.port}?\n\nThis only removes the panel link for this server. The shared PlayIt agent and other servers on the node are not changed. Delete the tunnel in your Playit dashboard to stop forwarding.`)) return;
    setBusy(`del-${t.id}`); setErr(''); setNotice('');
    try {
      const res = await api<any>(`/tunnels/${t.id}?confirm=true`, { method: 'DELETE' });
      setNotice(res.message || 'Tunnel association removed.');
      await load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  if (!data && err) {
    return <div className="space-y-3"><ErrorNote error={err} /><Link href={`/servers/${id}`} className="sp-btn sp-btn-ghost text-xs">← Back to overview</Link></div>;
  }
  if (!data) return <Spinner label="Loading server networking…" />;

  const agent = data.agent;
  const publicInfo = data.publicAddress;
  const tunnels: any[] = data.tunnels ?? [];
  const allDiagnostics = data.diagnostics ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">Server Networking</h1>
          <p className="text-sm text-muted mt-1">Local allocations stay on the node. Public Playit.gg endpoints are kept separate from the server bind address.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/servers/${id}`} className="sp-btn sp-btn-ghost text-xs">← Overview</Link>
          <button className="sp-btn sp-btn-primary" onClick={() => setWizard(true)}>⚡ Set up Playit.gg</button>
        </div>
      </div>

      <ErrorNote error={err} />
      {notice && <Notice tone="success">{notice}</Notice>}

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="sp-card p-4">
          <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Connection method</div>
          <div className="mt-2 flex rounded-xl border border-border overflow-hidden">
            <button disabled={!!busy} onClick={() => setMethod('direct')} className={`flex-1 px-3 py-2 text-xs font-bold ${data.connectionMethod === 'direct' ? 'bg-primary text-white' : 'text-muted hover:text-foreground'}`}>Direct</button>
            <button disabled={!!busy || tunnels.length === 0} title={tunnels.length === 0 ? 'Set up a Playit tunnel first' : undefined} onClick={() => setMethod('playit')} className={`flex-1 px-3 py-2 text-xs font-bold ${data.connectionMethod === 'playit' ? 'bg-primary text-white' : 'text-muted hover:text-foreground disabled:opacity-40'}`}>Playit.gg</button>
          </div>
          <div className="text-[11px] text-muted mt-2">{data.connectionMethod === 'playit' ? 'Players use the public Playit address when available.' : 'Players connect to the local allocation address.'}</div>
        </div>

        <div className="sp-card p-4">
          <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Local server address</div>
          <div className="mt-2 font-mono text-sm font-bold break-all">{data.localAddress ?? 'No allocation'}</div>
          <div className="text-[11px] text-muted mt-1">On node {data.node?.name}: <span className="font-mono">{data.hostLocalAddress ?? '—'}</span> · port {data.localPort ?? '—'}</div>
          <div className="text-[11px] text-muted mt-1">Bind address is not replaced by the public tunnel.</div>
        </div>

        <div className="sp-card p-4">
          <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Public connection address</div>
          {publicInfo ? (
            <>
              <div className="mt-2 flex items-center gap-2 flex-wrap">
                <span className="font-mono text-sm font-bold break-all">{publicInfo.address}</span>
                <CopyButton text={publicInfo.address} label="Copy" className="px-2 py-1 text-[11px]" />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Badge tone={publicInfo.verified ? 'success' : publicInfo.tunnelOnline ? 'warning' : 'danger'}>{publicInfo.statusLabel}</Badge>
                {publicInfo.verified && <Badge tone="success">server reachable</Badge>}
              </div>
              {!publicInfo.verified && <div className="text-[11px] text-warning mt-1.5">{publicInfo.lastError || 'Not verified yet. Run a test before sharing this address.'}</div>}
            </>
          ) : (
            <>
              <div className="mt-2 text-sm font-semibold text-muted">No public endpoint yet</div>
              <div className="text-[11px] text-muted mt-1">Start the Playit setup to obtain and confirm the public hostname.</div>
              <button className="sp-btn sp-btn-primary text-xs mt-2.5" onClick={() => setWizard(true)}>Set up Playit.gg</button>
            </>
          )}
        </div>

        <div className="sp-card p-4 space-y-2">
          <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Live status</div>
          <div className="flex items-center justify-between text-xs"><span className="text-muted">Playit agent</span><Badge tone={AGENT_TONE[agent?.status] ?? 'default'}>{agent?.statusLabel ?? 'Unknown'}</Badge></div>
          <div className="flex items-center justify-between text-xs"><span className="text-muted">Node {data.node?.name}</span><Badge tone={agent?.nodeOnline ? 'success' : 'danger'}>{data.node?.status}</Badge></div>
          <div className="flex items-center justify-between text-xs"><span className="text-muted">Minecraft server</span><Badge tone={data.serverState === 'running' ? 'success' : 'danger'}>{data.serverState}</Badge></div>
          <div className="flex items-center justify-between text-xs"><span className="text-muted">Local port</span><span className="font-mono">{data.localPort ?? '—'}</span></div>
        </div>
      </div>

      <Diagnostics items={allDiagnostics} />

      <div className="grid lg:grid-cols-[1.05fr_.95fr] gap-4">
        <section className="sp-card">
          <div className="flex items-start justify-between gap-3 px-5 py-3.5 border-b border-border/60">
            <div>
              <h2 className="text-sm font-bold">Server allocations</h2>
              <p className="text-xs text-muted mt-0.5">Ports assigned to this server by the node. These are local addresses; the server binds to them.</p>
            </div>
            <Badge tone="primary">{data.allocations?.length ?? 0} ports</Badge>
          </div>
          <div className="p-4 sm:p-5">
            {!data.allocations?.length ? (
              <Notice tone="warning">No allocation is assigned. An administrator must assign a port on the same node before the server or a tunnel can work.</Notice>
            ) : (
              <Table headers={['Address', 'Port', 'Role', 'Alias', '']}>
                {data.allocations.map((a: any) => (
                  <tr key={a.id}>
                    <td className="font-mono text-xs">{a.ip}</td>
                    <td className="font-mono font-bold tabular-nums">{a.port}</td>
                    <td>{a.primary || a.id === data.primaryAllocationId ? <Badge tone="primary">primary</Badge> : <Badge>extra</Badge>}</td>
                    <td className="text-muted text-xs">{a.alias || '—'}</td>
                    <td className="text-right"><CopyButton text={`${a.ip}:${a.port}`} label="Copy" /></td>
                  </tr>
                ))}
              </Table>
            )}
            <div className="mt-4">
              <Notice>
                The Playit agent forwards public traffic to the node host at <span className="font-mono">127.0.0.1:{data.localPort ?? 'port'}</span>. Extra allocations can be used for voice chat or other services, but Playit tunnels for them are not managed here.
              </Notice>
            </div>
          </div>
        </section>

        <section className="sp-card">
          <div className="flex items-start justify-between gap-3 px-5 py-3.5 border-b border-border/60">
            <div>
              <h2 className="text-sm font-bold">Playit.gg agent on node {data.node?.name}</h2>
              <p className="text-xs text-muted mt-0.5">The agent runs on the Minecraft node with host networking and a Docker restart policy.</p>
            </div>
            <Badge tone={AGENT_TONE[agent?.status] ?? 'default'}>{agent?.statusLabel ?? 'Unknown'}</Badge>
          </div>
          <div className="p-4 sm:p-5 space-y-3">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="sp-card-2 p-3">
                <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Provider</div>
                <div className="mt-1 font-semibold">Playit.gg</div>
                <div className="text-[11px] text-muted">Docker agent · host network</div>
              </div>
              <div className="sp-card-2 p-3">
                <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Last check</div>
                <div className="mt-1 font-semibold">{agent?.lastCheckAt ? fmtDate(agent.lastCheckAt) : 'Never'}</div>
                <div className="text-[11px] text-muted">tunnels loaded: {agent?.tunnelCount ?? '—'}</div>
              </div>
              <div className="sp-card-2 p-3">
                <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Provider reachability</div>
                <div className="mt-1 font-semibold">{agent?.providerReachable === false ? 'playit.gg unreachable' : agent?.providerReachable === true ? 'playit.gg:443 reachable' : 'Not checked'}</div>
              </div>
              <div className="sp-card-2 p-3">
                <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Local port check</div>
                <div className="mt-1 font-semibold">{agent?.localReachable === false ? `Port ${data.localPort} not listening` : agent?.localReachable === true ? `127.0.0.1:${data.localPort} reachable` : 'Not checked'}</div>
              </div>
            </div>
            {agent?.lastError && <Notice tone="warning">{agent.lastError}</Notice>}
            <div className="flex flex-wrap items-center gap-2">
              <button className="sp-btn sp-btn-primary text-xs" onClick={() => setWizard(true)}>Set up Playit.gg</button>
              <a className="sp-btn sp-btn-ghost text-xs" href={data.tunnelsUrl} target="_blank" rel="noreferrer">Open Playit Tunnels ↗</a>
              {isAdmin ? (
                <Link href="/admin/tunnels" className="sp-btn sp-btn-ghost text-xs">Manage agent</Link>
              ) : (
                <span className="text-[11px] text-muted">Agent installation is limited to administrators.</span>
              )}
            </div>
          </div>
        </section>
      </div>

      <section className="sp-card">
        <div className="flex items-start justify-between gap-3 px-5 py-3.5 border-b border-border/60">
          <div>
            <h2 className="text-sm font-bold">Tunnel associations</h2>
            <p className="text-xs text-muted mt-0.5">Each association is tracked separately for this server. Removing one does not disconnect other servers.</p>
          </div>
          <Badge tone="primary">{tunnels.length} linked</Badge>
        </div>
        <div className="p-4 sm:p-5 space-y-3">
          {tunnels.length === 0 ? (
            <div className="text-center py-8">
              <div className="text-3xl mb-2">⇌</div>
              <div className="text-sm font-bold">No Playit tunnel linked yet</div>
              <div className="text-xs text-muted mt-1 max-w-md mx-auto">The setup wizard checks the node agent, guides you through tunnel creation in the Playit dashboard, then tests and saves the public endpoint.</div>
              <button className="sp-btn sp-btn-primary mt-4" onClick={() => setWizard(true)}>Set up Playit.gg</button>
            </div>
          ) : (
            tunnels.map((t: any) => {
              const check = tunnelChecks[t.id];
              const shown = check?.tunnel ?? t;
              return (
                <div key={t.id} className="sp-card-2 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm font-bold break-all">{t.hostname}:{t.port}</span>
                        <Badge tone={shown.verified ? 'success' : shown.status === 'error' ? 'danger' : 'warning'}>{shown.statusLabel}</Badge>
                        {shown.verified && <Badge tone="success">verified</Badge>}
                      </div>
                      <div className="text-[11px] text-muted mt-1">
                        {t.name ? `${t.name} · ` : ''}local 127.0.0.1:{t.localPort} · {t.edition} / {t.protocol} · provider {t.provider}
                      </div>
                      <div className="text-[11px] text-muted mt-1">
                        Agent: {agent?.statusLabel ?? 'unknown'} · tunnel connected: {shown.tunnelOnline ? 'yes' : 'no'} · Minecraft reachable through tunnel: {shown.serverReachable ? 'yes' : 'no'} · last check {shown.lastCheckAt ? fmtDate(shown.lastCheckAt) : 'never'}
                      </div>
                      {shown.lastError && <div className="text-[11px] text-warning mt-1.5">{shown.lastError}</div>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <CopyButton text={`${t.hostname}:${t.port}`} label="Copy address" />
                      <button className="sp-btn sp-btn-primary text-xs" disabled={busy === `test-${t.id}`} onClick={() => testTunnel(t)}>{busy === `test-${t.id}` ? 'Testing…' : 'Test connection'}</button>
                      <button className="sp-btn sp-btn-danger text-xs" disabled={busy === `del-${t.id}`} onClick={() => removeTunnel(t)}>{busy === `del-${t.id}` ? 'Removing…' : 'Remove'}</button>
                    </div>
                  </div>
                  {check?.diagnostics && <div className="mt-3"><Diagnostics items={check.diagnostics} /></div>}
                </div>
              );
            })
          )}
        </div>
      </section>

      {wizard && (
        <PlayitWizard
          serverId={id}
          network={data}
          isAdmin={isAdmin}
          onClose={() => setWizard(false)}
          onChanged={load}
        />
      )}
    </div>
  );
}
