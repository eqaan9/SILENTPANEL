'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { AreaChart, Badge, Card, Empty, PageHeader, Ring, Spinner, Stat, StateBadge, Table } from '@/components/ui';
import { api, fmtBytes, timeAgo } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function AdminDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api<any>('/admin/overview').then(setData).catch((e) => setErr(e.message));
    const t = setInterval(() => api<any>('/admin/overview').then(setData).catch(() => {}), 15000);
    return () => clearInterval(t);
  }, []);

  const states: any[] = data?.serversByState ?? [];
  const countState = (names: string[]) => states.filter((s) => names.includes(s.state)).reduce((a, s) => a + s.count, 0);
  const offlineIssues = countState(['offline', 'crashed', 'error']);
  const ru = data?.resourceUsage ?? {};
  const net = data?.networkTraffic ?? {};
  const sys = data?.systemStatus ?? {};
  const series: number[] = (net.series ?? []).map((p: any) => Number(p.rx || 0) + Number(p.tx || 0));
  const healthy = sys.database === 'ok' && !sys.maintenance && (sys.nodesTotal === 0 || sys.nodesOnline === sys.nodesTotal);

  return (
    <AdminPage>
      <PageHeader
        title="Dashboard"
        subtitle={`Welcome back, ${user?.username ?? 'Admin'}. Live platform overview from the database and node heartbeats.`}
        actions={<Link href="/admin/servers/new" className="sp-btn sp-btn-primary">+ Create Server</Link>}
      />
      {err && <div className="text-sm text-danger mb-3">{err}</div>}
      {!data ? <Spinner /> : (
        <>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mb-4">
            <Stat label="Total Servers" value={data.servers} hint={`${data.pendingInvitations} pending invitations`} icon="▣" />
            <Stat label="Running" value={data.runningServers} hint="Servers currently in running state" tone="success" icon="▶" />
            <Stat label="Offline / Issues" value={offlineIssues} hint={`${data.servers - data.runningServers - offlineIssues} in other states`} tone={offlineIssues > 0 ? 'danger' : 'success'} icon="!" />
            <Stat label="Total Users" value={data.users} hint={`${data.allocations} allocations · ${data.backups} backups`} tone="accent" icon="◉" />
          </div>

          <div className="grid lg:grid-cols-3 gap-4 mb-4">
            <Card title="Resources Usage" subtitle="Latest metrics from node heartbeats">
              {ru.nodesWithMetrics > 0 ? (
                <div className="grid grid-cols-3 gap-2 py-1">
                  <Ring value={ru.cpuPercent ?? 0} label="CPU" sublabel="avg load" color="var(--primary)" size={104} />
                  <Ring value={ru.memoryPercent ?? 0} label="RAM" sublabel={`${ru.memoryUsedMb ?? 0}/${ru.memoryTotalMb ?? 0} MB`} color="var(--accent)" size={104} />
                  <Ring value={ru.diskPercent ?? 0} label="Disk" sublabel={`${ru.diskUsedGb ?? 0}/${ru.diskTotalGb ?? 0} GB`} color="#fbbf24" size={104} />
                </div>
              ) : (
                <Empty title="No node metrics yet" hint="Metrics appear after a node agent sends its first heartbeat." icon="◔" />
              )}
              <div className="mt-3 flex items-center justify-between text-[11px] text-muted">
                <span>{ru.nodesWithMetrics ?? 0} node(s) reporting</span>
                <Link href="/admin/monitoring" className="sp-link">Monitoring →</Link>
              </div>
            </Card>

            <Card
              title="Network Traffic"
              subtitle="Totals across reporting nodes"
              action={
                <div className="text-right text-[11px]">
                  <div className="text-accent font-bold">↓ {fmtBytes(net.rxBytes ?? 0)}</div>
                  <div className="text-[color-mix(in_srgb,var(--primary)_55%,white)] font-bold">↑ {fmtBytes(net.txBytes ?? 0)}</div>
                </div>
              }
            >
              <AreaChart points={series} height={124} color="var(--accent)" />
              <div className="mt-2 text-[11px] text-muted">Latest cumulative node counters over the last {series.length} heartbeat samples.</div>
            </Card>

            <Card
              title="System Status"
              subtitle="Database, nodes and maintenance"
              action={<Badge tone={healthy ? 'success' : 'warning'}>{healthy ? 'Healthy' : 'Degraded'}</Badge>}
            >
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2"><span className="text-muted">Database</span><Badge tone={sys.database === 'ok' ? 'success' : 'danger'}>{sys.database === 'ok' ? 'Connected' : 'Error'}</Badge></div>
                <div className="flex items-center justify-between gap-2"><span className="text-muted">Nodes online</span><span className="font-bold tabular-nums">{sys.nodesOnline ?? 0} / {sys.nodesTotal ?? 0}</span></div>
                <div className="flex items-center justify-between gap-2"><span className="text-muted">Maintenance</span><span className="font-bold tabular-nums">{sys.maintenance ?? 0}</span></div>
                <div className="flex items-center justify-between gap-2"><span className="text-muted">Pending invitations</span><span className="font-bold tabular-nums">{data.pendingInvitations}</span></div>
                <div className="flex items-center justify-between gap-2"><span className="text-muted">Audit events</span><span className="font-bold tabular-nums">{data.auditCount}</span></div>
              </div>
              <div className="mt-3 pt-3 border-t border-border/50 flex flex-wrap gap-2">
                <Link href="/admin/health" className="sp-btn sp-btn-ghost text-xs">System Health</Link>
                <Link href="/admin/tunnels" className="sp-btn sp-btn-ghost text-xs">Playit Tunnels</Link>
              </div>
            </Card>
          </div>

          <div className="grid lg:grid-cols-3 gap-4 mb-4">
            <Card title="Recent Servers" className="lg:col-span-2" action={<Link href="/admin/servers" className="text-xs sp-link">All servers →</Link>}>
              {data.recentServers?.length ? (
                <Table headers={['Server', 'Owner', 'Node', 'State', 'Created']}>
                  {data.recentServers.map((s: any) => (
                    <tr key={s.id}>
                      <td><Link href={`/servers/${s.id}`} className="font-semibold hover:text-accent">{s.name}</Link></td>
                      <td className="text-muted">{s.owner?.username}</td>
                      <td className="text-muted">{s.node?.name}</td>
                      <td><StateBadge state={s.state} /></td>
                      <td className="text-muted text-xs">{timeAgo(s.createdAt)}</td>
                    </tr>
                  ))}
                </Table>
              ) : <Empty title="No servers yet" hint="Create a server to get started." icon="▣"><Link href="/admin/servers/new" className="sp-btn sp-btn-primary">+ Create Server</Link></Empty>}
            </Card>

            <Card title="Servers by State">
              {states.length ? (
                <div className="space-y-2">
                  {states.map((s: any) => (
                    <div key={s.state} className="flex items-center justify-between gap-2">
                      <StateBadge state={s.state} />
                      <div className="flex-1 h-1.5 rounded-full bg-surface2 overflow-hidden"><div className="h-full bg-primary" style={{ width: `${data.servers ? Math.min(100, (s.count / data.servers) * 100) : 0}%` }} /></div>
                      <span className="font-bold tabular-nums text-sm w-8 text-right">{s.count}</span>
                    </div>
                  ))}
                </div>
              ) : <Empty title="No servers" icon="▣" />}
            </Card>
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <Card title="Recent Activity" action={<Link href="/admin/activity" className="text-xs sp-link">View all →</Link>}>
              {data.recentActivity?.length ? (
                <div className="space-y-2">
                  {data.recentActivity.map((a: any) => (
                    <div key={a.id} className="flex items-start justify-between gap-2 text-xs py-2 border-b border-border/40 last:border-0">
                      <div className="flex items-start gap-2 min-w-0">
                        <span className="w-6 h-6 rounded-lg bg-success/15 border border-success/30 text-success grid place-items-center text-[10px] shrink-0">✓</span>
                        <div className="min-w-0">
                          <span className="font-semibold">{a.action}</span> <span className="text-muted">on {a.resource}</span>
                          {a.user?.username ? <span className="text-muted"> by {a.user.username}</span> : null}
                        </div>
                      </div>
                      <span className="text-muted shrink-0">{timeAgo(a.createdAt)}</span>
                    </div>
                  ))}
                </div>
              ) : <Empty title="No activity" icon="≋" />}
            </Card>

            <Card title="Quick Actions">
              <div className="grid sm:grid-cols-2 gap-2">
                {[
                  ['/admin/nodes', '▤', 'Nodes', 'Enroll compute capacity'],
                  ['/admin/allocations', '⇄', 'Allocations', 'Create server ports'],
                  ['/admin/tunnels', '⇌', 'Tunnels', 'Playit agents and endpoints'],
                  ['/admin/users', '◉', 'Users', 'Roles, suspensions, passwords'],
                  ['/admin/servers/new', '+', 'Create server', 'Deploy on an online node'],
                  ['/admin/audit-logs', '☰', 'Audit logs', 'Review admin actions'],
                ].map(([href, icon, title, hint]) => (
                  <Link key={href} href={href} className="sp-card-2 p-3 hover:border-primary/50 flex items-start gap-2.5">
                    <span className="sp-icon-tile text-sm w-8 h-8 rounded-lg">{icon}</span>
                    <span>
                      <span className="block text-sm font-bold">{title}</span>
                      <span className="block text-[11px] text-muted mt-0.5">{hint}</span>
                    </span>
                  </Link>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}
    </AdminPage>
  );
}
