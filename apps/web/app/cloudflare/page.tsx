'use client';
import { useEffect, useState } from 'react';
import AppShell, { useRequireAuth } from '@/components/AppShell';
import { Card, Empty, ErrorNote, Field, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api } from '@/lib/api';

export default function CloudflarePlayerPage() {
  const { loading, isAdmin } = useRequireAuth();
  const [connected, setConnected] = useState<boolean | null>(null);
  const [cfToken, setCfToken] = useState('');
  const [zones, setZones] = useState<any[]>([]);
  const [zoneId, setZoneId] = useState('');
  const [records, setRecords] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState({ type: 'A', name: '', content: '', ttl: 300 });

  const loadZones = async () => {
    try { const z = await api<any[]>('/integrations/cloudflare/zones'); setZones(z); if (z.length) setZoneId((v) => v || z[0].id); setConnected(true); }
    catch { setConnected(false); }
  };
  useEffect(() => { api<any>('/integrations/cloudflare').then((r) => { if (r?.provider) loadZones(); else setConnected(false); }).catch(() => setConnected(false)); }, []);
  useEffect(() => { if (zoneId) api<any[]>(`/integrations/cloudflare/zones/${zoneId}/dns`).then(setRecords).catch((e) => setErr(e.message)); }, [zoneId]);
  if (loading) return null;

  async function connect() {
    setErr(''); setStatus('');
    try { await api('/integrations/cloudflare', { method: 'POST', body: JSON.stringify({ apiToken: cfToken.trim() }) }); setCfToken(''); setStatus('Cloudflare token saved.'); await loadZones(); }
    catch (e: any) { setErr(e.message); }
  }
  async function addRecord() {
    if (!zoneId || !form.name || !form.content) return;
    setErr(''); setStatus('');
    try { await api(`/integrations/cloudflare/zones/${zoneId}/dns`, { method: 'POST', body: JSON.stringify(form) }); setForm({ ...form, name: '', content: '' }); setStatus('DNS record created in Cloudflare.'); setRecords(await api<any[]>(`/integrations/cloudflare/zones/${zoneId}/dns`)); }
    catch (e: any) { setErr(e.message); }
  }

  return (
    <AppShell variant={isAdmin ? 'admin' : 'player'}>
      <PageHeader title="Cloudflare" subtitle="Connect your own Cloudflare account to manage DNS for game domains." />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      {connected === null ? <Spinner /> : !connected ? (
        <div className="grid lg:grid-cols-2 gap-4">
          <Card title="Connect Cloudflare">
            <div className="space-y-3">
              <Field label="Cloudflare API token" hint="Needs Zone:Read and DNS:Edit permissions."><input className="sp-input" type="password" value={cfToken} onChange={(e) => setCfToken(e.target.value)} /></Field>
              <button className="sp-btn sp-btn-primary" disabled={!cfToken.trim()} onClick={connect}>Save token</button>
            </div>
          </Card>
          <Card title="Security"><Notice>Your token is encrypted in the database and is only decrypted on the API server for Cloudflare API requests.</Notice></Card>
        </div>
      ) : (
        <>
          <Card className="mb-4">
            <div className="flex flex-wrap gap-2 items-end">
              <div className="min-w-[240px]"><Field label="Zone"><select className="sp-input" value={zoneId} onChange={(e) => setZoneId(e.target.value)}>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></Field></div>
              <button className="sp-btn sp-btn-danger text-xs" onClick={async () => { if (confirm('Disconnect Cloudflare?')) { await api('/integrations/cloudflare', { method: 'DELETE' }).catch(() => {}); setConnected(false); setZones([]); setRecords([]); } }}>Disconnect</button>
            </div>
          </Card>
          <Card title="Create DNS record" className="mb-4">
            <div className="grid sm:grid-cols-5 gap-2 items-end">
              <Field label="Type"><select className="sp-input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV'].map((t) => <option key={t}>{t}</option>)}</select></Field>
              <Field label="Name"><input className="sp-input" placeholder="play" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label="Content"><input className="sp-input font-mono text-xs" value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} /></Field>
              <Field label="TTL"><input className="sp-input" type="number" value={form.ttl} onChange={(e) => setForm({ ...form, ttl: +e.target.value })} /></Field>
              <button className="sp-btn sp-btn-primary text-xs" onClick={addRecord}>Create</button>
            </div>
          </Card>
          <Card title="DNS records">
            {records.length === 0 ? <Empty title="No records in this zone" icon="☁" /> : (
              <Table headers={['Type', 'Name', 'Content', 'Proxied', 'TTL', '']}>
                {records.map((r) => (
                  <tr key={r.id}>
                    <td className="font-mono text-xs">{r.type}</td><td>{r.name}</td>
                    <td className="font-mono text-xs truncate max-w-[240px]">{r.content}</td>
                    <td>{r.proxied ? 'yes' : 'no'}</td><td>{r.ttl === 1 ? 'auto' : r.ttl}</td>
                    <td className="text-right"><button className="text-xs text-danger" onClick={async () => { if (confirm('Delete record?')) { try { await api(`/integrations/cloudflare/zones/${zoneId}/dns/${r.id}`, { method: 'DELETE' }); setRecords(await api<any[]>(`/integrations/cloudflare/zones/${zoneId}/dns`)); } catch (e: any) { setErr(e.message); } } }}>Delete</button></td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </>
      )}
    </AppShell>
  );
}
