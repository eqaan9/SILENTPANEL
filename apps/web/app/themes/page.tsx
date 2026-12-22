'use client';
import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function ThemesPage() {
  const { token } = useAuth();
  const [themes, setThemes] = useState<any[]>([]);
  const [active, setActive] = useState<any>(null);

  const load = async () => {
    if (!token) return;
    const ts = await api<any[]>('/themes', { headers: { Authorization: `Bearer ${token}` } });
    setThemes(ts);
    const me = await api<any>('/users/me/theme', { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
    setActive(me);
  };
  useEffect(() => { load(); }, [token]);

  async function install(id: string) {
    if (!token) return;
    await api('/themes/install', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ themeId: id }) });
    load();
  }

  async function activate(id: string) {
    if (!token) return;
    await api(`/themes/${id}/activate`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    load();
  }

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-6">Themes</h1>
        {active && <p className="mb-4 text-sm">Active: {active.theme?.name}</p>}
        <div className="grid grid-cols-2 gap-4">
          {themes.map((t) => (
            <div key={t.id} className="bg-surface p-4 rounded-xl space-y-2">
              <div className="font-semibold">{t.name}</div>
              <div className="text-xs text-foreground/60">{t.author} — v{t.version}</div>
              <div className="flex gap-2">
                <button onClick={() => install(t.id)} className="text-sm underline">Install</button>
                <button onClick={() => activate(t.id)} className="text-sm text-accent">Activate</button>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}