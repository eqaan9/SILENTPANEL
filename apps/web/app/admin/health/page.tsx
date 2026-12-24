'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, ErrorNote, Notice, PageHeader, Stat, Spinner, Table, StateBadge } from '@/components/ui';
import { api, timeAgo } from '@/lib/api';

export default function AdminHealthPage() {
  const [health, setHealth] = useState<any>(null);
  const [mon, setMon] = useState<any>(null);
  const [err, setErr] = useState('');

  const load = () => {
    setErr('');
    api<any>('/admin/system/health').then(setHealth).catch((e) => setErr(e.message));
    api<any>('/admin/monitoring').then(setMon).catch(() => {});
  };
  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []);

  return (
    <AdminPage>
      <PageHeader title="System Health" subtitle="API process, database connectivity and node heartbeat status." actions={<button className="sp-btn sp-btn-ghost" onClick={load}>Refresh</button>} />
      <ErrorNote error={err} />
      {!health ? <Spinner /> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            <Stat label="Platform status" value={<span className="capitalize">{health.status}</span>} tone={health.status === 'ok' ? 'success' : 'danger'} />
            <Stat label="API uptime" value={`${Math.floor(health.uptimeSeconds / 3600)}h ${Math.floor((health.uptimeSeconds % 3600) / 60)}m`} hint={`Node ${health.nodeVersion}`} />
            <Stat label="API memory" value={`${health.memoryMb} MB`} hint="Resident set size" />
            <Stat label="Database" value={health.database?.ok ? 'Connected' : 'Unreachable'} tone={health.database?.ok ? 'success' : 'danger'} hint={`${health.nodes.online}/${health.nodes.total} nodes online`} />
          </div>
          <Card title="Node heartbeats" subtitle="A node is online when it sent a heartbeat in the last 2 minutes.">
            {!mon ? <Spinner /> : mon.nodes.length === 0 ? <Notice tone="warning">No nodes enrolled. Enroll a node from the Nodes page.</Notice> : (
              <Table headers={['Node', 'Status', 'Last heartbeat', 'Servers', 'Latest metric']}>
                {mon.nodes.map((n: any) => (
                  <tr key={n.id}>
                    <td className="font-medium">{n.name}</td>
                    <td><span className={`sp-badge ${n.status === 'online' ? 'sp-badge-success' : n.status === 'maintenance' ? 'sp-badge-warning' : 'sp-badge-danger'}`}>{n.status}</span></td>
                    <td className="text-muted">{timeAgo(n.lastHeartbeat)}</td>
                    <td>{n.servers}</td>
                    <td className="text-muted text-xs">{n.latestMetric ? `CPU ${Number(n.latestMetric.cpuPercent).toFixed(1)}% · RAM ${n.latestMetric.ramUsedMb}/${n.latestMetric.ramTotalMb} MB · disk ${Number(n.latestMetric.diskUsedGb).toFixed(1)}/${Number(n.latestMetric.diskTotalGb).toFixed(1)} GB` : 'No metrics yet'}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
          <div className="mt-4"><Notice>The health page reports only observed data. AI, email delivery and external integrations are configured separately and do not affect this health status.</Notice></div>
        </>
      )}
    </AdminPage>
  );
}
