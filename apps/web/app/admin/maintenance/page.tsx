'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, Notice, PageHeader, Spinner, Table, Toggle } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminMaintenancePage() {
  const [s, setS] = useState<any>(null);
  const [nodes, setNodes] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => {
    api<any>('/admin/settings').then(setS).catch((e) => setErr(e.message));
    api<any[]>('/nodes').then(setNodes).catch(() => setNodes([]));
  };
  useEffect(() => { load(); }, []);

  async function toggleGlobal(v: boolean) {
    setErr(''); setMsg('');
    try { await api('/admin/settings', { method: 'PATCH', body: JSON.stringify({ key: 'maintenanceMode', value: v }) }); setS({ ...s, maintenanceMode: v }); setMsg(`Panel maintenance banner ${v ? 'enabled' : 'disabled'}.`); }
    catch (e: any) { setErr(e.message); }
  }
  async function toggleNode(n: any) {
    setErr(''); setMsg('');
    try { await api(`/nodes/${n.id}/maintenance`, { method: 'POST', body: JSON.stringify({ value: !n.maintenance }) }); setMsg(`${n.name} maintenance ${!n.maintenance ? 'enabled' : 'disabled'}.`); load(); }
    catch (e: any) { setErr(e.message); }
  }

  return (
    <AdminPage>
      <PageHeader title="Maintenance" subtitle="Control panel maintenance banners and per-node maintenance mode." />
      <ErrorNote error={err} />
      {msg && <div className="mb-3"><Notice tone="success">{msg}</Notice></div>}
      {!s ? <Spinner /> : (
        <Card title="Panel banner" className="mb-4">
          <Toggle checked={Boolean(s.maintenanceMode)} onChange={toggleGlobal} label="Show maintenance banner to users" />
          <div className="mt-2"><Notice>Panel maintenance shows a banner only. It does not stop servers or block logins.</Notice></div>
        </Card>
      )}
      <Card title="Node maintenance" subtitle="Nodes in maintenance cannot receive new servers or start/stop changes from creation.">
        {nodes === null ? <Spinner /> : nodes.length === 0 ? <Empty title="No nodes" icon="⚒" /> : (
          <Table headers={['Node', 'Status', 'Servers', 'Maintenance', '']}>
            {nodes.map((n) => (
              <tr key={n.id}>
                <td className="font-medium">{n.name}</td>
                <td><span className={`sp-badge ${n.status === 'online' ? 'sp-badge-success' : n.status === 'maintenance' ? 'sp-badge-warning' : 'sp-badge-danger'}`}>{n.status}</span></td>
                <td>{n._count?.servers ?? 0}</td>
                <td>{n.maintenance ? 'enabled' : 'disabled'}</td>
                <td className="text-right"><button className="sp-btn sp-btn-ghost text-xs" onClick={() => toggleNode(n)}>{n.maintenance ? 'End maintenance' : 'Enable maintenance'}</button></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </AdminPage>
  );
}
