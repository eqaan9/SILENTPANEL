'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, PageHeader, Spinner, Table } from '@/components/ui';
import { api, fmtBytes, fmtDate } from '@/lib/api';

export default function AdminBackupsPage() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api<any[]>('/admin/backups').then(setRows).catch((e) => { setErr(e.message); setRows([]); }); }, []);

  return (
    <AdminPage>
      <PageHeader title="Backups" subtitle="All server backups recorded on the platform. Each backup is created on the node and verified by checksum." />
      <ErrorNote error={err} />
      <Card>
        {rows === null ? <Spinner /> : rows.length === 0 ? <Empty title="No backups yet" hint="Create a backup from any server's Backups tab." icon="⛁" /> : (
          <Table headers={['Server', 'Owner', 'Name', 'Status', 'Size', 'Storage', 'Created', 'Location']}>
            {rows.map((b) => (
              <tr key={b.id}>
                <td><Link href={`/servers/${b.serverId}/backups`} className="sp-link font-medium">{b.server?.name ?? b.serverId}</Link></td>
                <td>{b.server?.owner?.username ?? '—'}</td>
                <td>{b.name}</td>
                <td><span className={`sp-badge ${b.status === 'completed' ? 'sp-badge-success' : b.status === 'failed' ? 'sp-badge-danger' : 'sp-badge-warning'}`}>{b.status}</span></td>
                <td className="tabular-nums">{fmtBytes(b.size)}</td>
                <td>{b.storage}</td>
                <td className="text-[11px] text-muted">{fmtDate(b.createdAt)}</td>
                <td className="font-mono text-[10px] text-muted max-w-[220px] truncate" title={b.location}>{b.location}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </AdminPage>
  );
}
