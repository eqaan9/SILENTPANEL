'use client';
import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function CloudflarePage() {
  const { token } = useAuth();
  const [cfToken, setCfToken] = useState('');
  const [zones, setZones] = useState<any[]>([]);
  const [zoneId, setZoneId] = useState('');
  const [records, setRecords] = useState<any[]>([]);
  const [type, setType] = useState('A');
  const [name, setName] = useState('');
  const [content, setContent] = useState('');
  const [ttl, setTtl] = useState(300);

  const loadZones = async () => {
    if (!token) return;
    try {
      const data = await api<any[]>('/integrations/cloudflare/zones', { headers: { Authorization: `Bearer ${token}` } });
      setZones(data);
      if (data.length && !zoneId) setZoneId(data[0].id);
    } catch {}
  };

  const loadRecords = async (z: string) => {
    if (!token || !z) return;
    const data = await api<any[]>(`/integrations/cloudflare/zones/${z}/dns`, { headers: { Authorization: `Bearer ${token}` } });
    setRecords(data);
  };

  useEffect(() => { loadZones(); }, [token]);
  useEffect(() => { if (zoneId) loadRecords(zoneId); }, [zoneId, token]);

  async function connect() {
    if (!token || !cfToken) return;
    await api('/integrations/cloudflare', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ apiToken: cfToken }) });
    setCfToken('');
    loadZones();
  }

  async function createRecord() {
    if (!token || !zoneId) return;
    await api(`/integrations/cloudflare/zones/${zoneId}/dns`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ type, name, content, ttl }),
    });
    setName(''); setContent('');
    loadRecords(zoneId);
  }

  async function deleteRecord(id: string) {
    if (!token || !zoneId) return;
    await api(`/integrations/cloudflare/zones/${zoneId}/dns/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    loadRecords(zoneId);
  }

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-6">Cloudflare</h1>
        <div className="bg-surface p-4 rounded-xl mb-6 space-y-3">
          <h2 className="font-semibold">Connect Cloudflare</h2>
          <input className="w-full bg-background p-2 rounded" placeholder="Cloudflare API token" value={cfToken} onChange={(e) => setCfToken(e.target.value)} />
          <button onClick={connect} className="bg-accent text-white px-4 py-2 rounded-lg">Save token</button>
        </div>
        <div className="bg-surface p-4 rounded-xl mb-6 space-y-3">
          <h2 className="font-semibold">Zone</h2>
          <select className="bg-background p-2 rounded" value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
            {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>
        </div>
        <div className="bg-surface p-4 rounded-xl mb-6 space-y-3">
          <h2 className="font-semibold">Create DNS record</h2>
          <select className="bg-background p-2 rounded" value={type} onChange={(e) => setType(e.target.value)}>
            <option>A</option><option>AAAA</option><option>CNAME</option><option>TXT</option><option>MX</option>
          </select>
          <input className="bg-background p-2 rounded" placeholder="name" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="bg-background p-2 rounded" placeholder="content" value={content} onChange={(e) => setContent(e.target.value)} />
          <input type="number" className="bg-background p-2 rounded" value={ttl} onChange={(e) => setTtl(Number(e.target.value))} />
          <button onClick={createRecord} className="bg-accent text-white px-4 py-2 rounded-lg">Create</button>
        </div>
        <div className="space-y-2">
          {records.map((r) => (
            <div key={r.id} className="bg-surface p-3 rounded-xl flex justify-between">
              <div className="text-sm">{r.type} {r.name} → {r.content} (ttl {r.ttl})</div>
              <button onClick={() => deleteRecord(r.id)} className="text-red-400 text-sm">Delete</button>
            </div>
          ))}
          {records.length === 0 && <p className="text-foreground/60">No records.</p>}
        </div>
      </main>
    </div>
  );
}