'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Empty, ErrorNote, Field, Notice, Spinner } from './ui';

interface Props {
  serverId?: string;
  allowServerSelect?: boolean;
}

function compact(n: any) {
  const v = Number(n ?? 0);
  if (!Number.isFinite(v)) return '0';
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return String(v);
}

export default function Marketplace({ serverId: initialServerId, allowServerSelect = false }: Props) {
  const [provider, setProvider] = useState('modrinth');
  const [query, setQuery] = useState('');
  const [loader, setLoader] = useState('');
  const [gameVersion, setGameVersion] = useState('');
  const [type, setType] = useState<'plugin' | 'mod'>('plugin');
  const [results, setResults] = useState<any[] | null>(null);
  const [loadingResults, setLoadingResults] = useState(false);
  const [project, setProject] = useState<any>(null);
  const [versions, setVersions] = useState<any[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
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

  const loadInstalled = useCallback(() => {
    if (!serverId) { setInstalled([]); return; }
    Promise.all([
      api<any[]>(`/servers/${serverId}/installed-plugins`).catch(() => []),
      api<any[]>(`/servers/${serverId}/installed-mods`).catch(() => []),
    ]).then(([p, m]) => setInstalled([
      ...p.map((x: any) => ({ ...x, kind: 'plugin' })),
      ...m.map((x: any) => ({ ...x, kind: 'mod' })),
    ]));
  }, [serverId]);

  useEffect(() => { loadInstalled(); }, [loadInstalled]);

  const runSearch = useCallback(async (opts?: { provider?: string; type?: 'plugin' | 'mod'; query?: string; loader?: string; gameVersion?: string }) => {
    const p = opts?.provider ?? provider;
    const t = opts?.type ?? type;
    const q = opts?.query ?? query;
    const l = opts?.loader ?? loader;
    const gv = opts?.gameVersion ?? gameVersion;
    setLoadingResults(true); setError(''); setProject(null); setVersions([]);
    try {
      const qs = new URLSearchParams({ provider: p, query: q, limit: '16', type: t });
      if (l) qs.set('loader', l);
      if (gv) qs.set('gameVersion', gv);
      setResults(await api<any[]>(`/marketplace/search?${qs.toString()}`));
    } catch (e: any) {
      setError(e.message || 'Marketplace search failed');
      setResults([]);
    } finally {
      setLoadingResults(false);
    }
  }, [provider, type, query, loader, gameVersion]);

  // Load real popular projects on first render and when the provider/tab changes.
  useEffect(() => {
    runSearch({ query: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider, type, loader]);

  function switchType(next: 'plugin' | 'mod') {
    setType(next);
    setLoader('');
  }

  async function openProject(r: any) {
    setError(''); setStatus('');
    setProject({ ...r, provider });
    setVersions([]);
    setVersionsLoading(true);
    try {
      const qs = new URLSearchParams();
      if (loader) qs.set('loader', loader);
      if (gameVersion) qs.set('gameVersion', gameVersion);
      const list = await api<any[]>(`/marketplace/projects/${provider}/${r.id}/versions${qs.toString() ? `?${qs.toString()}` : ''}`);
      setVersions(list);
    } catch (e: any) {
      setError(e.message || 'Could not load versions');
    } finally {
      setVersionsLoading(false);
    }
  }

  async function installLatest(r: any) {
    if (!serverId) { setError('Select a server first.'); return; }
    setBusy(`latest-${r.id}`); setError(''); setStatus('');
    try {
      await api(`/servers/${serverId}/marketplace/install`, {
        method: 'POST',
        body: JSON.stringify({
          provider, projectId: r.id, type,
          ...(gameVersion ? { gameVersion } : {}),
          ...(loader ? { loader } : {}),
        }),
      });
      setStatus(`Installed ${r.title} (${type === 'plugin' ? 'plugins' : 'mods'} folder). Restart the server to load it.`);
      loadInstalled();
    } catch (e: any) {
      setError(e.message || 'Install failed');
    } finally {
      setBusy('');
    }
  }

  async function installVersion(v: any) {
    if (!serverId || !project) { setError('Select a server first.'); return; }
    setBusy(`v-${v.id}`); setError(''); setStatus('');
    try {
      await api(`/servers/${serverId}/marketplace/install`, {
        method: 'POST',
        body: JSON.stringify({
          provider, projectId: project.id, versionId: v.id, type,
          ...(gameVersion ? { gameVersion } : {}),
          ...(loader ? { loader } : {}),
        }),
      });
      setStatus(`Installed ${v.filename || v.name || 'file'} to /${type === 'plugin' ? 'plugins' : 'mods'}. Restart the server to load it.`);
      loadInstalled();
    } catch (e: any) {
      setError(e.message || 'Install failed');
    } finally {
      setBusy('');
    }
  }

  async function uninstall(item: any) {
    setError(''); setStatus('');
    try {
      await api(`/servers/${serverId}/${item.kind === 'plugin' ? 'installed-plugins' : 'installed-mods'}/${item.id}`, { method: 'DELETE' });
      setStatus(`Removed ${item.name} from the server.`);
      loadInstalled();
    } catch (e: any) {
      setError(e.message || 'Remove failed');
    }
  }

  const loaders = type === 'plugin'
    ? [['paper', 'Paper'], ['spigot', 'Spigot'], ['purpur', 'Purpur'], ['folia', 'Folia'], ['bukkit', 'Bukkit']]
    : [['fabric', 'Fabric'], ['forge', 'Forge'], ['neoforge', 'NeoForge'], ['quilt', 'Quilt']];

  return (
    <div className="space-y-4">
      <div className="sp-card overflow-hidden">
        <div className="sp-surface-glow p-4 sm:p-5 border-b border-border/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="sp-icon-tile">⌂</div>
              <div>
                <h2 className="text-base font-extrabold tracking-tight">Minecraft Marketplace</h2>
                <p className="text-xs text-muted">Real projects from Modrinth and CurseForge, installed through the node agent.</p>
              </div>
            </div>
            {allowServerSelect && (
              <div className="min-w-[220px]">
                <Field label="Target server">
                  <select className="sp-input" value={serverId} onChange={(e) => setServerId(e.target.value)}>
                    <option value="">Select a server</option>
                    {servers.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.state})</option>)}
                  </select>
                </Field>
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl border border-border overflow-hidden bg-background/40 p-1 gap-1">
              {(['plugin', 'mod'] as const).map((t) => (
                <button key={t} onClick={() => switchType(t)} className={`px-3.5 py-1.5 text-xs font-bold rounded-lg capitalize transition-colors ${type === t ? 'bg-gradient-to-r from-primary to-fuchsia-600 text-white shadow-[0_8px_20px_-12px_var(--primary)]' : 'text-muted hover:text-foreground'}`}>{t === 'plugin' ? 'Plugins' : 'Mods'}</button>
              ))}
            </div>
            <div className="flex rounded-xl border border-border overflow-hidden bg-background/40 p-1 gap-1">
              {[['modrinth', 'Modrinth'], ['curseforge', 'CurseForge']].map(([id, label]) => (
                <button key={id} onClick={() => setProvider(id)} className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${provider === id ? 'bg-primary/25 text-foreground' : 'text-muted hover:text-foreground'}`}>{label}</button>
              ))}
            </div>
          </div>

          <div className="mt-3 grid sm:grid-cols-2 lg:grid-cols-[1fr_170px_140px_auto] gap-2">
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted text-xs">⌕</span>
              <input className="sp-input pl-8" placeholder={`Search ${provider === 'modrinth' ? 'Modrinth' : 'CurseForge'} ${type}s…`} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && runSearch()} />
            </div>
            <select className="sp-input" value={loader} onChange={(e) => setLoader(e.target.value)}>
              <option value="">Any loader</option>
              {loaders.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <input className="sp-input" placeholder="Game version" value={gameVersion} onChange={(e) => setGameVersion(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && runSearch()} />
            <button onClick={() => runSearch()} className="sp-btn sp-btn-primary">Search</button>
          </div>
          <div className="mt-3 space-y-2">
            <ErrorNote error={error} />
            {status && <Notice tone="success">{status}</Notice>}
          </div>
        </div>

        <div className="p-4 sm:p-5">
          {loadingResults && results === null ? <Spinner label="Loading real marketplace projects…" /> : results === null ? <Spinner /> : results.length === 0 ? (
            <Empty title="No projects found" hint="Try another search term, loader or game version." icon="⌂" />
          ) : (
            <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {results.map((r) => (
                <div key={`${r.provider}-${r.id}`} className="sp-card-2 p-3 flex flex-col gap-2.5 hover:border-primary/45 transition-colors">
                  <button className="flex items-start gap-3 text-left flex-1" onClick={() => openProject(r)}>
                    <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary/25 to-surface2 border border-border overflow-hidden grid place-items-center shrink-0 text-lg font-extrabold">
                      {r.iconUrl ? <img src={r.iconUrl} alt="" className="w-full h-full object-cover" loading="lazy" /> : (r.title || '?').slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{r.title}</div>
                      <div className="text-[11px] text-muted truncate">{r.author || r.provider} · ⬇ {compact(r.downloads)}</div>
                      <div className="text-[11px] text-muted line-clamp-2 mt-1">{r.description}</div>
                    </div>
                  </button>
                  <div className="flex flex-wrap gap-1">
                    {(r.categories ?? []).slice(0, 2).map((c: string) => <Badge key={c} tone="primary">{c}</Badge>)}
                    {r.versions?.[0] && <Badge>{r.versions[0]}</Badge>}
                  </div>
                  <div className="flex items-center gap-2 pt-0.5">
                    <button className="sp-btn sp-btn-primary text-xs flex-1 py-1.5" disabled={busy === `latest-${r.id}` || !serverId} onClick={() => installLatest(r)}>
                      {busy === `latest-${r.id}` ? 'Installing…' : 'Install'}
                    </button>
                    <button className="sp-btn sp-btn-ghost text-xs px-2.5 py-1.5" onClick={() => openProject(r)} title="Choose a version">Versions</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {loadingResults && results !== null && (
            <div className="mt-3 text-center text-xs text-muted">Refreshing results…</div>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card
          title={project ? (project.title || 'Project') : 'Project versions'}
          subtitle={project ? `${project.provider} · ${project.author || 'Unknown author'} · choose a version to install as ${type}` : 'Click a project to view its versions and details'}
          action={project ? <button className="sp-btn sp-btn-ghost text-xs" onClick={() => { setProject(null); setVersions([]); }}>Close</button> : undefined}
        >
          {project ? (
            <>
              <div className="flex items-start gap-3 mb-3">
                <div className="w-12 h-12 rounded-xl bg-surface2 border border-border overflow-hidden grid place-items-center shrink-0">
                  {project.iconUrl ? <img src={project.iconUrl} alt="" className="w-full h-full object-cover" /> : '❖'}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold">{project.title}</div>
                  <div className="text-[11px] text-muted mt-0.5 line-clamp-2">{project.description}</div>
                  <div className="text-[11px] text-muted mt-1">⬇ {compact(project.downloads)} downloads · {project.provider}</div>
                </div>
              </div>
              {versionsLoading ? <Spinner label="Loading versions…" /> : versions.length === 0 ? <Notice tone="warning">No versions found for the current loader/game version filters. Clear the filters and try again.</Notice> : (
                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                  {versions.slice(0, 30).map((v) => (
                    <div key={v.id} className="sp-card-2 p-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{v.name || v.versionNumber || v.id}</div>
                        <div className="text-[10px] text-muted truncate">{v.filename || 'file'} {v.gameVersions?.[0] ? `· ${v.gameVersions.slice(0, 3).join(', ')}` : ''}</div>
                      </div>
                      <button disabled={busy === `v-${v.id}` || !serverId} onClick={() => installVersion(v)} className="sp-btn sp-btn-primary text-xs px-2.5 py-1">{busy === `v-${v.id}` ? '…' : 'Install'}</button>
                    </div>
                  ))}
                </div>
              )}
              {!serverId && <div className="mt-3"><Notice tone="warning">Select a target server before installing.</Notice></div>}
            </>
          ) : (
            <div className="text-xs text-muted py-3">Pick a plugin or mod card to open its versions. The <b className="text-foreground">Install</b> button installs the latest compatible version for the selected loader and game version.</div>
          )}
        </Card>

        <Card title="Installed on server" subtitle={serverId ? 'Plugins and mods recorded for this server' : 'Select a server to manage installed files'}>
          {!serverId ? <div className="text-xs text-muted py-2">No server selected.</div> : installed.length === 0 ? <div className="text-xs text-muted py-2">No plugins or mods recorded yet.</div> : (
            <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
              {installed.map((p) => (
                <div key={`${p.kind}-${p.id}`} className="sp-card-2 p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-lg bg-primary/15 border border-primary/25 grid place-items-center text-xs">{p.kind === 'plugin' ? '❖' : '✦'}</span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{p.name}</div>
                      <div className="text-[10px] text-muted capitalize">{p.kind} · {p.provider} · {new Date(p.installedAt).toLocaleDateString()}</div>
                    </div>
                  </div>
                  <button onClick={() => uninstall(p)} className="text-[11px] text-danger font-semibold">Remove</button>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3"><Notice>Files are downloaded from the provider and written to /plugins or /mods on the server data volume. Files over 5 MB are rejected. CurseForge needs an API key configured by an administrator; Modrinth works without a key.</Notice></div>
        </Card>
      </div>
    </div>
  );
}
