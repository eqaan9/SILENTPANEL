'use client';
import Link from 'next/link';
import { usePathname, useRouter, useParams } from 'next/navigation';
import { useEffect, useState, useCallback } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { StateBadge, Badge, Bar } from './ui';
import AppShell from './AppShell';

export default function PlayerShell({ children }: { children: React.ReactNode }) {
  const params = useParams();
  const id = params?.id as string;
  const path = usePathname();
  const router = useRouter();
  const { token, loading } = useAuth();
  const [server, setServer] = useState<any>(null);
  const [resources, setResources] = useState<any>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!token || !id) return;
    try {
      const s = await api(`/servers/${id}`);
      setServer(s);
      const r = await api(`/servers/${id}/resources`).catch(() => null);
      setResources(r);
    } catch (e: any) {
      setError(e.message);
    }
  }, [token, id]);

  useEffect(() => {
    if (!loading && !token) router.replace('/login');
  }, [loading, token, router]);

  useEffect(() => {
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [load]);

  async function power(action: 'start' | 'stop' | 'restart' | 'kill') {
    setBusy(action); setError('');
    try {
      const res = await api(`/servers/${id}/${action}`, { method: 'POST' });
      setServer(res);
      load();
    } catch (e: any) { setError(e.message); }
    finally { setBusy(''); }
  }

  const base = `/servers/${id}`;
  const tabs = [
    { href: `${base}/console`, label: 'Console', icon: '▸' },
    { href: `${base}/files`, label: 'File Manager', icon: '▤' },
    { href: `${base}/marketplace`, label: 'Marketplace', icon: '⌂' },
    { href: `${base}/backups`, label: 'Backups', icon: '⛁' },
    { href: `${base}/players`, label: 'Players', icon: '◉' },
    { href: `${base}/settings`, label: 'Settings', icon: '⚙' },
    { href: `${base}/network`, label: 'Network', icon: '⇄' },
    { href: `${base}/schedules`, label: 'Schedules', icon: '⏱' },
    { href: `${base}/activity`, label: 'Activity', icon: '≋' },
    { href: `${base}/ai`, label: 'AI', icon: '✦' },
  ];
  const live = resources?.live;
  const memUsed = live?.memoryUsedMb ?? resources?.latest?.memoryUsedMb ?? 0;
  const memLimit = server?.memoryMb ?? resources?.memoryMb ?? 0;
  const cpu = live?.cpuPercent ?? 0;

  return (
    <AppShell variant="player">
      <div className="sp-pixel-panel rounded-2xl border border-border p-4 sm:p-5 mb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-primary/20 border border-primary/40 grid place-items-center text-xl">⛏</div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-bold truncate">{server?.name ?? 'Server'}</h1>
                {server && <StateBadge state={server.state} />}
                {server?.suspended && <Badge tone="danger">suspended</Badge>}
              </div>
              <div className="text-xs text-muted mt-0.5">
                {server ? `${server.software} ${server.version} · Java ${server.javaVersion} · ${server.memoryMb} MB · ${server.cpuLimit} CPU` : 'Loading server…'}
                {server?.allocations?.[0] && <span> · {server.node?.publicAddress ?? ''}:{server.allocations.find((a: any) => a.id === server.primaryAllocationId)?.port ?? server.allocations[0].port}</span>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button disabled={!!busy || server?.suspended} onClick={() => power('start')} className="sp-btn sp-btn-success text-xs">▶ {busy === 'start' ? 'Starting…' : 'Start'}</button>
            <button disabled={!!busy} onClick={() => power('restart')} className="sp-btn sp-btn-ghost text-xs">↻ Restart</button>
            <button disabled={!!busy} onClick={() => power('stop')} className="sp-btn sp-btn-ghost text-xs">■ Stop</button>
            <button disabled={!!busy} onClick={() => power('kill')} className="sp-btn sp-btn-danger text-xs">Kill</button>
          </div>
        </div>
        {error && <div className="mt-3 text-xs text-danger">{error}</div>}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
          <div className="sp-card-2 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-muted">CPU</div>
            <div className="text-sm font-semibold tabular-nums">{cpu.toFixed(1)}%</div>
            <Bar value={cpu} max={Math.max(100, (server?.cpuLimit ?? 1) * 100)} />
          </div>
          <div className="sp-card-2 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-muted">Memory</div>
            <div className="text-sm font-semibold tabular-nums">{memUsed} / {memLimit} MB</div>
            <Bar value={memUsed} max={memLimit || 1} tone={memLimit && memUsed / memLimit > 0.85 ? 'danger' : 'primary'} />
          </div>
          <div className="sp-card-2 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-muted">Disk</div>
            <div className="text-sm font-semibold tabular-nums">{live?.diskUsedMb ?? 0} / {server?.diskMb ?? 0} MB</div>
            <Bar value={live?.diskUsedMb ?? 0} max={server?.diskMb ?? 1} tone="accent" />
          </div>
          <div className="sp-card-2 px-3 py-2">
            <div className="text-[10px] uppercase tracking-wider text-muted">Node</div>
            <div className="text-sm font-semibold truncate">{server?.node?.name ?? '—'}</div>
            <div className="text-[10px] text-muted truncate">{server?.node?.status ?? ''}</div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto border-b border-border mb-4">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href} className={`px-3 py-2.5 text-[13px] font-medium whitespace-nowrap border-b-2 -mb-px ${path === t.href ? 'border-primary text-foreground' : 'border-transparent text-muted hover:text-foreground'}`}>
            <span className="mr-1.5 opacity-80">{t.icon}</span>{t.label}
          </Link>
        ))}
      </div>
      {children}
    </AppShell>
  );
}
