'use client';
import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function ServersPage() {
  const { token } = useAuth();
  const [servers, setServers] = useState<any[]>([]);

  useEffect(() => {
    if (!token) return;
    api<any[]>('/servers', { headers: { Authorization: `Bearer ${token}` } })
      .then(setServers).catch(() => {});
  }, [token]);

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-6 flex justify-between items-center">Servers <a href="/servers/new" className="text-sm bg-accent px-3 py-1 rounded">Create</a></h1>
        <div className="space-y-3">
          {servers.map((s) => (
            <div key={s.id} className="bg-surface p-4 rounded-xl flex justify-between">
              <div>
                <div className="font-semibold">{s.name}</div>
                <div className="text-sm text-foreground/60">{s.software} {s.version} — {s.state}</div>
              </div>
              <div className="text-sm text-foreground/60 flex gap-3">
                <span>{s.memoryMb} MB</span>
                <a href={`/servers/${s.id}/console`} className="underline">Console</a>
                <a href={`/servers/${s.id}/files`} className="underline">Files</a>
                <a href={`/servers/${s.id}/network`} className="underline">Network</a>
                <a href={`/servers/${s.id}/backups`} className="underline">Backups</a>
              </div>
            </div>
          ))}
          {servers.length === 0 && <p className="text-foreground/60">No servers.</p>}
        </div>
      </main>
    </div>
  );
}