'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Badge, Card, Empty, ErrorNote, Field, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api, fmtDate } from '@/lib/api';

export default function AdminDomainsPage() {
  const [domains, setDomains] = useState<any[] | null>(null);
  const [form, setForm] = useState({ hostname: '', type: 'game' });
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [record, setRecord] = useState({ type: 'A', name: '', value: '', ttl: 300 });
  const [busy, setBusy] = useState('');

  const load = () => api<any[]>('/domains').then(setDomains).catch((e) => { setErr(e.message); setDomains([]); });
  useEffect(() => { load(); }, []);

  async function create() {
    setBusy('create'); setErr(''); setStatus('');
    try {
      if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(form.hostname.trim())) throw new Error('Enter a valid hostname');
      await api('/domains', { method: 'POST', body: JSON.stringify({ hostname: form.hostname.trim().toLowerCase(), type: form.type }) });
      setForm({ hostname: '', type: 'game' }); setStatus('Domain added.'); load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  async function verify(d: any) {
    setBusy(`verify-${d.id}`); setErr(''); setStatus('');
    try {
      const res = await api<any>(`/domains/${d.id}/verify`, { method: 'POST' });
      setStatus(res.verified ? `${d.hostname} resolves to ${res.addresses.join(', ')}. Marked verified.` : `${d.hostname} does not resolve to an A/AAAA record yet.`);
      load();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  async function addRecord(domainId: string) {
    setErr(''); setStatus('');
    try {
      await api(`/domains/${domainId}/dns-records`, { method: 'POST', body: JSON.stringify(record) });
      setRecord({ ...record, name: '', value: '' }); setStatus('DNS record stored.'); load();
    } catch (e: any) { setErr(e.message); }
  }

  return (
    <AdminPage>
      <PageHeader title="Domains" subtitle="Register domains used for the panel, game servers or nodes and verify that they resolve in DNS." />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      <Card title="Add domain" className="mb-4">
        <div className="grid sm:grid-cols-[1fr_180px_auto] gap-2 items-end">
          <Field label="Hostname"><input className="sp-input" placeholder="play.example.com" value={form.hostname} onChange={(e) => setForm({ ...form, hostname: e.target.value })} /></Field>
          <Field label="Type">
            <select className="sp-input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="game">Game server</option><option value="panel">Panel</option><option value="node">Node</option>
            </select>
          </Field>
          <button className="sp-btn sp-btn-primary" disabled={busy === 'create' || !form.hostname.trim()} onClick={create}>Add domain</button>
        </div>
      </Card>
      {domains === null ? <Spinner /> : domains.length === 0 ? <Card><Empty title="No domains" hint="Add a domain to verify DNS and manage records." icon="◍" /></Card> : (
        <div className="space-y-3">
          {domains.map((d) => (
            <Card key={d.id}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold font-mono">{d.hostname}</span>
                    <Badge>{d.type}</Badge>
                    {d.verified ? <Badge tone="success">verified</Badge> : <Badge tone="warning">unverified</Badge>}
                  </div>
                  <div className="text-[11px] text-muted mt-1">{d.dnsRecords?.length ?? 0} stored DNS record(s) · added {fmtDate(d.createdAt)}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className="sp-btn sp-btn-ghost text-xs" disabled={busy === `verify-${d.id}`} onClick={() => verify(d)}>{busy === `verify-${d.id}` ? 'Checking DNS…' : 'Verify DNS'}</button>
                  <button className="sp-btn sp-btn-ghost text-xs" onClick={() => setExpanded(expanded === d.id ? null : d.id)}>{expanded === d.id ? 'Close records' : 'Manage DNS records'}</button>
                  <button className="sp-btn sp-btn-danger text-xs" onClick={async () => { if (confirm(`Delete domain ${d.hostname} and its stored records?`)) { try { await api(`/domains/${d.id}`, { method: 'DELETE' }); load(); } catch (e: any) { setErr(e.message); } } }}>Delete</button>
                </div>
              </div>
              {expanded === d.id && (
                <div className="mt-4 pt-4 border-t border-border space-y-3">
                  {d.dnsRecords?.length ? (
                    <Table headers={['Type', 'Name', 'Value', 'TTL', '']}>
                      {d.dnsRecords.map((r: any) => (
                        <tr key={r.id}>
                          <td className="font-mono text-xs">{r.type}</td>
                          <td>{r.name}</td>
                          <td className="font-mono text-xs">{r.value}</td>
                          <td>{r.ttl}</td>
                          <td className="text-right"><button className="text-xs text-danger" onClick={async () => { try { await api(`/domains/${d.id}/dns-records/${r.id}`, { method: 'DELETE' }); load(); } catch (e: any) { setErr(e.message); } }}>Delete</button></td>
                        </tr>
                      ))}
                    </Table>
                  ) : <div className="text-xs text-muted">No stored records for this domain.</div>}
                  <div className="grid sm:grid-cols-5 gap-2 items-end">
                    <Field label="Type"><select className="sp-input" value={record.type} onChange={(e) => setRecord({ ...record, type: e.target.value })}>{['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV'].map((t) => <option key={t}>{t}</option>)}</select></Field>
                    <Field label="Name"><input className="sp-input" placeholder="play or @" value={record.name} onChange={(e) => setRecord({ ...record, name: e.target.value })} /></Field>
                    <Field label="Value"><input className="sp-input font-mono text-xs" placeholder="203.0.113.10" value={record.value} onChange={(e) => setRecord({ ...record, value: e.target.value })} /></Field>
                    <Field label="TTL"><input className="sp-input" type="number" min={30} value={record.ttl} onChange={(e) => setRecord({ ...record, ttl: +e.target.value })} /></Field>
                    <button className="sp-btn sp-btn-primary text-xs" disabled={!record.name || !record.value} onClick={() => addRecord(d.id)}>Add record</button>
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      <div className="mt-4"><Notice>Verification checks live public DNS resolution. Stored DNS records are informational unless you also manage DNS through Cloudflare or your registrar.</Notice></div>
    </AdminPage>
  );
}
