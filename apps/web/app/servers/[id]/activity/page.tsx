'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api, fmtDate } from '@/lib/api';
import { Card, Empty, ErrorNote, Notice, PageHeader, Sparkline, Spinner, Table } from '@/components/ui';

export default function ActivityPage() {
  const params = useParams();
  const id = params.id as string;
  const [rows, setRows] = useState<any[] | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!id) return;
    api<any[]>(`/servers/${id}/metrics?limit=120`).then(setRows).catch((e) => { setErr(e.message); setRows([]); });
  }, [id]);

  if (rows === null) return <Spinner />;
  const cpu = rows.map((r) => r.cpuPercent ?? 0);
  const mem = rows.map((r) => r.memoryUsedMb ?? 0);
  return (
    <div className="space-y-4">
      <ErrorNote error={err} />
      <Notice>Metrics are sampled every 30 seconds from running server containers. If the server has not run yet, no samples exist.</Notice>
      <div className="grid sm:grid-cols-2 gap-4">
        <Card title="CPU history" subtitle="Percent of CPU limit across recent samples">
          {rows.length === 0 ? <Empty title="No samples" hint="Metrics appear after the server has been running." icon="≋" /> : <><Sparkline points={cpu} /><div className="text-[11px] text-muted mt-1">Latest {cpu[cpu.length - 1]?.toFixed(1)}% · peak {Math.max(...cpu).toFixed(1)}%</div></>}
        </Card>
        <Card title="Memory history" subtitle="Used memory in MB">
          {rows.length === 0 ? <Empty title="No samples" hint="Metrics appear after the server has been running." icon="≋" /> : <><Sparkline points={mem} color="var(--primary)" /><div className="text-[11px] text-muted mt-1">Latest {mem[mem.length - 1]} MB · peak {Math.max(...mem)} MB</div></>}
        </Card>
      </div>
      <Card title="Recent samples">
        {rows.length === 0 ? <Empty title="No metrics yet" icon="≋" /> : (
          <Table headers={['Time', 'State', 'CPU', 'Memory', 'Disk', 'Network RX', 'Network TX']}>
            {rows.slice().reverse().slice(0, 30).map((r) => (
              <tr key={r.id}>
                <td className="text-muted">{fmtDate(r.recordedAt)}</td>
                <td>{r.state}</td>
                <td className="tabular-nums">{Number(r.cpuPercent).toFixed(1)}%</td>
                <td className="tabular-nums">{r.memoryUsedMb} / {r.memoryLimitMb} MB</td>
                <td className="tabular-nums">{r.diskUsedMb} MB</td>
                <td className="tabular-nums">{Number(r.networkRx).toLocaleString()} B</td>
                <td className="tabular-nums">{Number(r.networkTx).toLocaleString()} B</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <div className="text-[11px] text-muted">Server audit entries are available to administrators in Admin → Users &amp; Access → Audit Logs.</div>
    </div>
  );
}
