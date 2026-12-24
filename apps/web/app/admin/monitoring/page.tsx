'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, Notice, PageHeader, Sparkline, Spinner, Stat, Table } from '@/components/ui';
import { api, timeAgo } from '@/lib/api';

export default function AdminMonitoringPage() {
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState('');

  const load = () => api<any>('/admin/monitoring').then(setData).catch((e) => setErr(e.message));
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);

  return (
    <AdminPage>
      <PageHeader title="Node Monitoring" subtitle="Heartbeat metrics reported by agents every 30 seconds." actions={<button className="sp-btn sp-btn-ghost" onClick={load}>Refresh</button>} />
      <ErrorNote error={err} />
      {!data ? <Spinner /> : (
        <>
          <div className="grid sm:grid-cols-3 gap-3 mb-4">
            <Stat label="Nodes online" value={`${data.nodes.filter((n: any) => n.status === 'online').length}/${data.nodes.length}`} tone="success" />
            <Stat label="Servers tracked" value={data.serversByState.reduce((a: number, s: any) => a + s.count, 0)} />
            <Stat label="Running servers" value={data.serversByState.find((s: any) => s.state === 'running')?.count ?? 0} tone="accent" />
          </div>
          {data.nodes.length === 0 ? <Card><Empty title="No nodes to monitor" hint="Enroll a node to see metrics." icon="◔" /></Card> : (
            <div className="grid lg:grid-cols-2 gap-4 mb-4">
              {data.nodes.map((n: any) => {
                const m = n.metrics ?? [];
                const latest = n.latestMetric;
                return (
                  <Card key={n.id} title={n.name} subtitle={`${n.status} · heartbeat ${timeAgo(n.lastHeartbeat)} · ${n.servers} servers`}>
                    {latest ? (
                      <div className="grid grid-cols-3 gap-2 mb-3">
                        <div className="sp-card-2 p-2.5"><div className="text-[10px] uppercase text-muted">CPU</div><div className="font-semibold tabular-nums">{Number(latest.cpuPercent).toFixed(1)}%</div></div>
                        <div className="sp-card-2 p-2.5"><div className="text-[10px] uppercase text-muted">RAM</div><div className="font-semibold tabular-nums">{latest.ramUsedMb} MB</div><div className="text-[10px] text-muted">of {latest.ramTotalMb} MB</div></div>
                        <div className="sp-card-2 p-2.5"><div className="text-[10px] uppercase text-muted">Disk</div><div className="font-semibold tabular-nums">{Number(latest.diskUsedGb).toFixed(1)} GB</div><div className="text-[10px] text-muted">of {Number(latest.diskTotalGb).toFixed(1)} GB</div></div>
                      </div>
                    ) : <Notice tone="warning">No metrics received yet.</Notice>}
                    {m.length > 0 && (
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div><div className="text-[10px] uppercase text-muted mb-1">CPU %</div><Sparkline points={m.map((x: any) => Number(x.cpuPercent))} height={36} /></div>
                        <div><div className="text-[10px] uppercase text-muted mb-1">RAM used MB</div><Sparkline points={m.map((x: any) => x.ramUsedMb)} height={36} color="var(--primary)" /></div>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
          <Card title="Servers by state">
            <Table headers={['State', 'Count']}>
              {data.serversByState.map((s: any) => <tr key={s.state}><td className="capitalize">{s.state}</td><td>{s.count}</td></tr>)}
              {data.serversByState.length === 0 && <tr><td colSpan={2} className="text-muted text-center py-4">No servers.</td></tr>}
            </Table>
          </Card>
          <div className="mt-4"><Notice>Only real heartbeat data is shown. Alerts and long-term metric retention are not implemented yet.</Notice></div>
        </>
      )}
    </AdminPage>
  );
}
