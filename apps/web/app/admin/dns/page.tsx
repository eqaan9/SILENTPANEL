'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, Field, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminDnsPage() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [domains, setDomains] = useState<any[]>([]);
  const [form, setForm] = useState({ domainId: '', type: 'A', name: '', value: '', ttl: 300 });
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');

  const load = async () => {
    try {
      const ds = await api<any[]>('/domains');
      setDomains(ds);
      setRows(ds.flatMap((d) => (d.dnsRecords ?? []).map((r: any) => ({ ...r, hostname: d.hostname }))));
      setForm((f) => ({ ...f, domainId: f.domainId || ds[0]?.id || '' }));
    } catch (e: any) { setErr(e.message); setRows([]); }
  };
  useEffect(() => { load(); }, []);

  async function add() {
    if (!form.domainId || !form.name || !form.value) return;
    setErr(''); setStatus('');
    try {
      await api(`/domains/${form.domainId}/dns-records`, { method: 'POST', body: JSON.stringify({ type: form.type, name: form.name, value: form.value, ttl: form.ttl }) });
      setForm({ ...form, name: '', value: '' }); setStatus('DNS record stored.'); load();
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <AdminPage>
      <PageHeader title="DNS Records" subtitle="Stored DNS entries across all registered domains." actions={<Link href="/admin/cloudflare" className="sp-btn sp-btn-ghost">Cloudflare DNS</Link>} />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      <Card title="Add DNS record" className="mb-4">
        {domains.length === 0 ? <Notice tone="warning">No domains yet. Add one on the Domains page first.</Notice> : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end">
            <Field label="Domain"><select className="sp-input" value={form.domainId} onChange={(e) => setForm({ ...form, domainId: e.target.value })}>{domains.map((d) => <option key={d.id} value={d.id}>{d.hostname}</option>)}</select></Field>
            <Field label="Type"><select className="sp-input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV'].map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="Name"><input className="sp-input" placeholder="play or @" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Value"><input className="sp-input font-mono text-xs" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></Field>
            <Field label="TTL"><input className="sp-input" type="number" min={30} value={form.ttl} onChange={(e) => setForm({ ...form, ttl: +e.target.value })} /></Field>
            <button className="sp-btn sp-btn-primary text-xs" onClick={add}>Add record</button>
          </div>
        )}
      </Card>
      <Card title="All stored records">
        {rows === null ? <Spinner /> : rows.length === 0 ? <Empty title="No stored DNS records" hint="Records added on the Domains page or here appear in this list." icon="⋄" /> : (
          <Table headers={['Domain', 'Type', 'Name', 'Value', 'TTL', '']}>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="font-mono text-xs">{r.hostname}</td>
                <td className="font-mono text-xs">{r.type}</td>
                <td>{r.name}</td>
                <td className="font-mono text-xs">{r.value}</td>
                <td>{r.ttl}</td>
                <td className="text-right"><button className="text-xs text-danger" onClick={async () => { try { await api(`/domains/${r.domainId}/dns-records/${r.id}`, { method: 'DELETE' }); load(); } catch (e: any) { setErr(e.message); } }}>Delete</button></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <div className="mt-4"><Notice>These records document your intended DNS setup. To publish records to Cloudflare, connect a token on the Cloudflare page.</Notice></div>
    </AdminPage>
  );
}
