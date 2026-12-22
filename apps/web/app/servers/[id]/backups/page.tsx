'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function BackupsPage() {
  const params = useParams();
  const id = params.id as string;
  const { token } = useAuth();
  const [backups, setBackups] = useState<any[]>([]);
  const [name, setName] = useState('');

  const load = async () => {
    if (!token) return;
    const data = await api<any[]>(`/servers/${id}/backups`, { headers: { Authorization: `Bearer ${token}` } });
    setBackups(data);
  };
  useEffect(() => { load(); }, [token, id]);

  async function create() {
    if (!token) return;
    await api(`/servers/${id}/backups`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ name: name || undefined }) });
    setName('');
    load();
  }

  async function restore(bid: string) {
    if (!token) return;
    await api(`/servers/${id}/backups/${bid}/restore`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    load();
  }

  async function remove(bid: string) {
    if (!token) return;
    await api(`/servers/${id}/backups/${bid}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    load();
  }

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-6">Backups</h1>
        <div className="bg-surface p-4 rounded-xl mb-6 space-y-3">
          <input className="bg-background p-2 rounded" placeholder="Backup name" value={name} onChange={(e) => setName(e.target.value)} />
          <button onClick={create} className="bg-accent text-white px-4 py-2 rounded-lg">Create backup</button>
        </div>
        <div className="space-y-3">
          {backups.map((b) => (
            <div key={b.id} className="bg-surface p-4 rounded-xl flex justify-between items-center">
              <div>
                <div className="font-semibold">{b.name}</div>
                <div className="text-sm text-foreground/60">{b.status} — {b.location}</div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => restore(b.id)} className="text-sm underline">Restore</button>
                <button onClick={() => remove(b.id)} className="text-sm text-red-400">Delete</button>
              </div>
            </div>
          ))}
          {backups.length === 0 && <p className="text-foreground/60">No backups.</p>}
        </div>
      </main>
    </div>
  );
}