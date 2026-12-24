'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AppShell, { useRequireAuth } from '@/components/AppShell';
import { Stat, Card, StateBadge, Empty, Spinner, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';

export default function DashboardPage() {
  const { token, user, loading } = useRequireAuth();
  const [servers, setServers] = useState<any[] | null>(null);
  const [themes, setThemes] = useState<any[]>([]);

  useEffect(() => {
    if (!token) return;
    api<any[]>('/servers').then(setServers).catch(() => setServers([]));
    api<any[]>('/themes').then(setThemes).catch(() => {});
  }, [token]);

  if (loading || !user) return null;
  const running = (servers ?? []).filter((s) => s.state === 'running').length;
  const suspended = (servers ?? []).filter((s) => s.suspended).length;

  return (
    <AppShell variant="player">
      <PageHeader
        title={`Welcome back, ${user.username}`}
        subtitle="Overview of your Minecraft servers and hosting resources."
        actions={<Link href="/servers/new" className="sp-btn sp-btn-primary">+ New server</Link>}
      />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <Stat label="Total servers" value={servers?.length ?? '—'} hint="Owned or shared with you" />
        <Stat label="Running" value={running} tone="success" hint="Confirmed by nodes" />
        <Stat label="Offline" value={(servers?.length ?? 0) - running} hint={suspended ? `${suspended} suspended` : 'Ready to start'} />
        <Stat label="Themes available" value={themes.length || '—'} tone="accent" hint="Customize your panel" />
      </div>

      <Card title="Your servers" subtitle="Live state from the node agents" action={<Link href="/servers" className="text-xs sp-link">View all</Link>}>
        {servers === null ? <Spinner /> : servers.length === 0 ? (
          <Empty title="No servers yet" hint="Create your first Minecraft server. Choose Paper, Fabric or Forge and pick a node." icon="⛏">
            <Link href="/servers/new" className="sp-btn sp-btn-primary">Create server</Link>
          </Empty>
        ) : (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {servers.slice(0, 6).map((s) => (
              <Link key={s.id} href={`/servers/${s.id}/console`} className="sp-card-2 p-3.5 hover:border-primary/50 transition-colors">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="font-semibold text-sm truncate">{s.name}</div>
                  <StateBadge state={s.state} />
                </div>
                <div className="text-[11px] text-muted">{s.software} {s.version} · {s.memoryMb} MB · {s.node?.name ?? 'node'}</div>
                <div className="mt-3 flex items-center gap-2 text-[11px] text-muted">
                  <span className="sp-badge">{s.allocations?.find((a: any) => a.id === s.primaryAllocationId)?.port ?? s.allocations?.[0]?.port ?? 'no port'}</span>
                  {s.suspended && <span className="sp-badge sp-badge-danger">suspended</span>}
                </div>
              </Link>
            ))}
          </div>
        )}
      </Card>
    </AppShell>
  );
}
