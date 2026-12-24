'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { Card, PageHeader, Stat, StateBadge, Table, Badge, Spinner, Empty } from '@/components/ui';
import { api, timeAgo } from '@/lib/api';

export default function AdminDashboard() {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api<any>('/admin/overview').then(setData).catch((e) => setErr(e.message));
    const t = setInterval(() => api<any>('/admin/overview').then(setData).catch(() => {}), 15000);
    return () => clearInterval(t);
  }, []);

  return (
    <AdminPage>
      <PageHeader title="Admin Dashboard" subtitle="Live platform overview from the database and node heartbeats." actions={<Link href="/admin/servers/new" className="sp-btn sp-btn-primary">+ Create server</Link>} />
      {err && <div className="text-sm text-danger mb-3">{err}</div>}
      {!data ? <Spinner /> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            <Stat label="Users" value={data.users} hint={`${data.pendingInvitations} pending invitations`} />
            <Stat label="Servers" value={data.servers} hint={`${data.runningServers} running`} tone="accent" />
            <Stat label="Nodes" value={`${data.onlineNodes}/${data.nodes}`} tone={data.nodes && data.onlineNodes === data.nodes ? 'success' : 'warning'} hint={`${data.offlineNodes} offline`} />
            <Stat label="Allocations" value={data.allocations} hint={`${data.backups} backups · ${data.auditCount} audit events`} />
          </div>
          <div className="grid lg:grid-cols-3 gap-4 mb-4">
            <Card title="Servers by state" className="lg:col-span-1">
              {data.serversByState?.length ? (
                <div className="space-y-2.5">
                  {data.serversByState.map((s: any) => (
                    <div key={s.state} className="flex items-center justify-between text-sm">
                      <StateBadge state={s.state} />
                      <span className="font-semibold tabular-nums">{s.count}</span>
                    </div>
                  ))}
                </div>
              ) : <Empty title="No servers" icon="▣" />}
            </Card>
            <Card title="Recent servers" className="lg:col-span-2" action={<Link href="/admin/servers" className="text-xs sp-link">All servers</Link>}>
              {data.recentServers?.length ? (
                <Table headers={['Server', 'Owner', 'Node', 'State', 'Created']}>
                  {data.recentServers.map((s: any) => (
                    <tr key={s.id}>
                      <td><Link href={`/servers/${s.id}/console`} className="font-medium hover:text-accent">{s.name}</Link></td>
                      <td className="text-muted">{s.owner?.username}</td>
                      <td className="text-muted">{s.node?.name}</td>
                      <td><StateBadge state={s.state} /></td>
                      <td className="text-muted text-xs">{timeAgo(s.createdAt)}</td>
                    </tr>
                  ))}
                </Table>
              ) : <Empty title="No servers yet" icon="▣" />}
            </Card>
          </div>
          <div className="grid lg:grid-cols-2 gap-4">
            <Card title="Recent activity" action={<Link href="/admin/activity" className="text-xs sp-link">View all</Link>}>
              {data.recentActivity?.length ? (
                <div className="space-y-2">
                  {data.recentActivity.map((a: any) => (
                    <div key={a.id} className="flex items-start justify-between gap-2 text-xs py-1.5 border-b border-border/50 last:border-0">
                      <div><span className="font-medium">{a.action}</span> <span className="text-muted">on {a.resource}</span>{a.user?.username ? <span className="text-muted"> by {a.user.username}</span> : null}</div>
                      <span className="text-muted shrink-0">{timeAgo(a.createdAt)}</span>
                    </div>
                  ))}
                </div>
              ) : <Empty title="No activity" icon="≋" />}
            </Card>
            <Card title="Quick actions">
              <div className="grid sm:grid-cols-2 gap-2">
                {[
                  ['/admin/nodes', 'Enroll a node', 'Add compute capacity'],
                  ['/admin/allocations', 'Add allocations', 'Create ports for servers'],
                  ['/admin/users', 'Manage users', 'Roles, suspensions, passwords'],
                  ['/admin/settings', 'General settings', 'Registration and defaults'],
                  ['/admin/monitoring', 'Node monitoring', 'CPU, RAM, disk history'],
                  ['/admin/audit-logs', 'Audit logs', 'Review admin actions'],
                ].map(([href, title, hint]) => (
                  <Link key={href} href={href} className="sp-card-2 p-3 hover:border-primary/50">
                    <div className="text-sm font-semibold">{title}</div>
                    <div className="text-[11px] text-muted mt-0.5">{hint}</div>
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
