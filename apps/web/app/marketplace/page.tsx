'use client';
import { useEffect, useState } from 'react';
import Sidebar from '@/components/Sidebar';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

export default function MarketplacePage() {
  const { token } = useAuth();
  const [provider, setProvider] = useState('modrinth');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [project, setProject] = useState<any>(null);
  const [versions, setVersions] = useState<any[]>([]);
  const [servers, setServers] = useState<any[]>([]);
  const [serverId, setServerId] = useState('');
  const [type, setType] = useState('plugin');
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (!token) return;
    api<any[]>('/servers', { headers: { Authorization: `Bearer ${token}` } }).then((s) => { setServers(s); if (s.length) setServerId(s[0].id); }).catch(() => {});
  }, [token]);

  async function search() {
    if (!token) return;
    const data = await api<any[]>(`/marketplace/search?provider=${provider}&query=${encodeURIComponent(query)}&limit=20`, { headers: { Authorization: `Bearer ${token}` } });
    setResults(data);
    setProject(null);
    setVersions([]);
  }

  async function openProject(p: any) {
    if (!token) return;
    const proj = await api<any>(`/marketplace/projects/${provider}/${p.id}`, { headers: { Authorization: `Bearer ${token}` } });
    setProject(proj);
    const vs = await api<any[]>(`/marketplace/projects/${provider}/${p.id}/versions`, { headers: { Authorization: `Bearer ${token}` } });
    setVersions(vs);
  }

  async function install(v: any) {
    if (!token || !serverId) return;
    setStatus('Installing...');
    try {
      await api(`/servers/${serverId}/marketplace/install`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ provider, projectId: project?.id ?? v.projectId, versionId: v.id, type }),
      });
      setStatus('Installed');
    } catch (e: any) {
      setStatus(e.message || 'Failed');
    }
  }

  return (
    <div className="flex">
      <Sidebar />
      <main className="flex-1 p-8">
        <h1 className="text-2xl font-bold mb-6">Marketplace</h1>
        <div className="bg-surface p-4 rounded-xl mb-6 space-y-3">
          <div className="flex gap-2">
            <select className="bg-background p-2 rounded" value={provider} onChange={(e) => setProvider(e.target.value)}>
              <option value="modrinth">Modrinth</option>
              <option value="curseforge">CurseForge</option>
            </select>
            <input className="flex-1 bg-background p-2 rounded" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} />
            <button onClick={search} className="bg-accent text-white px-4 py-2 rounded-lg">Search</button>
          </div>
          <div className="flex gap-2">
            <select className="bg-background p-2 rounded" value={serverId} onChange={(e) => setServerId(e.target.value)}>
              {servers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select className="bg-background p-2 rounded" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="plugin">plugin</option>
              <option value="mod">mod</option>
            </select>
          </div>
          {status && <p className="text-sm">{status}</p>}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            {results.map((r) => (
              <button key={r.id} onClick={() => openProject(r)} className="w-full text-left bg-surface p-3 rounded-xl hover:bg-white/5">
                <div className="font-semibold">{r.title}</div>
                <div className="text-xs text-foreground/60">{r.description?.slice(0, 80)}</div>
              </button>
            ))}
          </div>
          <div className="space-y-2">
            {project && <h2 className="font-semibold">{project.title || project.name}</h2>}
            {versions.slice(0, 15).map((v) => (
              <div key={v.id} className="bg-surface p-3 rounded-xl flex justify-between">
                <div className="text-sm">{v.name || v.versionNumber} {v.filename}</div>
                <button onClick={() => install(v)} className="text-sm text-accent">Install</button>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}