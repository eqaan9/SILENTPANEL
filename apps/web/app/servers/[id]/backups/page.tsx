'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api, fmtBytes, fmtDate, timeAgo } from '@/lib/api';
import { Card, Empty, ErrorNote, Field, Notice, Spinner, Table } from '@/components/ui';

export default function BackupsPage() {
  const params = useParams();
  const id = params.id as string;
  const [backups, setBackups] = useState<any[] | null>(null);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState('');

  const load = async () => {
    try { setBackups(await api<any[]>(`/servers/${id}/backups`)); }
    catch (e: any) { setErr(e.message); setBackups([]); }
  };
  useEffect(() => { if (id) load(); }, [id]);

  async function act(label: string, fn: () => Promise<any>) {
    setBusy(label); setErr(''); setStatus('');
    try { await fn(); } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); await load(); }
  }

  const create = () => act('create', async () => {
    const b = await api(`/servers/${id}/backups`, { method: 'POST', body: JSON.stringify({ name: name || undefined }) });
    setName(''); setStatus(`Backup "${b.name}" created (${fmtBytes(b.size)}).`);
  });

  return (
    <div className="space-y-4">
      <Card title="Create backup" subtitle="The node agent archives /data inside the server container and returns a SHA-256 checksum and size.">
        <div className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-[200px]"><Field label="Backup name (optional)"><input className="sp-input" placeholder="before-plugin-update" value={name} onChange={(e) => setName(e.target.value)} /></Field></div>
          <button className="sp-btn sp-btn-primary" disabled={busy === 'create'} onClick={create}>{busy === 'create' ? 'Archiving on node…' : 'Create backup'}</button>
        </div>
        <div className="mt-3 space-y-2">
          <ErrorNote error={err} />
          {status && <Notice tone="success">{status}</Notice>}
        </div>
      </Card>

      <Card title="Backups" subtitle="Archives are stored on the node in the server data volume (.silentpanel-backups).">
        {backups === null ? <Spinner /> : backups.length === 0 ? <Empty title="No backups yet" hint="Create a backup before updating plugins or changing server settings." icon="⛁" /> : (
          <Table headers={['Name', 'Status', 'Size', 'Created', 'Checksum', 'Actions']}>
            {backups.map((b) => (
              <tr key={b.id}>
                <td>
                  <div className="font-medium">{b.name}</div>
                  <div className="text-[10px] text-muted font-mono truncate max-w-[220px]">{b.location}</div>
                </td>
                <td><span className={`sp-badge ${b.status === 'completed' ? 'sp-badge-success' : b.status === 'failed' ? 'sp-badge-danger' : 'sp-badge-warning'}`}>{b.status}</span></td>
                <td className="tabular-nums">{fmtBytes(b.size)}</td>
                <td className="text-muted">{timeAgo(b.createdAt)}<div className="text-[10px]">{fmtDate(b.createdAt)}</div></td>
                <td className="font-mono text-[10px] text-muted max-w-[110px] truncate" title={b.checksum ?? ''}>{b.checksum ? `${b.checksum.slice(0, 12)}…` : '—'}</td>
                <td>
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    <button disabled={b.status !== 'completed' || !!busy} className="sp-link" onClick={() => act('verify', async () => { await api(`/servers/${id}/backups/${b.id}/verify`, { method: 'POST' }); setStatus(`Checksum verified for ${b.name}.`); })}>Verify</button>
                    <button disabled={b.status !== 'completed' || !!busy} className="text-warning" onClick={() => { if (confirm(`Restore "${b.name}"? Current world and config files will be overwritten.`)) act('restore', async () => { await api(`/servers/${id}/backups/${b.id}/restore`, { method: 'POST' }); setStatus(`Restored ${b.name}. Restart the server to load the restored files.`); }); }}>Restore</button>
                    <button disabled={!!busy} className="text-danger" onClick={() => { if (confirm(`Delete backup "${b.name}"?`)) act('delete', async () => { await api(`/servers/${id}/backups/${b.id}`, { method: 'DELETE' }); setStatus(`Deleted ${b.name}.`); }); }}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Notice>Basic local backups are supported. S3 and remote storage are not configured yet; the Storage page in admin lists this limitation.</Notice>
    </div>
  );
}
