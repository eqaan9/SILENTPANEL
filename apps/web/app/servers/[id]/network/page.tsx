'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function NetworkPage() {
  const params = useParams();
  const id = params.id as string;
  const { token } = useAuth();
  const [tunnels, setTunnels] = useState<any[]>([]);
  const [secret, setSecret] = useState('');
  const [name, setName] = useState('Minecraft');
  const [port, setPort] = useState(25565);

  useEffect(() => {
    if (!token) return;
    api<any[]>(`/servers/${id}/tunnels`, { headers: { Authorization: `Bearer ${token}` } })
      .then(setTunnels).catch(() => {});
  }, [token, id]);

  async function connectPlayit() {
    if (!token || !secret) return;
    await api('/integrations/playit', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ secretKey: secret }),
    });
    setSecret('');
  }

  async function createTunnel() {
    if (!token) return;
    const t = await api<any>(`/servers/${id}/tunnels`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name, localPort: port, protocol: 'tcp' }),
    });
    setTunnels((prev) => [t, ...prev]);
  }

  async function removeTunnel(tid: string) {
    if (!token) return;
    await api(`/tunnels/${tid}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    setTunnels((prev) => prev.filter((t) => t.id !== tid));
  }

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-6">Network / Tunnels</h1>
        <div className="bg-surface p-4 rounded-xl mb-6 space-y-3">
          <h2 className="font-semibold">Connect Playit</h2>
          <input className="w-full bg-background p-2 rounded" placeholder="Playit agent secret key" value={secret} onChange={(e) => setSecret(e.target.value)} />
          <button onClick={connectPlayit} className="bg-accent text-white px-4 py-2 rounded-lg">Save key</button>
        </div>
        <div className="bg-surface p-4 rounded-xl mb-6 space-y-3">
          <h2 className="font-semibold">Create tunnel</h2>
          <input className="bg-background p-2 rounded" value={name} onChange={(e) => setName(e.target.value)} />
          <input type="number" className="bg-background p-2 rounded" value={port} onChange={(e) => setPort(Number(e.target.value))} />
          <button onClick={createTunnel} className="bg-accent text-white px-4 py-2 rounded-lg">Create</button>
        </div>
        <div className="space-y-3">
          {tunnels.map((t) => (
            <div key={t.id} className="bg-surface p-4 rounded-xl flex justify-between">
              <div>
                <div className="font-semibold">{t.hostname}:{t.port}</div>
                <div className="text-sm text-foreground/60">local:{t.localPort} — {t.status}</div>
              </div>
              <button onClick={() => removeTunnel(t.id)} className="text-red-400">Delete</button>
            </div>
          ))}
          {tunnels.length === 0 && <p className="text-foreground/60">No tunnels.</p>}
        </div>
      </main>
    </div>
  );
}