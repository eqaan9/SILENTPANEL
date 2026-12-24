'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api, fmtDate } from '@/lib/api';

export default function AdminSchedulesPage() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');

  const load = () => api<any[]>('/admin/schedules').then(setRows).catch((e) => { setErr(e.message); setRows([]); });
  useEffect(() => { load(); }, []);

  async function act(label: string, fn: () => Promise<any>) {
    setErr(''); setStatus('');
    try { await fn(); } catch (e: any) { setErr(e.message); }
    finally { load(); }
  }

  return (
    <AdminPage>
      <PageHeader title="Schedules" subtitle="Automated server tasks across all servers. The API checks due schedules every minute." />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      <Card>
        {rows === null ? <Spinner /> : rows.length === 0 ? <Empty title="No schedules" hint="Create schedules from a server's Schedules tab." icon="⏱" /> : (
          <Table headers={['Schedule', 'Server', 'Action', 'Cron', 'Next run', 'Last run', 'Enabled', 'Latest execution', '']}>
            {rows.map((s) => (
              <tr key={s.id}>
                <td className="font-medium">{s.name}</td>
                <td><Link href={`/servers/${s.serverId}/schedules`} className="sp-link">{s.server?.name ?? s.serverId}</Link></td>
                <td>{s.action}{s.payload?.command ? <div className="text-[10px] font-mono text-muted truncate max-w-[140px]">{s.payload.command}</div> : null}</td>
                <td className="font-mono text-xs">{s.cron} <span className="text-muted">{s.timezone}</span></td>
                <td className="text-xs text-muted">{fmtDate(s.nextRun)}</td>
                <td className="text-xs text-muted">{fmtDate(s.lastRun)}</td>
                <td>
                  <button className={`sp-badge ${s.enabled ? 'sp-badge-success' : ''}`} onClick={() => act('toggle', () => api(`/schedules/${s.id}`, { method: 'PATCH', body: JSON.stringify({ enabled: !s.enabled }) }))}>{s.enabled ? 'enabled' : 'disabled'}</button>
                </td>
                <td className="text-xs">{s.executions?.[0] ? <span className={s.executions[0].status === 'failed' ? 'text-danger' : 'text-success'}>{s.executions[0].status}</span> : <span className="text-muted">never</span>}</td>
                <td>
                  <div className="flex gap-2 text-[11px]">
                    <button className="sp-link" onClick={() => act('run', async () => { const r = await api(`/schedules/${s.id}/run`, { method: 'POST' }); setStatus(`${s.name}: ${r.status} — ${r.output || 'no output'}`); })}>Run</button>
                    <button className="text-danger" onClick={() => confirm(`Delete schedule "${s.name}"?`) && act('del', () => api(`/schedules/${s.id}`, { method: 'DELETE' }))}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </AdminPage>
  );
}
