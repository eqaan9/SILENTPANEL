'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AppShell, { useRequireAuth } from '@/components/AppShell';
import { Card, Empty, PageHeader, Spinner, StateBadge, Table, Badge } from '@/components/ui';
import { api } from '@/lib/api';

export default function ServersPage() {
  const { token, loading } = useRequireAuth();
  const [servers, setServers] = useState<any[] | null>(null);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    if (!token) return;
    api<any[]>('/servers').then(setServers).catch(() => setServers([]));
  }, [token]);

  if (loading) return null;
  const list = (servers ?? []).filter((s) => !filter || s.state === filter || s.name.toLowerCase().includes(filter.toLowerCase()));

  return (
    <AppShell variant="player">
      <PageHeader title="My Servers" subtitle="Every server you own or can access as a subuser." actions={<Link href="/servers/new" className="sp-btn sp-btn-primary">+ Create server</Link>} />
      <Card>
        <div className="flex flex-wrap gap-2 mb-4">
          <input className="sp-input max-w-xs" placeholder="Filter by name or state…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        {servers === null ? <Spinner /> : list.length === 0 ? (
          <Empty title="No servers found" hint="Create a server to get started." icon="⛏" />
        ) : (
          <Table headers={['Server', 'Software', 'State', 'Resources', 'Port', '']}>
            {list.map((s) => (
              <tr key={s.id}>
                <td>
                  <Link href={`/servers/${s.id}/console`} className="font-semibold hover:text-accent">{s.name}</Link>
                  <div className="text-[11px] text-muted">{s.node?.name ?? s.nodeId}</div>
                </td>
                <td className="capitalize">{s.software} {s.version}</td>
                <td><StateBadge state={s.state} />{s.suspended && <span className="ml-1"><Badge tone="danger">suspended</Badge></span>}</td>
                <td className="text-muted">{s.memoryMb} MB · {s.cpuLimit} CPU · {s.diskMb} MB</td>
                <td className="tabular-nums">{s.allocations?.find((a: any) => a.id === s.primaryAllocationId)?.port ?? s.allocations?.[0]?.port ?? '—'}</td>
                <td className="text-right whitespace-nowrap">
                  <Link href={`/servers/${s.id}/console`} className="sp-btn sp-btn-ghost text-xs px-2 py-1">Console</Link>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </AppShell>
  );
}
