'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, Field, PageHeader, Spinner, Table } from '@/components/ui';
import { api, fmtDate } from '@/lib/api';

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<any[] | null>(null);
  const [filters, setFilters] = useState({ action: '', resource: '', userId: '', limit: 100, offset: 0 });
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
      <PageHeader title="Audit Logs" subtitle="Immutable record of security-relevant actions. Filters apply on the server." actions={<Link href="/admin/activity" className="sp-btn sp-btn-ghost">Activity view</Link>} />
      <ErrorNote error={err} />
      <Card>
        <div className="grid sm:grid-cols-4 gap-2 mb-4">
          <Field label="Action"><input className="sp-input" placeholder="auth.login" value={filters.action} onChange={(e) => setFilters({ ...filters, action: e.target.value, offset: 0 })} /></Field>
          <Field label="Resource"><input className="sp-input" placeholder="server" value={filters.resource} onChange={(e) => setFilters({ ...filters, resource: e.target.value, offset: 0 })} /></Field>
          <Field label="User ID"><input className="sp-input font-mono text-xs" value={filters.userId} onChange={(e) => setFilters({ ...filters, userId: e.target.value, offset: 0 })} /></Field>
          <div className="flex items-end"><button className="sp-btn sp-btn-ghost w-full" onClick={load}>Refresh</button></div>
        </div>
        {logs === null ? <Spinner /> : logs.length === 0 ? <Empty title="No audit records" icon="☰" /> : (
          <Table headers={['Time', 'User', 'Action', 'Resource', 'Resource ID', 'Metadata']}>
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="text-muted text-xs whitespace-nowrap">{fmtDate(l.createdAt)}</td>
                <td>{l.user?.username ?? <span className="text-muted">system</span>}<div className="text-[10px] text-muted">{l.user?.email}</div></td>
                <td className="font-medium">{l.action}</td>
                <td>{l.resource}</td>
                <td className="font-mono text-[10px] text-muted">{l.resourceId ?? '—'}</td>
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
