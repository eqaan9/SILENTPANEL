'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api, fmtDate } from '@/lib/api';

export default function AdminTunnelsPage() {
  const [tunnels, setTunnels] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');

  const load = () => api<any[]>('/admin/tunnels').then(setTunnels).catch((e) => { setErr(e.message); setTunnels([]); });
  useEffect(() => { load(); }, []);

  async function remove(t: any) {
    if (!confirm(`Delete tunnel ${t.hostname}:${t.port}? This also calls the Playit API with the owner's saved key.`)) return;
    setErr(''); setStatus('');
    try { await api(`/tunnels/${t.id}`, { method: 'DELETE' }); setStatus('Tunnel marked deleted.'); load(); }
    catch (e: any) { setErr(e.message); }
  }

  return (
    <AdminPage>
      <PageHeader title="Tunnels" subtitle="Playit tunnels created by server owners. Tunnels require a Playit agent secret key saved by the server owner." />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      <Card>
        {tunnels === null ? <Spinner /> : tunnels.length === 0 ? <Empty title="No tunnels" hint="Server owners can create Playit tunnels from their server Network tab." icon="⇌" /> : (
          <Table headers={['Hostname', 'Port', 'Server', 'Owner', 'Local port', 'Provider', 'Status', 'Created', '']}>
            {tunnels.map((t) => (
              <tr key={t.id}>
                <td className="font-mono text-xs">{t.hostname}</td>
                <td>{t.port}</td>
                <td><Link href={`/servers/${t.serverId}/network`} className="sp-link">{t.server?.name ?? t.serverId}</Link></td>
                <td>{t.server?.owner?.username ?? '—'}</td>
                <td>{t.localPort}</td>
                <td>{t.provider}</td>
                <td><span className={`sp-badge ${t.status === 'active' ? 'sp-badge-success' : t.status === 'error' ? 'sp-badge-danger' : ''}`}>{t.status}</span></td>
                <td className="text-[11px] text-muted">{fmtDate(t.createdAt)}</td>
                <td className="text-right">{t.status !== 'deleted' && <button className="text-xs text-danger" onClick={() => remove(t)}>Delete</button>}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <div className="mt-4"><Notice>Tunnel creation depends on the external Playit service. If the Playit API rejects a request, the error is returned to the server owner and no tunnel row is saved.</Notice></div>
    </AdminPage>
  );
}
