'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api, fmtDate } from '@/lib/api';

export default function AdminLogsPage() {
  const [logs, setLogs] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api<any[]>('/admin/audit-logs?limit=200').then(setLogs).catch((e) => { setErr(e.message); setLogs([]); }); }, []);
  return (
    <AdminPage>
      <PageHeader title="Logs" subtitle="Recent audit log entries. Service logs live in systemd (journalctl -u silentpanel-api -u silentpanel-web)." />
      <ErrorNote error={err} />
      <div className="mb-4"><Notice>Host service logs are not streamed into the panel. Use <span className="font-mono">journalctl -u silentpanel-api</span> and <span className="font-mono">journalctl -u silentpanel-web</span> on the panel server for process logs.</Notice></div>
      <Card title="Audit log">
        {logs === null ? <Spinner /> : logs.length === 0 ? <Empty title="No log entries" icon="☰" /> : (
          <Table headers={['Time', 'User', 'Action', 'Resource', 'Resource ID']}>
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="text-xs text-muted whitespace-nowrap">{fmtDate(l.createdAt)}</td>
                <td>{l.user?.username ?? 'system'}</td>
                <td className="font-medium">{l.action}</td>
                <td>{l.resource}</td>
                <td className="font-mono text-[10px] text-muted">{l.resourceId ?? '—'}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </AdminPage>
  );
}
