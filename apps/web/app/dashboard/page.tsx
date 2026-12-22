'use client';
import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function DashboardPage() {
  const { token } = useAuth();
  const [servers, setServers] = useState<any[]>([]);
  const [nodes, setNodes] = useState<any[]>([]);

  useEffect(() => {
    if (!token) return;
    const h = { Authorization: `Bearer ${token}` };
    api<any[]>('/servers', { headers: h }).then(setServers).catch(() => {});
    api<any[]>('/nodes', { headers: h }).then(setNodes).catch(() => {});
  }, [token]);

  const online = servers.filter((s) => s.state === 'running').length;

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-6">Dashboard</h1>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <div className="bg-surface p-4 rounded-xl"><div className="text-sm text-foreground/60">Total servers</div><div className="text-2xl font-bold">{servers.length}</div></div>
          <div className="bg-surface p-4 rounded-xl"><div className="text-sm text-foreground/60">Online</div><div className="text-2xl font-bold text-green-400">{online}</div></div>
          <div className="bg-surface p-4 rounded-xl"><div className="text-sm text-foreground/60">Offline</div><div className="text-2xl font-bold text-red-400">{servers.length - online}</div></div>
          <div className="bg-surface p-4 rounded-xl"><div className="text-sm text-foreground/60">Nodes</div><div className="text-2xl font-bold">{nodes.length}</div></div>
        </div>
        <div className="bg-surface p-4 rounded-xl">
          <h2 className="font-semibold mb-3">Servers</h2>
          {servers.length === 0 && <p className="text-foreground/60 text-sm">No servers yet.</p>}
          <ul className="space-y-2">
            {servers.map((s) => (
              <li key={s.id} className="flex justify-between text-sm">
                <span>{s.name}</span>
                <span className="text-foreground/60">{s.state}</span>
              </li>
            ))}
          </ul>
        </div>
      </main>
    </div>
  );
}