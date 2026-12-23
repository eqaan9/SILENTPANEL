'use client';
import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function NodesPage() {
  const { token } = useAuth();
  const [nodes, setNodes] = useState<any[]>([]);
  const [enrollToken, setEnrollToken] = useState<string | null>(null);
  const [enrollCmd, setEnrollCmd] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    api<any[]>('/nodes', { headers: { Authorization: `Bearer ${token}` } })
      .then(setNodes).catch(() => {});
  }, [token]);

  async function generateToken() {
    if (!token) return;
    const res = await api<any>('/enrollment/tokens', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ expiresInMinutes: 60 }),
    });
    setEnrollToken(res.token);
    const base = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
    const panelUrl = base.startsWith('http') ? base : `${window.location.origin}${base}`;
    setEnrollCmd(`curl -fsSL https://raw.githubusercontent.com/eqaan9/SILENTPANEL/main/install.sh | sudo PANEL_URL=${panelUrl} ENROLLMENT_TOKEN=${res.token} PUBLIC_ADDRESS=<this-node-ip> bash -s -- install node`);
  }

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-6">Nodes</h1>
        <div className="mb-6">
          <button onClick={generateToken} className="bg-accent text-white px-4 py-2 rounded-lg">Generate enrollment token</button>
          {enrollToken && (
            <div className="mt-3 bg-surface p-4 rounded-xl text-sm space-y-2">
              <div><span className="text-foreground/60">Token:</span> {enrollToken}</div>
              {enrollCmd && <pre className="bg-black/40 p-3 rounded overflow-x-auto">{enrollCmd}</pre>}
            </div>
          )}
        </div>
        <div className="space-y-3">
          {nodes.map((n) => (
            <div key={n.id} className="bg-surface p-4 rounded-xl flex justify-between">
              <div>
                <div className="font-semibold">{n.name}</div>
                <div className="text-sm text-foreground/60">{n.publicAddress} — {n.status}</div>
              </div>
            </div>
          ))}
          {nodes.length === 0 && <p className="text-foreground/60">No nodes.</p>}
        </div>
      </main>
    </div>
  );
}