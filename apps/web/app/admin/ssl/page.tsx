'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { Badge, Card, Empty, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminSslPage() {
  const [domains, setDomains] = useState<any[] | null>(null);
  useEffect(() => { api<any[]>('/domains').then(setDomains).catch(() => setDomains([])); }, []);
  return (
    <AdminPage>
      <PageHeader title="SSL" subtitle="TLS for the panel is managed by the installer with Let's Encrypt Certbot." />
      <Card title="Panel certificates" className="mb-4">
        <div className="space-y-2 text-sm text-muted">
          <p>Run <span className="font-mono text-xs">sudo certbot --nginx</span> on the panel host (or re-run the installer with a domain) to issue or renew a certificate.</p>
          <Notice>Certificate issuance, renewal status and per-domain certificate management are not exposed through the API yet.</Notice>
        </div>
      </Card>
      <Card title="Registered domains">
        {domains === null ? <Spinner /> : domains.length === 0 ? <Empty title="No domains registered" icon="⚷" /> : (
          <Table headers={['Hostname', 'Type', 'DNS verified', 'Created']}>
            {domains.map((d) => (
              <tr key={d.id}>
                <td className="font-mono text-xs">{d.hostname}</td>
                <td>{d.type}</td>
                <td>{d.verified ? <Badge tone="success">verified</Badge> : <Badge tone="warning">unverified</Badge>}</td>
                <td className="text-xs text-muted">{new Date(d.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </Table>
        )}
        <div className="mt-3"><Link href="/admin/domains" className="sp-link text-xs">Manage domains →</Link></div>
      </Card>
    </AdminPage>
  );
}
