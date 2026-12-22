'use client';
import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function AllocationsPage() {
  const { token } = useAuth();
  const [allocs, setAllocs] = useState<any[]>([]);
  const [nodeId, setNodeId] = useState('');
  const [ip, setIp] = useState('0.0.0.0');
  const [port, setPort] = useState(25565);

  useEffect(() => {
    if (!token) return;
    api<any[]>('/allocations', { headers: { Authorization: `Bearer ${token}` } })
      .then(setAllocs).catch(() => {});
  }, [token]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    const res: any = await api('/allocations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ nodeId, ip, port }),
    });
    setAllocs((a) => [res, ...a]);
  }

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-6">Allocations</h1>
        <form onSubmit={create} className="bg-surface p-4 rounded-xl mb-6 flex gap-3 flex-wrap">
          <input className="p-2 rounded bg-background border border-white/10" placeholder="Node ID" value={nodeId} onChange={(e) => setNodeId(e.target.value)} />
          <input className="p-2 rounded bg-background border border-white/10" placeholder="IP" value={ip} onChange={(e) => setIp(e.target.value)} />
          <input className="p-2 rounded bg-background border border-white/10" type="number" placeholder="Port" value={port} onChange={(e) => setPort(+e.target.value)} />
          <button className="bg-primary px-4 py-2 rounded text-white">Add</button>
        </form>
        <div className="space-y-2">
          {allocs.map((a) => (
            <div key={a.id} className="bg-surface p-3 rounded-xl flex justify-between text-sm">
              <span>{a.ip}:{a.port}</span>
              <span className="text-foreground/60">{a.assigned ? `assigned ${a.serverId}` : 'free'}</span>
            </div>
          ))}
          {allocs.length === 0 && <p className="text-foreground/60">No allocations.</p>}
        </div>
      </main>
    </div>
  );
}
