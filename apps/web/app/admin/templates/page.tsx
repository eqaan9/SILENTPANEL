'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { Card, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminTemplatesPage() {
  const [software, setSoftware] = useState<any[] | null>(null);
  const [versionsBy, setVersionsBy] = useState<Record<string, string[]>>({});
  const [java, setJava] = useState<any[]>([]);

  useEffect(() => {
    api<any[]>('/minecraft/software').then(async (list) => {
      setSoftware(list);
      const out: Record<string, string[]> = {};
      for (const s of list) {
        try { out[s.id] = await api<string[]>(`/minecraft/versions?software=${encodeURIComponent(s.id)}`); } catch { out[s.id] = []; }
      }
      setVersionsBy(out);
    }).catch(() => setSoftware([]));
    api<any[]>('/minecraft/java-versions').then(setJava).catch(() => {});
  }, []);

  return (
    <AdminPage>
      <PageHeader title="Templates" subtitle="Built-in server software templates used by the creation wizard." actions={<Link href="/admin/servers/new" className="sp-btn sp-btn-primary">Create from template</Link>} />
      {software === null ? <Spinner /> : (
        <>
          <Card title="Server templates" subtitle="These presets map directly to itzg/minecraft-server TYPE values on the node.">
            <Table headers={['Template', 'Description', 'Container type', 'Available versions']}>
              {software.map((s) => (
                <tr key={s.id}>
                  <td className="font-medium">{s.name}<div className="text-[10px] text-muted font-mono">{s.id}</div></td>
                  <td className="text-muted">{s.description}</td>
                  <td className="font-mono text-xs">{s.id.toUpperCase()}</td>
                  <td className="text-xs">{versionsBy[s.id]?.join(', ') || 'none'}</td>
                </tr>
              ))}
            </Table>
          </Card>
          <div className="mt-4 grid md:grid-cols-2 gap-4">
            <Card title="Java runtimes">
              <div className="flex flex-wrap gap-2">{java.map((j) => <span key={j.id} className="sp-badge">{j.name}{j.lts ? ' · LTS' : ''}</span>)}</div>
            </Card>
            <Card title="Custom templates">
              <Notice tone="warning">Custom templates and eggs are not stored in the database yet. Templates and Eggs pages show the real built-in presets. Adding custom egg definitions requires a schema and installer change.</Notice>
            </Card>
          </div>
        </>
      )}
    </AdminPage>
  );
}
