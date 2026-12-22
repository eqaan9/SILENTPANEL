'use client';
import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function MonitoringPage() {
  const { token } = useAuth();
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    if (!token) return;
    api<any>('/admin/monitoring', { headers: { Authorization: `Bearer ${token}` } }).then(setData).catch(() => {});
  }, [token]);

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-6">Monitoring</h1>
        {data && (
          <>
            <div className="grid grid-cols-2 gap-4 mb-6">
              {data.nodes.map((n: any) => (
                <div key={n.id} className="bg-surface p-4 rounded-xl">
                  <div className="font-semibold">{n.name}</div>
                  <div className="text-sm text-foreground/60">{n.status} — {n.servers} servers</div>
                </div>
              ))}
            </div>
            <div className="bg-surface p-4 rounded-xl">
              <h2 className="font-semibold mb-2">Servers by state</h2>
              {data.serversByState.map((s: any) => (
                <div key={s.state} className="text-sm">{s.state}: {s.count}</div>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}