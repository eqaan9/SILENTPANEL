'use client';
import { useEffect, useState } from 'react';
import { api, fmtBytes } from '@/lib/api';
import { Badge, Card, Empty, ErrorNote, Field, Notice, Spinner } from './ui';

interface Props {
  serverId?: string;
  allowServerSelect?: boolean;
}

export default function Marketplace({ serverId: initialServerId, allowServerSelect = false }: Props) {
  const [provider, setProvider] = useState('modrinth');
  const [query, setQuery] = useState('');
  const [loader, setLoader] = useState('');
  const [gameVersion, setGameVersion] = useState('');
  const [type, setType] = useState<'plugin' | 'mod'>('plugin');
  const [results, setResults] = useState<any[] | null>(null);
  const [project, setProject] = useState<any>(null);
  const [versions, setVersions] = useState<any[]>([]);
  const [servers, setServers] = useState<any[]>([]);
  const [serverId, setServerId] = useState(initialServerId ?? '');
  const [installed, setInstalled] = useState<any[]>([]);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    if (allowServerSelect) {
      api<any[]>('/servers').then((s) => { setServers(s); if (!serverId && s.length) setServerId(s[0].id); }).catch(() => {});
    }
  }, [allowServerSelect]);

  const loadInstalled = () => {
    if (!serverId) { setInstalled([]); return; }
    Promise.all([
      api<any[]>(`/servers/${serverId}/installed-plugins`).catch(() => []),
      api<any[]>(`/servers/${serverId}/installed-mods`).catch(() => []),
    ]).then(([p, m]) => setInstalled([...p.map((x) => ({ ...x, kind: 'plugin' })), ...m.map((x) => ({ ...x, kind: 'mod' }))]));
  };
  useEffect(() => { loadInstalled(); }, [serverId]);

  async function search() {
    setError(''); setResults(null); setProject(null); setVersions([]);
    try {
      const qs = new URLSearchParams({ provider, query, limit: '20' });
      if (loader) qs.set('loader', loader);
      if (gameVersion) qs.set('gameVersion', gameVersion);
      setResults(await api<any[]>(`/marketplace/search?${qs.toString()}`));
    } catch (e: any) { setError(e.message); setResults([]); }
  }

  async function openProject(p: any) {
    setError(''); setStatus('');
    try {
      const proj = await api<any>(`/marketplace/projects/${provider}/${p.id}`);
      setProject({ ...proj, provider, id: p.id, title: p.title ?? proj.title });
      setVersions(await api<any[]>(`/marketplace/projects/${provider}/${p.id}/versions`));
    } catch (e: any) { setError(e.message); }
  }

  async function install(v: any) {
    if (!serverId) { setError('Select a server first'); return; }
    setBusy(v.id); setError(''); setStatus('Installing…');
    try {
      await api(`/servers/${serverId}/marketplace/install`, {
        method: 'POST',
        body: JSON.stringify({ provider, projectId: project?.id ?? v.projectId, versionId: v.id, type, ...(gameVersion ? { gameVersion } : {}), ...(loader ? { loader } : {}) }),
      });
      setStatus(`Installed ${v.filename || v.name || 'file'} to /${type === 'plugin' ? 'plugins' : 'mods'}. Restart the server to load it.`);
      loadInstalled();
    } catch (e: any) { setStatus(''); setError(e.message); }
    finally { setBusy(''); }
  }

  async function uninstall(item: any) {
    setError('');
    try {
      await api(`/servers/${serverId}/${item.kind === 'plugin' ? 'installed-plugins' : 'installed-mods'}/${item.id}`, { method: 'DELETE' });
      setStatus(`Removed ${item.name} from the server.`);
      loadInstalled();
    } catch (e: any) { setError(e.message); }
  }

  return (
    <div className="grid lg:grid-cols-[1fr_360px] gap-4">
      <div className="space-y-4">
        <Card title="Search Modrinth / CurseForge" subtitle="Files are downloaded and written to the server data volume through the node agent.">
          {allowServerSelect && (
            <div className="mb-3">
              <Field label="Target server">
                <select className="sp-input" value={serverId} onChange={(e) => setServerId(e.target.value)}>
                  <option value="">Select a server</option>
                  {servers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.state})</option>)}
                </select>
              </Field>
            </div>
          )}
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2">
            <select className="sp-input" value={provider} onChange={(e) => setProvider(e.target.value)}>
              <option value="modrinth">Modrinth</option>
              <option value="curseforge">CurseForge</option>
            </select>
            <input className="sp-input lg:col-span-2" placeholder="Search plugins and mods…" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} />
            <select className="sp-input" value={loader} onChange={(e) => setLoader(e.target.value)}>
              <option value="">Any loader</option>
              <option value="paper">Paper</option><option value="spigot">Spigot</option><option value="purpur">Purpur</option>
              <option value="fabric">Fabric</option><option value="forge">Forge</option><option value="velocity">Velocity</option>
            </select>
            <input className="sp-input" placeholder="Game version" value={gameVersion} onChange={(e) => setGameVersion(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center gap-3 mt-3">
            <div className="flex rounded-lg border border-border overflow-hidden">
              {(['plugin', 'mod'] as const).map((t) => (
                <button key={t} onClick={() => setType(t)} className={`px-3 py-1.5 text-xs capitalize ${type === t ? 'bg-primary text-white' : 'text-muted'}`}>{t}</button>
              ))}
            </div>
            <button onClick={search} className="sp-btn sp-btn-accent">Search</button>
            <span className="text-[11px] text-muted">Files over 5 MB are rejected.</span>
          </div>
          <div className="mt-3 space-y-2">
            <ErrorNote error={error} />
            {status && <Notice tone="success">{status}</Notice>}
          </div>
          <div className="mt-4">
            {results === null ? <Spinner label="Search results appear here" /> : results.length === 0 ? <Empty title="No results" hint="Try another query or provider." icon="⌂" /> : (
              <div className="grid sm:grid-cols-2 gap-2">
                {results.map((r) => (
                  <button key={r.id} onClick={() => openProject(r)} className="text-left sp-card-2 p-3 hover:border-primary/50 transition-colors flex gap-3">
                    <div className="w-10 h-10 rounded-lg bg-surface border border-border overflow-hidden shrink-0 grid place-items-center text-xs">{r.iconUrl ? <img src={r.iconUrl} alt="" className="w-full h-full object-cover" /> : '❖'}</div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{r.title}</div>
                      <div className="text-[11px] text-muted line-clamp-2">{r.description}</div>
                      <div className="text-[10px] text-muted mt-1">{r.author ? `${r.author} · ` : ''}{r.downloads != null ? `${Number(r.downloads).toLocaleString()} downloads` : ''}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      <div className="space-y-4">
        <Card title={project ? (project.title || project.name || 'Project') : 'Project versions'} subtitle={project ? `Select a version to install as ${type}` : 'Choose a result to view versions'}>
          {project ? (
            <div className="space-y-2 max-h-[320px] overflow-y-auto">
              {versions.slice(0, 25).map((v) => (
                <div key={v.id} className="sp-card-2 p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">{v.name || v.versionNumber}</div>
                    <div className="text-[10px] text-muted truncate">{v.filename || 'file'} {v.gameVersions?.[0] ? `· ${v.gameVersions.slice(0, 3).join(', ')}` : ''}</div>
                  </div>
                  <button disabled={busy === v.id} onClick={() => install(v)} className="sp-btn sp-btn-primary text-xs px-2.5 py-1">{busy === v.id ? '…' : 'Install'}</button>
                </div>
              ))}
              {versions.length === 0 && <div className="text-xs text-muted">No versions found for this project.</div>}
            </div>
          ) : (
            <div className="text-xs text-muted">Pick a plugin or mod from the search results.</div>
          )}
        </Card>
        <Card title="Installed on server" subtitle={serverId ? `Plugins and mods recorded for this server` : 'Select a server to manage installed files'}>
          {!serverId ? <div className="text-xs text-muted">No server selected.</div> : installed.length === 0 ? <div className="text-xs text-muted">No plugins or mods recorded yet.</div> : (
            <div className="space-y-2">
              {installed.map((p) => (
                <div key={`${p.kind}-${p.id}`} className="sp-card-2 p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">{p.name}</div>
                    <div className="text-[10px] text-muted">{p.kind} · {p.provider} · {new Date(p.installedAt).toLocaleDateString()}</div>
                  </div>
                  <button onClick={() => uninstall(p)} className="text-[11px] text-danger">Remove</button>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Notice>Marketplace downloads come directly from the provider. Always check that the plugin or mod supports your server software and version.</Notice>
      </div>
    </div>
  );
}
