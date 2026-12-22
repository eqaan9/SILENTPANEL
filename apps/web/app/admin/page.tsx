'use client';
import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function AdminPage() {
  const { token } = useAuth();
  const [overview, setOverview] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);

  useEffect(() => {
    if (!token) return;
    const h = { Authorization: `Bearer ${token}` };
    api('/admin/overview', { headers: h }).then(setOverview).catch(() => {});
    api<any[]>('/admin/users', { headers: h }).then(setUsers).catch(() => {});
    api<any[]>('/admin/audit-logs', { headers: h }).then(setLogs).catch(() => {});
  }, [token]);

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-6">Admin</h1>
        {overview && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <div className="bg-surface p-4 rounded-xl"><div className="text-sm text-foreground/60">Users</div><div className="text-2xl font-bold">{overview.users}</div></div>
            <div className="bg-surface p-4 rounded-xl"><div className="text-sm text-foreground/60">Nodes</div><div className="text-2xl font-bold">{overview.nodes}</div></div>
            <div className="bg-surface p-4 rounded-xl"><div className="text-sm text-foreground/60">Servers</div><div className="text-2xl font-bold">{overview.servers}</div></div>
            <div className="bg-surface p-4 rounded-xl"><div className="text-sm text-foreground/60">Running</div><div className="text-2xl font-bold text-green-400">{overview.runningServers}</div></div>
          </div>
        )}
        <div className="bg-surface p-4 rounded-xl mb-6">
          <h2 className="font-semibold mb-3">Users</h2>
          <ul className="space-y-1 text-sm">
            {users.map((u) => (
              <li key={u.id} className="flex justify-between">
                <span>{u.username} ({u.email})</span>
                <span className="text-foreground/60">{u.role?.name}{u.suspended ? ' — suspended' : ''}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="bg-surface p-4 rounded-xl">
          <h2 className="font-semibold mb-3">Audit log</h2>
          <ul className="space-y-1 text-sm">
            {logs.map((l) => (
              <li key={l.id} className="flex justify-between">
                <span>{l.action} — {l.resource}</span>
                <span className="text-foreground/60">{new Date(l.createdAt).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        </div>
      </main>
    </div>
  );
}
