'use client';
import { useEffect, useState } from 'react';
import AppShell, { useRequireAuth } from '@/components/AppShell';
import { Badge, Card, Empty, ErrorNote, Field, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api, fmtDate } from '@/lib/api';

export default function DomainsPage() {
  const { loading } = useRequireAuth();
  const [domains, setDomains] = useState<any[] | null>(null);
  const [form, setForm] = useState({ hostname: '', type: 'game' });
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState('');

  const load = () => api<any[]>('/domains').then(setDomains).catch((e) => { setErr(e.message); setDomains([]); });
  useEffect(() => { load(); }, []);
  if (loading) return null;

  async function add() {
    setErr(''); setStatus('');
    try {
      await api('/domains', { method: 'POST', body: JSON.stringify({ hostname: form.hostname.trim().toLowerCase(), type: form.type }) });
      setForm({ ...form, hostname: '' }); setStatus('Domain added.'); load();
    } catch (e: any) { setErr(e.message); }
  }
  async function verify(d: any) {
    setBusy(d.id); setErr(''); setStatus('');
    try { const r = await api<any>(`/domains/${d.id}/verify`, { method: 'POST' }); setStatus(r.verified ? `${d.hostname} resolves and is verified.` : `${d.hostname} does not resolve yet.`); load(); }
    catch (e: any) { setErr(e.message); }
    finally { setBusy(''); }
  }

  return (
    <AppShell variant="player">
      <PageHeader title="Domains" subtitle="Add hostnames for your game servers and verify their DNS." />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      <Card title="Add domain" className="mb-4">
        <div className="grid sm:grid-cols-[1fr_180px_auto] gap-2 items-end">
          <Field label="Hostname"><input className="sp-input" placeholder="play.example.com" value={form.hostname} onChange={(e) => setForm({ ...form, hostname: e.target.value })} /></Field>
          <Field label="Type"><select className="sp-input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}><option value="game">Game server</option><option value="panel">Panel</option><option value="node">Node</option></select></Field>
          <button className="sp-btn sp-btn-primary" disabled={!form.hostname.trim()} onClick={add}>Add domain</button>
        </div>
      </Card>
      <Card title="Your domains">
        {domains === null ? <Spinner /> : domains.length === 0 ? <Empty title="No domains yet" hint="Add a hostname to verify DNS and keep records." icon="◍" /> : (
          <Table headers={['Hostname', 'Type', 'Verified', 'Records', 'Added', '']}>
            {domains.map((d) => (
              <tr key={d.id}>
                <td className="font-mono text-xs">{d.hostname}</td>
                <td>{d.type}</td>
                <td>{d.verified ? <Badge tone="success">verified</Badge> : <Badge tone="warning">unverified</Badge>}</td>
                <td>{d.dnsRecords?.length ?? 0}</td>
                <td className="text-[11px] text-muted">{fmtDate(d.createdAt)}</td>
                <td className="text-right whitespace-nowrap">
                  <button className="text-xs sp-link mr-3" disabled={busy === d.id} onClick={() => verify(d)}>{busy === d.id ? 'Checking…' : 'Verify DNS'}</button>
                  <button className="text-xs text-danger" onClick={async () => { if (confirm(`Delete ${d.hostname}?`)) { try { await api(`/domains/${d.id}`, { method: 'DELETE' }); load(); } catch (e: any) { setErr(e.message); } } }}>Delete</button>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </AppShell>
  );
}
