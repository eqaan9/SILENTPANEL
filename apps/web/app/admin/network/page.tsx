'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { Card, PageHeader, Stat, Table, Spinner } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminNetworkPage() {
  const [nodes, setNodes] = useState<any[]>([]);
  const [allocs, setAllocs] = useState<any[]>([]);
  const [tunnels, setTunnels] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api<any[]>('/nodes').catch(() => []),
      api<any[]>('/allocations').catch(() => []),
      api<any>('/admin/tunnels').then((d) => Array.isArray(d) ? d : (d?.tunnels ?? [])).catch(() => []),
    ]).then(([n, a, t]) => { setNodes(n); setAllocs(a); setTunnels(t); setLoading(false); });
  }, []);

  const byNode = nodes.map((n) => ({
    ...n,
    total: allocs.filter((a) => a.nodeId === n.id).length,
    used: allocs.filter((a) => a.nodeId === n.id && a.assigned).length,
  }));

  return (
    <AdminPage>
      <PageHeader title="Network" subtitle="Aggregate view of node connectivity, ports and tunnels." actions={<><Link href="/admin/allocations" className="sp-btn sp-btn-primary">Manage allocations</Link><Link href="/admin/tunnels" className="sp-btn sp-btn-ghost">Tunnels</Link></>} />
      {loading ? <Spinner /> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            <Stat label="Nodes online" value={`${nodes.filter((n) => n.status === 'online').length}/${nodes.length}`} tone="success" />
            <Stat label="Allocations" value={allocs.length} hint={`${allocs.filter((a) => a.assigned).length} assigned · ${allocs.filter((a) => !a.assigned).length} free`} />
            <Stat label="Active tunnels" value={tunnels.filter((t) => t.status === 'active').length} hint={`${tunnels.length} total`} tone="accent" />
            <Stat label="Public endpoints" value={nodes.filter((n) => n.publicAddress).length} />
          </div>
          <Card title="Node network summary" className="mb-4">
            <Table headers={['Node', 'Status', 'Public address', 'Private address', 'Ports used', 'Ports free']}>
              {byNode.map((n) => (
                <tr key={n.id}>
                  <td className="font-medium">{n.name}</td>
                  <td><span className={`sp-badge ${n.status === 'online' ? 'sp-badge-success' : 'sp-badge-danger'}`}>{n.status}</span></td>
                  <td className="font-mono text-xs">{n.publicAddress}</td>
                  <td className="font-mono text-xs text-muted">{n.privateAddress || '—'}</td>
                  <td>{n.used}</td>
                  <td>{n.total - n.used}</td>
                </tr>
              ))}
              {byNode.length === 0 && <tr><td colSpan={6} className="text-muted text-center py-4">No nodes.</td></tr>}
            </Table>
          </Card>
          <div className="grid md:grid-cols-2 gap-4">
            <Card title="Related network tools">
              <div className="grid sm:grid-cols-2 gap-2">
                <Link href="/admin/cloudflare" className="sp-card-2 p-3 hover:border-primary/50"><div className="text-sm font-semibold">Cloudflare</div><div className="text-[11px] text-muted">Zones and DNS records</div></Link>
                <Link href="/admin/domains" className="sp-card-2 p-3 hover:border-primary/50"><div className="text-sm font-semibold">Domains</div><div className="text-[11px] text-muted">Verify panel and game domains</div></Link>
                <Link href="/admin/dns" className="sp-card-2 p-3 hover:border-primary/50"><div className="text-sm font-semibold">DNS Records</div><div className="text-[11px] text-muted">Stored DNS entries</div></Link>
                <Link href="/admin/tunnels" className="sp-card-2 p-3 hover:border-primary/50"><div className="text-sm font-semibold">Tunnels</div><div className="text-[11px] text-muted">Playit tunnels per server</div></Link>
              </div>
            </Card>
            <Card title="Port allocation health">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-muted">Nodes with no free ports</span><span>{byNode.filter((n) => n.total > 0 && n.used === n.total).length}</span></div>
                <div className="flex justify-between"><span className="text-muted">Nodes with no allocations</span><span>{byNode.filter((n) => n.total === 0).length}</span></div>
                <div className="flex justify-between"><span className="text-muted">Nodes in maintenance</span><span>{nodes.filter((n) => n.maintenance).length}</span></div>
              </div>
            </Card>
          </div>
        </>
      )}
    </AdminPage>
  );
}
