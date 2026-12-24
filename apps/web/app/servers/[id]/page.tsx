'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api, fmtDate, timeAgo } from '@/lib/api';
import { Badge, CopyButton, Diagnostics, Notice, Ring, Spinner, StateBadge } from '@/components/ui';

export default function ServerOverview() {
  const params = useParams();
  const id = params?.id as string;
  const [server, setServer] = useState<any>(null);
  const [resources, setResources] = useState<any>(null);
  const [network, setNetwork] = useState<any>(null);
  const [players, setPlayers] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const s = await api<any>(`/servers/${id}`);
      setServer(s);
      const [r, p] = await Promise.all([
        api<any>(`/servers/${id}/resources`).catch(() => null),
        api<any>(`/servers/${id}/players`).catch(() => null),
      ]);
      setResources(r);
      setPlayers(p);
      const n = await api<any>(`/servers/${id}/network`).catch(() => null);
      setNetwork(n);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  if (loading && !server) return <Spinner label="Loading server overview…" />;
  if (!server) return <Notice tone="danger">Could not load this server.</Notice>;

  const live = resources?.live;
  const cpu = Number(live?.cpuPercent ?? resources?.latest?.cpuPercent ?? 0);
  const memUsed = Number(live?.memoryUsedMb ?? resources?.latest?.memoryUsedMb ?? 0);
  const memLimit = Number(server.memoryMb ?? 0);
  const diskUsed = Number(live?.diskUsedMb ?? resources?.latest?.diskUsedMb ?? 0);
  const diskLimit = Number(server.diskMb ?? 0);
  const publicInfo = network?.publicAddress;
  const agent = network?.agent;
  const tunnel = network?.tunnels?.find((t: any) => t.id === publicInfo?.tunnelId) ?? network?.tunnels?.[0] ?? null;
  const primary = network?.allocations?.find((a: any) => a.id === network.primaryAllocationId) ?? network?.allocations?.[0];
  const direct = network?.localAddress ?? (primary ? `${primary.ip ?? network?.node?.publicAddress ?? ''}:${primary.port}` : null);
  const publicAddress = publicInfo?.address ?? null;
  const tunnelVerified = Boolean(publicInfo?.verified);
  const tunnelConnected = Boolean(publicInfo?.tunnelOnline);
  const serverRunning = server.state === 'running';
  const playerText = serverRunning && players ? `${players.online ?? 0} / ${players.max || '?'}` : serverRunning ? '—' : 'Server offline';

  return (
    <div className="space-y-4">
      <div className="grid lg:grid-cols-[1.15fr_.85fr] gap-4">
        <section className="sp-card overflow-hidden border-primary/25">
          <div className="sp-surface-glow px-5 py-4 border-b border-border/60 flex items-start justify-between gap-3">
            <div>
              <div className="text-[10px] uppercase tracking-[0.16em] text-muted font-extrabold">Join Server</div>
              <h2 className="text-lg font-extrabold tracking-tight mt-1">Connect to {server.name}</h2>
              <p className="text-xs text-muted mt-0.5">Public address from Playit.gg for players outside the node network.</p>
            </div>
            <Badge tone={tunnelVerified ? 'success' : publicAddress ? 'warning' : 'default'}>{tunnelVerified ? 'ready' : publicAddress ? 'unverified' : 'not set up'}</Badge>
          </div>
          <div className="p-5 space-y-4">
            {publicAddress ? (
              <>
                <div className="rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/15 via-surface2/60 to-transparent p-4">
                  <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Public hostname and port</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-3">
                    <span className="text-xl sm:text-2xl font-extrabold font-mono break-all">{publicAddress}</span>
                    <CopyButton text={publicAddress} label="Copy address" />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge tone={agent?.status === 'online' ? 'success' : agent?.status === 'connecting' ? 'warning' : 'danger'}>Playit agent: {agent?.statusLabel ?? 'unknown'}</Badge>
                    <Badge tone={tunnelVerified ? 'success' : tunnelConnected ? 'warning' : 'danger'}>
                      Tunnel: {tunnelVerified ? 'online & verified' : tunnelConnected ? 'agent connected, not verified' : 'not online'}
                    </Badge>
                    <Badge tone={serverRunning ? 'success' : 'danger'}>Minecraft: {server.state}</Badge>
                  </div>
                  {!tunnelVerified && (
                    <div className="mt-3">
                      <Notice tone="warning">
                        {tunnel?.lastError || publicInfo?.lastError || 'This address is saved but not verified end-to-end yet. Test it in Networking before you share it.'}
                      </Notice>
                    </div>
                  )}
                  {tunnelVerified && (
                    <div className="mt-3">
                      <Notice tone="success">The node agent reached the Minecraft server through the public Playit address. Players can join with {publicAddress}.</Notice>
                    </div>
                  )}
                </div>
                {!serverRunning && (
                  <Notice tone="warning">The Playit agent can be online while the Minecraft server is stopped. Start the server before testing or joining.</Notice>
                )}
              </>
            ) : (
              <div className="rounded-2xl border border-dashed border-border p-5 text-center">
                <div className="text-3xl mb-2">⇌</div>
                <div className="text-sm font-bold">No public address yet</div>
                <div className="text-xs text-muted mt-1 max-w-md mx-auto">
                  This server has a local allocation{direct ? <> at <span className="font-mono text-foreground/80">{direct}</span></> : ''}. Set up Playit.gg to give players a public address without port forwarding or a public IPv4 on the node.
                </div>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <Link href={`/servers/${id}/network`} className="sp-btn sp-btn-primary">Set up Playit.gg</Link>
                  {direct && <CopyButton text={direct} label="Copy local address" />}
                </div>
              </div>
            )}

            <div className="grid sm:grid-cols-3 gap-2 text-xs">
              <div className="sp-card-2 p-3">
                <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Minecraft status</div>
                <div className="mt-1 flex items-center gap-2 font-semibold"><StateBadge state={server.state} /><span className="text-muted font-normal">{players ? playerText : '—'}</span></div>
                {players?.players?.length > 0 && <div className="text-[11px] text-muted mt-1 truncate">{players.players.slice(0, 4).join(', ')}</div>}
              </div>
              <div className="sp-card-2 p-3">
                <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Local allocation</div>
                <div className="mt-1 font-mono font-semibold break-all">{direct || 'No allocation'}</div>
                <div className="text-[11px] text-muted mt-1">Bind address stays local to the node</div>
              </div>
              <div className="sp-card-2 p-3">
                <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Networking</div>
                <div className="mt-1 font-semibold capitalize">{network?.connectionMethod === 'playit' ? 'PlayIt.gg' : 'Direct'}</div>
                <Link href={`/servers/${id}/network`} className="sp-link text-[11px] inline-block mt-1">Open networking settings →</Link>
              </div>
            </div>

            {!tunnelVerified && publicAddress && network?.diagnostics?.length > 0 && <Diagnostics items={network.diagnostics} />}
          </div>
        </section>

        <div className="space-y-4">
          <section className="sp-card">
            <div className="px-5 py-3.5 border-b border-border/60 flex items-center justify-between">
              <h2 className="text-sm font-bold">Resources</h2>
              <span className="text-[11px] text-muted">{live ? 'Live from node agent' : 'Latest recorded metrics'}</span>
            </div>
            <div className="p-4 grid grid-cols-3 gap-2">
              <Ring value={cpu} label="CPU" sublabel="load" color="var(--primary)" size={92} />
              <Ring value={memLimit > 0 ? (memUsed / memLimit) * 100 : 0} label="Memory" sublabel={`${memUsed}/${memLimit} MB`} color="var(--accent)" size={92} />
              <Ring value={diskLimit > 0 ? (diskUsed / diskLimit) * 100 : 0} label="Disk" sublabel={`${diskUsed}/${diskLimit} MB`} color="#fbbf24" size={92} />
            </div>
            <div className="px-5 pb-4 grid grid-cols-2 gap-2 text-xs">
              <div className="sp-card-2 p-3">
                <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Players</div>
                <div className="mt-1 font-extrabold tabular-nums text-base">{playerText}</div>
              </div>
              <div className="sp-card-2 p-3">
                <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Last state change</div>
                <div className="mt-1 font-semibold">{server.lastStateChange ? timeAgo(server.lastStateChange) : '—'}</div>
                <div className="text-[10px] text-muted">{server.lastStateChange ? fmtDate(server.lastStateChange) : ''}</div>
              </div>
            </div>
          </section>

          <section className="sp-card">
            <div className="px-5 py-3.5 border-b border-border/60"><h2 className="text-sm font-bold">Quick actions</h2></div>
            <div className="p-4 grid grid-cols-2 gap-2">
              {[
                [`/servers/${id}/console`, '▸', 'Console', 'Live logs and commands'],
                [`/servers/${id}/files`, '▤', 'Files', 'Edit server files'],
                [`/servers/${id}/backups`, '⛁', 'Backups', 'Create and restore'],
                [`/servers/${id}/marketplace`, '⌂', 'Marketplace', 'Plugins and mods'],
                [`/servers/${id}/players`, '◉', 'Players', 'Kick, op, whitelist'],
                [`/servers/${id}/settings`, '⚙', 'Settings', 'Server properties'],
              ].map(([href, icon, title, hint]) => (
                <Link key={href} href={href} className="sp-card-2 p-3 flex items-start gap-2.5 hover:border-primary/45 transition-colors">
                  <span className="sp-icon-tile text-sm w-8 h-8 rounded-lg">{icon}</span>
                  <span>
                    <span className="block text-xs font-bold">{title}</span>
                    <span className="block text-[10px] text-muted mt-0.5">{hint}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>

      <section className="sp-card">
        <div className="px-5 py-3.5 border-b border-border/60"><h2 className="text-sm font-bold">Server details</h2></div>
        <div className="p-4 sm:p-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div><div className="text-[10px] uppercase tracking-wider text-muted font-bold">Software</div><div className="mt-1 font-semibold capitalize">{server.software} {server.version}</div></div>
          <div><div className="text-[10px] uppercase tracking-wider text-muted font-bold">Node</div><div className="mt-1 font-semibold">{server.node?.name ?? '—'}</div><div className="text-[11px] text-muted">{server.node?.location || server.node?.publicAddress}</div></div>
          <div><div className="text-[10px] uppercase tracking-wider text-muted font-bold">Limits</div><div className="mt-1 font-semibold">{server.memoryMb} MB RAM · {server.cpuLimit} CPU · {server.diskMb} MB disk</div></div>
          <div><div className="text-[10px] uppercase tracking-wider text-muted font-bold">Created</div><div className="mt-1 font-semibold">{fmtDate(server.createdAt)}</div></div>
        </div>
      </section>
    </div>
  );
}
