'use client';
import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function DomainsPage() {
  const { token } = useAuth();
  const [domains, setDomains] = useState<any[]>([]);
  const [hostname, setHostname] = useState('');
  const [type, setType] = useState('game');

  const load = async () => {
    if (!token) return;
    const data = await api<any[]>('/domains', { headers: { Authorization: `Bearer ${token}` } });
    setDomains(data);
  };
  useEffect(() => { load(); }, [token]);

  async function create() {
    if (!token || !hostname) return;
    await api('/domains', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ hostname, type }) });
    setHostname('');
    load();
  }

  async function verify(id: string) {
    if (!token) return;
    await api(`/domains/${id}/verify`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    load();
  }

  async function remove(id: string) {
    if (!token) return;
    await api(`/domains/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    load();
  }

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-6">Domains</h1>
        <div className="bg-surface p-4 rounded-xl mb-6 space-y-3">
          <h2 className="font-semibold">Add domain</h2>
          <input className="w-full bg-background p-2 rounded" placeholder="example.com" value={hostname} onChange={(e) => setHostname(e.target.value)} />
          <select className="bg-background p-2 rounded" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="game">game</option>
            <option value="panel">panel</option>
            <option value="node">node</option>
          </select>
          <button onClick={create} className="bg-accent text-white px-4 py-2 rounded-lg">Add</button>
        </div>
        <div className="space-y-3">
          {domains.map((d) => (
            <div key={d.id} className="bg-surface p-4 rounded-xl flex justify-between items-center">
              <div>
                <div className="font-semibold">{d.hostname}</div>
                <div className="text-sm text-foreground/60">{d.type} — {d.verified ? 'verified' : 'unverified'}</div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => verify(d.id)} className="text-sm underline">Verify</button>
                <button onClick={() => remove(d.id)} className="text-sm text-red-400">Delete</button>
              </div>
            </div>
          ))}
          {domains.length === 0 && <p className="text-foreground/60">No domains.</p>}
        </div>
      </main>
    </div>
  );
}