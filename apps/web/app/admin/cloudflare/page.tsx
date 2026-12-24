'use client';
import { useEffect, useState } from 'react';
import AdminPage from '@/components/AdminPage';
import { Card, Empty, ErrorNote, Field, Notice, PageHeader, Spinner, Table } from '@/components/ui';
import { api } from '@/lib/api';

export default function AdminCloudflarePage() {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [cfToken, setCfToken] = useState('');
  const [zones, setZones] = useState<any[]>([]);
  const [zoneId, setZoneId] = useState('');
  const [records, setRecords] = useState<any[]>([]);
  const [type, setType] = useState('A');
  const [name, setName] = useState('');
  const [content, setContent] = useState('');
  const [ttl, setTtl] = useState(300);
  const [proxied, setProxied] = useState(false);
  const [err, setErr] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);

  const loadZones = async () => {
    setErr('');
    try {
      const data = await api<any[]>('/integrations/cloudflare/zones');
      setZones(data);
      if (data.length) setZoneId((z) => z || data[0].id);
      setConnected(true);
    } catch (e: any) {
      setZones([]); setConnected(false);
    } finally { setLoading(false); }
  };
  const loadRecords = async (z: string) => {
    if (!z) { setRecords([]); return; }
    setErr('');
    try { setRecords(await api<any[]>(`/integrations/cloudflare/zones/${z}/dns`)); }
    catch (e: any) { setErr(e.message); setRecords([]); }
  };

  useEffect(() => {
    api<any>('/integrations/cloudflare').then((r) => { setConnected(Boolean(r?.provider)); if (r?.provider) loadZones(); else setLoading(false); }).catch(() => { setConnected(false); setLoading(false); });
  }, []);
  useEffect(() => { if (zoneId) loadRecords(zoneId); }, [zoneId]);

  async function connect() {
    if (!cfToken.trim()) return;
    setErr(''); setStatus('');
    try {
      await api('/integrations/cloudflare', { method: 'POST', body: JSON.stringify({ apiToken: cfToken.trim() }) });
      setCfToken(''); setStatus('Cloudflare token saved (encrypted at rest).'); setLoading(true); await loadZones();
    } catch (e: any) { setErr(e.message); }
  }

  async function disconnect() {
    if (!confirm('Remove the saved Cloudflare token for your account?')) return;
    try { await api('/integrations/cloudflare', { method: 'DELETE' }); setConnected(false); setZones([]); setRecords([]); setZoneId(''); setStatus('Cloudflare disconnected.'); }
    catch (e: any) { setErr(e.message); }
  }

  async function createRecord() {
    if (!zoneId) return;
    setErr(''); setStatus('');
    try {
      await api(`/integrations/cloudflare/zones/${zoneId}/dns`, { method: 'POST', body: JSON.stringify({ type, name, content, ttl, proxied }) });
      setName(''); setContent(''); setStatus('DNS record created in Cloudflare.'); await loadRecords(zoneId);
    } catch (e: any) { setErr(e.message); }
  }

  async function deleteRecord(id: string) {
    if (!confirm('Delete this DNS record from Cloudflare?')) return;
    try { await api(`/integrations/cloudflare/zones/${zoneId}/dns/${id}`, { method: 'DELETE' }); setStatus('DNS record deleted.'); await loadRecords(zoneId); }
    catch (e: any) { setErr(e.message); }
  }

  return (
    <AdminPage>
      <PageHeader title="Cloudflare" subtitle="Manage DNS for zones in your Cloudflare account with an API token." actions={connected ? <button className="sp-btn sp-btn-danger text-xs" onClick={disconnect}>Disconnect</button> : undefined} />
      <ErrorNote error={err} />
      {status && <div className="mb-3"><Notice tone="success">{status}</Notice></div>}
      {loading ? <Spinner /> : !connected ? (
        <div className="grid lg:grid-cols-2 gap-4">
          <Card title="Connect Cloudflare" subtitle="Token is stored encrypted with your integrations key and used only for Cloudflare API calls.">
            <div className="space-y-3">
              <Field label="Cloudflare API token" hint="Create a token with Zone:Read and DNS:Edit permissions."><input className="sp-input" type="password" placeholder="Paste API token" value={cfToken} onChange={(e) => setCfToken(e.target.value)} /></Field>
              <button className="sp-btn sp-btn-primary" disabled={!cfToken.trim()} onClick={connect}>Save token</button>
            </div>
          </Card>
          <Card title="What is verified">
            <Notice>Zones and DNS records are loaded live from the Cloudflare API. If the token is invalid or lacks permissions, the panel shows the Cloudflare error message. No placeholder zones are shown.</Notice>
          </Card>
        </div>
      ) : (
        <>
          <Card title="Zone" className="mb-4">
            <div className="grid sm:grid-cols-[260px_1fr] gap-3 items-end">
              <Field label="Cloudflare zone">
                <select className="sp-input" value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
                  {zones.map((z) => <option key={z.id} value={z.id}>{z.name} ({z.status})</option>)}
                </select>
              </Field>
              <div className="text-xs text-muted pb-2">{zones.length} zone(s) available from the Cloudflare API. <button className="sp-link" onClick={loadZones}>Reload zones</button></div>
            </div>
          </Card>
          <Card title="Create DNS record" className="mb-4">
            <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end">
              <Field label="Type"><select className="sp-input" value={type} onChange={(e) => setType(e.target.value)}>{['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV'].map((t) => <option key={t}>{t}</option>)}</select></Field>
              <Field label="Name"><input className="sp-input" placeholder="play or @domain" value={name} onChange={(e) => setName(e.target.value)} /></Field>
              <Field label="Content"><input className="sp-input font-mono text-xs" placeholder="203.0.113.10" value={content} onChange={(e) => setContent(e.target.value)} /></Field>
              <Field label="TTL"><input className="sp-input" type="number" min={1} value={ttl} onChange={(e) => setTtl(+e.target.value)} /></Field>
              <label className="flex items-center gap-2 text-xs pb-2"><input type="checkbox" checked={proxied} onChange={(e) => setProxied(e.target.checked)} /> Proxied</label>
              <button className="sp-btn sp-btn-primary text-xs" disabled={!name || !content} onClick={createRecord}>Create record</button>
            </div>
          </Card>
          <Card title="DNS records">
            {records.length === 0 ? <Empty title="No DNS records in this zone" icon="☁" /> : (
              <Table headers={['Type', 'Name', 'Content', 'Proxied', 'TTL', '']}>
                {records.map((r) => (
                  <tr key={r.id}>
                    <td className="font-mono text-xs">{r.type}</td>
                    <td>{r.name}</td>
                    <td className="font-mono text-xs max-w-[260px] truncate" title={r.content}>{r.content}</td>
                    <td>{r.proxied ? 'yes' : 'no'}</td>
                    <td>{r.ttl === 1 ? 'auto' : r.ttl}</td>
                    <td className="text-right"><button className="text-xs text-danger" onClick={() => deleteRecord(r.id)}>Delete</button></td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </>
      )}
    </AdminPage>
  );
}
