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
    { href: base, label: 'Overview', icon: '▦' },
    { href: `${base}/console`, label: 'Console', icon: '▸' },
    { href: `${base}/files`, label: 'Files', icon: '▤' },
    { href: `${base}/marketplace`, label: 'Marketplace', icon: '⌂' },
    { href: `${base}/backups`, label: 'Backups', icon: '⛁' },
    { href: `${base}/players`, label: 'Players', icon: '◉' },
    { href: `${base}/network`, label: 'Networking', icon: '⇄' },
    { href: `${base}/settings`, label: 'Settings', icon: '⚙' },
    { href: `${base}/schedules`, label: 'Schedules', icon: '⏱' },
    { href: `${base}/ai`, label: 'AI Assistant', icon: '✦' },
    { href: `${base}/activity`, label: 'Activity', icon: '≋' },
  ];
  const live = resources?.live;
  const memUsed = live?.memoryUsedMb ?? resources?.latest?.memoryUsedMb ?? 0;
  const memLimit = server?.memoryMb ?? resources?.memoryMb ?? 0;
  const cpu = live?.cpuPercent ?? 0;
  const diskUsed = live?.diskUsedMb ?? resources?.latest?.diskUsedMb ?? 0;
  const diskLimit = server?.diskMb ?? 0;
  const primary = server?.allocations?.find((a: any) => a.id === server.primaryAllocationId) ?? server?.allocations?.[0];
  const localAddress = server && primary ? `${primary.ip ?? server.node?.publicAddress ?? ''}:${primary.port}` : null;

  return (
    <AppShell variant="player">
      <div className="sp-banner rounded-2xl p-4 sm:p-5 mb-4 relative overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-primary via-fuchsia-600 to-amber-500 grid place-items-center text-2xl sm:text-3xl shadow-[0_18px_38px_-18px_var(--primary)] border border-white/15">⛏</div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight truncate">{server?.name ?? 'Server'}</h1>
                {server && <StateBadge state={server.state} />}
                {server?.suspended && <Badge tone="danger">suspended</Badge>}
              </div>
              <div className="text-xs text-muted mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
                <span>{server ? `${server.software} ${server.version}` : 'Loading server…'}</span>
                {server && <span>· Java {server.javaVersion}</span>}
                {server && <span>· {server.memoryMb} MB · {server.cpuLimit} CPU</span>}
                {localAddress && <span>· Local <span className="font-mono text-foreground/80">{localAddress}</span></span>}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button disabled={!!busy || server?.suspended} onClick={() => power('start')} className="sp-btn sp-btn-success text-xs">▶ {busy === 'start' ? 'Starting…' : 'Start'}</button>
            <button disabled={!!busy} onClick={() => power('stop')} className="sp-btn sp-btn-danger text-xs">■ Stop</button>
            <button disabled={!!busy} onClick={() => power('restart')} className="sp-btn sp-btn-primary text-xs">↻ Restart</button>
            <button disabled={!!busy} onClick={() => power('kill')} className="sp-btn sp-btn-warning text-xs">⚡ Kill</button>
          </div>
        </div>
        {error && <div className="mt-3 text-xs text-danger bg-danger/10 border border-danger/30 rounded-lg px-3 py-2">{error}</div>}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          <div className="rounded-xl bg-black/40 border border-white/10 backdrop-blur px-3.5 py-2.5">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-muted font-bold"><span>CPU</span><span className="text-accent">live</span></div>
            <div className="text-sm font-extrabold tabular-nums mt-1">{cpu.toFixed(1)}%</div>
            <Bar value={cpu} max={Math.max(100, (server?.cpuLimit ?? 1) * 100)} />
          </div>
          <div className="rounded-xl bg-black/40 border border-white/10 backdrop-blur px-3.5 py-2.5">
            <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Memory</div>
            <div className="text-sm font-extrabold tabular-nums mt-1">{memUsed} / {memLimit} MB</div>
            <Bar value={memUsed} max={memLimit || 1} tone={memLimit && memUsed / memLimit > 0.85 ? 'danger' : 'primary'} />
          </div>
          <div className="rounded-xl bg-black/40 border border-white/10 backdrop-blur px-3.5 py-2.5">
            <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Disk</div>
            <div className="text-sm font-extrabold tabular-nums mt-1">{diskUsed} / {diskLimit} MB</div>
            <Bar value={diskUsed} max={diskLimit || 1} tone="accent" />
          </div>
          <div className="rounded-xl bg-black/40 border border-white/10 backdrop-blur px-3.5 py-2.5">
            <div className="text-[10px] uppercase tracking-wider text-muted font-bold">Node</div>
            <div className="text-sm font-extrabold truncate mt-1">{server?.node?.name ?? '—'}</div>
            <div className="text-[10px] text-muted truncate">{server?.node?.status ?? ''}</div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto border-b border-border/70 mb-4">
        {tabs.map((t) => {
          const active = t.href === base ? path === base : path === t.href || path.startsWith(`${t.href}/`);
          return (
            <Link key={t.href} href={t.href} className={`sp-tab ${active ? 'sp-tab-active' : ''}`}>
              <span className="mr-1.5 opacity-75">{t.icon}</span>{t.label}
            </Link>
          );
        })}
      </div>
      {children}
    </AppShell>
  );
}
