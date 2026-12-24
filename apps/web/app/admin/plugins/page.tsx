'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, Field, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminPluginsPage() {
  const [servers, setServers] = useState<any[] | null>(null);
  const [serverId, setServerId] = useState('');
  const [items, setItems] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    api<any[]>('/servers').then((s) => { setServers(s); if (s.length) setServerId(s[0].id); }).catch((e) => { setErr(e.message); setServers([]); });
  }, []);

  const load = async () => {
    if (!serverId) { setItems([]); return; }
    setErr('');
    try {
      const [p, m] = await Promise.all([api<any[]>(`/servers/${serverId}/installed-plugins`), api<any[]>(`/servers/${serverId}/installed-mods`)]);
      setItems([...p.map((x) => ({ ...x, kind: 'plugin' })), ...m.map((x) => ({ ...x, kind: 'mod' }))]);
    } catch (e: any) { setErr(e.message); setItems([]); }
  };
  useEffect(() => { load(); }, [serverId]);

  async function remove(item: any) {
    if (!confirm(`Remove ${item.name} from the server? The plugin file is deleted from the server data volume.`)) return;
    setErr(''); setStatus('');
    try {
      await api(`/servers/${serverId}/${item.kind === 'plugin' ? 'installed-plugins' : 'installed-mods'}/${item.id}`, { method: 'DELETE' });
      setStatus(`${item.name} removed. Restart the server to unload it.`);
      load();
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <AdminPage>
      <PageHeader title="Plugins" subtitle="Installed plugins and mods recorded per server." actions={<Link href="/admin/marketplace" className="sp-btn sp-btn-primary">Open marketplace</Link>} />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      <Card className="mb-4">
        <Field label="Server">
          <select className="sp-input max-w-md" value={serverId} onChange={(e) => setServerId(e.target.value)}>
            <option value="">Select server</option>
            {(servers ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.state})</option>)}
          </select>
        </Field>
      </Card>
      {servers === null ? <Spinner /> : servers.length === 0 ? <Card><Empty title="No servers" icon="▣" /></Card> : (
        <Card title="Installed items">
          {items === null ? <Spinner /> : items.length === 0 ? <Empty title="Nothing installed yet" hint="Install plugins or mods from the Marketplace." icon="❖" /> : (
            <Table headers={['Name', 'Kind', 'Provider', 'Project', 'Installed', '']}>
              {items.map((i) => (
                <tr key={`${i.kind}-${i.id}`}>
                  <td className="font-medium">{i.name}</td>
                  <td><span className="sp-badge">{i.kind}</span></td>
                  <td>{i.provider}</td>
                  <td className="font-mono text-[10px] text-muted">{i.projectId}</td>
                  <td className="text-xs text-muted">{new Date(i.installedAt).toLocaleDateString()}</td>
                  <td className="text-right"><button className="text-xs text-danger" onClick={() => remove(i)}>Remove</button></td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}
    </AdminPage>
  );
}
