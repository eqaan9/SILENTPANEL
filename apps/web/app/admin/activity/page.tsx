'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, Field, PageHeader, Spinner, Table } from '@/components/ui';
import { api, fmtDate } from '@/lib/api';

export default function AdminActivityPage() {
  const [logs, setLogs] = useState<any[] | null>(null);
  const [filters, setFilters] = useState({ action: '', resource: '', userId: '', limit: 50, offset: 0 });
  const [err, setErr] = useState('');

  const load = async () => {
    setErr('');
    try {
      const qs = new URLSearchParams();
      if (filters.action) qs.set('action', filters.action);
      if (filters.resource) qs.set('resource', filters.resource);
      if (filters.userId) qs.set('userId', filters.userId);
      qs.set('limit', String(filters.limit)); qs.set('offset', String(filters.offset));
      setLogs(await api<any[]>(`/admin/audit-logs?${qs.toString()}`));
    } catch (e: any) { setErr(e.message); setLogs([]); }
  };
  useEffect(() => { load(); }, [filters]);

  return (
    <AdminPage>
      <PageHeader title="Activity" subtitle="Every recorded action across auth, servers, backups and administration." />
      <Card>
        <div className="grid sm:grid-cols-4 gap-2 mb-4">
          <Field label="Action contains"><input className="sp-input" placeholder="server.create" value={filters.action} onChange={(e) => setFilters({ ...filters, action: e.target.value, offset: 0 })} /></Field>
          <Field label="Resource"><input className="sp-input" placeholder="server" value={filters.resource} onChange={(e) => setFilters({ ...filters, resource: e.target.value, offset: 0 })} /></Field>
          <Field label="User ID"><input className="sp-input font-mono text-xs" value={filters.userId} onChange={(e) => setFilters({ ...filters, userId: e.target.value, offset: 0 })} /></Field>
          <div className="flex items-end"><button className="sp-btn sp-btn-ghost w-full" onClick={load}>Refresh</button></div>
        </div>
        <ErrorNote error={err} />
        {logs === null ? <Spinner /> : logs.length === 0 ? <Empty title="No activity found" icon="≋" /> : (
          <Table headers={['Time', 'User', 'Action', 'Resource', 'Details']}>
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="text-muted text-xs whitespace-nowrap">{fmtDate(l.createdAt)}</td>
                <td>{l.user ? `${l.user.username}` : <span className="text-muted">system</span>}</td>
                <td className="font-medium">{l.action}</td>
                <td>{l.resource}{l.resourceId ? <span className="text-[10px] text-muted font-mono block">{l.resourceId}</span> : null}</td>
                <td className="text-[11px] text-muted font-mono max-w-[260px] truncate" title={l.metadata ? JSON.stringify(l.metadata) : ''}>{l.metadata ? JSON.stringify(l.metadata) : '—'}</td>
              </tr>
            ))}
          </Table>
        )}
        <div className="flex items-center justify-between mt-3 text-xs text-muted">
          <button className="sp-btn sp-btn-ghost text-xs" disabled={filters.offset === 0} onClick={() => setFilters({ ...filters, offset: Math.max(0, filters.offset - filters.limit) })}>Previous</button>
          <span>Showing {filters.offset + 1}–{filters.offset + (logs?.length ?? 0)}</span>
          <button className="sp-btn sp-btn-ghost text-xs" disabled={(logs?.length ?? 0) < filters.limit} onClick={() => setFilters({ ...filters, offset: filters.offset + filters.limit })}>Next</button>
        </div>
      </Card>
    </AdminPage>
  );
}
