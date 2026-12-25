import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Box,
  Download,
  ExternalLink,
  PackagePlus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Chip } from '@/components/ui/badges-reexport'
import { EmptyState } from '@/components/ui/helpers'
import { api } from '@/lib/api'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { formatDateTime } from '@/lib/utils'
import type { Server } from '@/types'

interface ProjectHit {
  provider: string
  id: string
  slug?: string
  title: string
  description?: string
  author?: string
  downloads?: number
  iconUrl?: string
  categories?: string[]
  versions?: string[]
}

interface ProjectVersion {
  id: string
  name?: string
  versionNumber?: string
  gameVersions?: string[]
  loaders?: string[]
  filename?: string
}

interface InstalledRecord {
  id: string
  provider: string
  projectId: string
  versionId: string
  name: string
  installedAt?: string
  manual?: boolean
  path?: string
  kind?: 'plugin' | 'mod'
}

function serverLoader(server: Server): { kind: 'plugin' | 'mod' | null; loader: string } {
  if (server.software === 'Paper' || server.software === 'Purpur') return { kind: 'plugin', loader: server.software === 'Purpur' ? 'purpur' : 'paper' }
  if (server.software === 'Fabric') return { kind: 'mod', loader: 'fabric' }
  if (server.software === 'Forge') return { kind: 'mod', loader: 'forge' }
  return { kind: null, loader: '' }
}

export function AddonsTab({ server }: { server: Server }) {
  const { refresh } = useData()
  const toast = useToast()
  const { kind, loader } = useMemo(() => serverLoader(server), [server.software])
  const [provider, setProvider] = useState<'modrinth' | 'curseforge'>('modrinth')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<ProjectHit[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [selected, setSelected] = useState<ProjectHit | null>(null)
  const [versions, setVersions] = useState<ProjectVersion[]>([])
  const [versionsLoading, setVersionsLoading] = useState(false)
  const [versionsError, setVersionsError] = useState<string | null>(null)
  const [selectedVersion, setSelectedVersion] = useState('')
  const [installing, setInstalling] = useState(false)
  const [installError, setInstallError] = useState<string | null>(null)
  const [installed, setInstalled] = useState<InstalledRecord[]>([])
  const [manualJars, setManualJars] = useState<InstalledRecord[]>([])
  const [removeTarget, setRemoveTarget] = useState<InstalledRecord | null>(null)
  const [removing, setRemoving] = useState(false)
  const [jarBusy, setJarBusy] = useState(false)
  const jarRef = useRef<HTMLInputElement>(null)

  const loadInstalled = useCallback(async () => {
    try {
      const [plugins, mods, pluginFiles, modFiles] = await Promise.all([
        api<any[]>(`/servers/${server.id}/installed-plugins`).catch(() => []),
        api<any[]>(`/servers/${server.id}/installed-mods`).catch(() => []),
        kind === 'plugin' ? api<any[]>(`/servers/${server.id}/files?path=/plugins`).catch(() => []) : Promise.resolve([]),
        kind === 'mod' ? api<any[]>(`/servers/${server.id}/files?path=/mods`).catch(() => []) : Promise.resolve([]),
      ])
      const records: InstalledRecord[] = [
        ...(plugins ?? []).map((p: any) => ({ ...p, kind: 'plugin' as const })),
        ...(mods ?? []).map((m: any) => ({ ...m, kind: 'mod' as const })),
      ] as any
      setInstalled(records)
      const dir = kind === 'plugin' ? '/plugins' : '/mods'
      const files = kind === 'plugin' ? pluginFiles : modFiles
      const knownNames = new Set(records.map((r) => r.name))
      setManualJars(
        (files ?? [])
          .filter((f: any) => !f.isDir && String(f.name).toLowerCase().endsWith('.jar') && !knownNames.has(f.name))
          .map((f: any) => ({
            id: `manual:${f.path}`,
            provider: 'manual',
            projectId: '',
            versionId: '',
            name: f.name,
            installedAt: f.modified ? new Date(f.modified * 1000).toISOString() : undefined,
            manual: true,
            path: f.path || `${dir}/${f.name}`,
          })),
      )
    } catch {
      // Keep the previous list if one of the requests failed.
    }
  }, [kind, server.id])

  useEffect(() => {
    void loadInstalled()
  }, [loadInstalled])

  const runSearch = async () => {
    if (!kind) return
    setSearching(true)
    setSearchError(null)
    try {
      const params = new URLSearchParams({ provider, query: query.trim(), type: kind, loader, gameVersion: server.version, limit: '20' })
      const res = await api<ProjectHit[]>(`/marketplace/search?${params.toString()}`)
      setResults(Array.isArray(res) ? res : [])
    } catch (cause) {
      setResults([])
      setSearchError(cause instanceof Error ? cause.message : 'Search failed.')
    } finally {
      setSearching(false)
    }
  }

  useEffect(() => {
    if (!kind) return
    void runSearch()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, provider, loader, server.version])

  const openProject = async (project: ProjectHit) => {
    setSelected(project)
    setVersions([])
    setSelectedVersion('')
    setInstallError(null)
    setVersionsLoading(true)
    setVersionsError(null)
    try {
      const params = new URLSearchParams({ gameVersion: server.version, loader })
      const res = await api<ProjectVersion[]>(`/marketplace/projects/${project.provider}/${project.id}/versions?${params.toString()}`)
      setVersions(Array.isArray(res) ? res : [])
      if (Array.isArray(res) && res[0]) setSelectedVersion(String(res[0].id))
    } catch (cause) {
      setVersionsError(cause instanceof Error ? cause.message : 'Could not load versions.')
    } finally {
      setVersionsLoading(false)
    }
  }

  const install = async () => {
    if (!selected || !kind || installing) return
    if (!selectedVersion) {
      setInstallError('Choose a compatible version first.')
      return
    }
    setInstalling(true)
    setInstallError(null)
    try {
      await api(`/servers/${server.id}/marketplace/install`, {
        method: 'POST',
        body: {
          provider: selected.provider,
          projectId: selected.id,
          versionId: selectedVersion,
          type: kind,
          gameVersion: server.version,
          loader,
        },
      })
      toast.success('Add-on installed', `${selected.title} was downloaded to the server. Restart the server to load it.`)
      setSelected(null)
      await loadInstalled()
      await refresh()
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Install failed.'
      setInstallError(message)
      toast.error('Install failed', message)
    } finally {
      setInstalling(false)
    }
  }

  const uninstall = async () => {
    if (!removeTarget || removing) return
    const target = removeTarget
    setRemoving(true)
    try {
      if (target.manual && target.path) {
        await api(`/servers/${server.id}/files?path=${encodeURIComponent(target.path)}`, { method: 'DELETE' })
      } else {
        const endpoint = target.kind === 'plugin' ? 'installed-plugins' : 'installed-mods'
        await api(`/servers/${server.id}/${endpoint}/${target.id}`, { method: 'DELETE' })
      }
      toast.success('Add-on removed', `${target.name} was deleted from the server. Restart to unload it.`)
      setRemoveTarget(null)
      await loadInstalled()
    } catch (cause) {
      toast.error('Remove failed', cause instanceof Error ? cause.message : 'Could not remove the add-on.')
    } finally {
      setRemoving(false)
    }
  }

  const uploadJar = async (file: File) => {
    if (!kind) {
      toast.error('JAR upload not supported', 'This server software does not load plugins or mods.')
      return
    }
    if (!file.name.toLowerCase().endsWith('.jar')) {
      toast.error('Invalid file', 'Only .jar files can be uploaded as add-ons.')
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('File too large', 'Panel uploads are limited to 10 MB. Use SFTP for larger JARs.')
      return
    }
    setJarBusy(true)
    const dir = kind === 'plugin' ? '/plugins' : '/mods'
    try {
      await api(`/servers/${server.id}/files/mkdir`, { method: 'POST', body: { path: dir } }).catch(() => {})
      const body = new FormData()
      body.append('file', file, file.name)
      await api(`/servers/${server.id}/files/upload?path=${encodeURIComponent(dir)}`, { method: 'POST', body })
      toast.success('JAR uploaded', `${file.name} was written to ${dir}. Restart the server to load it.`)
      await loadInstalled()
    } catch (cause) {
      toast.error('Upload failed', cause instanceof Error ? cause.message : 'Could not upload the JAR.')
    } finally {
      setJarBusy(false)
    }
  }

  const installedWithManual = useMemo(() => [...installed, ...manualJars], [installed, manualJars])

  if (!kind) {
    return (
      <div className="panel p-6" role="tabpanel" id="panel-addons" aria-labelledby="tab-addons">
        <EmptyState
          icon={<Box />}
          title="Add-ons are not available for Vanilla"
          description="Vanilla servers do not load plugins or mods. Use Paper or Purpur for plugins, or Fabric and Forge for mods. Server software can be changed only by creating a new server with the installer."
          className="border-0 bg-transparent py-4"
        />
      </div>
    )
  }

  const projectUrl = (project: ProjectHit) =>
    project.provider === 'modrinth'
      ? `https://modrinth.com/project/${project.slug || project.id}`
      : kind === 'plugin'
        ? `https://www.curseforge.com/minecraft/bukkit-plugins/${project.slug || ''}`
        : `https://www.curseforge.com/minecraft/mc-mods/${project.slug || ''}`

  return (
    <div className="space-y-4" role="tabpanel" id="panel-addons" aria-labelledby="tab-addons">
      <section className="panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-9 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary"><Box className="size-4" aria-hidden="true" /></span>
            <div>
              <h2 className="section-title">{kind === 'plugin' ? 'Plugin' : 'Mod'} browser</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Search {provider === 'modrinth' ? 'Modrinth' : 'CurseForge'} for {kind}s compatible with {server.software} {server.version}. Version filtering uses the loader “{loader}”.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={provider} onChange={(event) => setProvider(event.target.value as 'modrinth' | 'curseforge')} aria-label="Add-on provider" className="h-9 w-[140px]">
              <option value="modrinth">Modrinth</option>
              <option value="curseforge">CurseForge</option>
            </Select>
            <Button variant="secondary" size="sm" onClick={() => jarRef.current?.click()} loading={jarBusy}>
              {!jarBusy ? <Upload className="size-3.5" aria-hidden="true" /> : null}
              Upload JAR
            </Button>
            <input ref={jarRef} type="file" accept=".jar" className="hidden" aria-hidden="true" tabIndex={-1} onChange={(event) => { const f = event.target.files?.[0]; event.target.value = ''; if (f) void uploadJar(f) }} />
          </div>
        </div>

        <form onSubmit={(event) => { event.preventDefault(); void runSearch() }} className="mt-4 flex flex-wrap gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${kind}s…`} aria-label={`Search ${kind}s`} className="pl-9" />
          </div>
          <Button type="submit" variant="primary" loading={searching}>
            {!searching ? <Search className="size-4" aria-hidden="true" /> : null} Search
          </Button>
          <Button type="button" variant="secondary" onClick={() => void runSearch()} loading={searching} aria-label="Refresh results">
            {!searching ? <RefreshCw className="size-3.5" aria-hidden="true" /> : null}
          </Button>
        </form>

        {searchError ? (
          <div role="alert" className="mt-3 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3.5 py-3 text-xs text-danger">
            {searchError}
            {provider === 'curseforge' ? ' Add a CurseForge API key on the backend (CURSEFORGE_API_KEY) or use Modrinth.' : ''}
          </div>
        ) : null}

        <div className="mt-4">
          {searching && results.length === 0 ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {[0, 1, 2, 3].map((row) => <div key={row} className="h-20 animate-pulse rounded-xl bg-secondary/50" />)}
            </div>
          ) : results.length === 0 ? (
            <p className="rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3.5 py-3 text-xs text-muted-foreground">
              No compatible {kind}s found for {server.software} {server.version}. Try a different search or provider.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {results.map((project) => (
                <button
                  key={`${project.provider}-${project.id}`}
                  type="button"
                  onClick={() => void openProject(project)}
                  className="flex items-start gap-3 rounded-[var(--radius-card)] border border-border bg-secondary/20 p-3 text-left transition-colors hover:border-primary/40 hover:bg-secondary/40"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-card">
                    {project.iconUrl ? <img src={project.iconUrl} alt="" className="size-10 object-cover" /> : <Box className="size-4 text-muted-foreground" aria-hidden="true" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-foreground">{project.title}</span>
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">{project.author || 'Unknown author'}{project.downloads ? ` · ${project.downloads.toLocaleString()} downloads` : ''}</span>
                    <span className="mt-1 line-clamp-2 block text-[11.5px] leading-relaxed text-muted-foreground">{project.description}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="section-title">Installed {kind}s</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Files in /{kind === 'plugin' ? 'plugins' : 'mods'} on the server. Restart the server after installing or removing add-ons.</p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void loadInstalled()}><RefreshCw className="size-3.5" aria-hidden="true" /> Refresh</Button>
        </div>

        {installedWithManual.length === 0 ? (
          <p className="mt-4 rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3.5 py-3 text-xs text-muted-foreground">No {kind}s are installed yet.</p>
        ) : (
          <div className="mt-4 divide-y divide-border rounded-[var(--radius-control)] border border-border">
            {installedWithManual.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {item.provider === 'manual' ? 'Manual JAR upload' : `Installed from ${item.provider}`}
                    {item.versionId ? ` · version ${item.versionId}` : ''}
                    {item.installedAt ? ` · ${formatDateTime(new Date(item.installedAt).getTime())}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {item.provider !== 'manual' ? <Chip tone="success" className="h-5">Managed</Chip> : <Chip tone="default" className="h-5">Manual</Chip>}
                  <Button variant="danger-ghost" size="sm" onClick={() => setRemoveTarget(item)}>
                    <Trash2 className="size-3.5" aria-hidden="true" /> Remove
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 flex items-start gap-2 text-[11.5px] leading-relaxed text-muted-foreground">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden="true" />
          Adding or removing {kind}s requires a server restart. Compatibility with your exact server build is not guaranteed by the provider; check the project page if the server fails to start.
        </p>
      </section>

      <Modal
        open={Boolean(selected)}
        onClose={() => (!installing ? setSelected(null) : undefined)}
        title={selected ? `Install ${selected.title}` : 'Install add-on'}
        description={selected ? `${selected.provider === 'modrinth' ? 'Modrinth' : 'CurseForge'} · ${kind} for ${server.software} ${server.version}` : undefined}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSelected(null)} disabled={installing}>Cancel</Button>
            <Button variant="primary" onClick={() => void install()} loading={installing} disabled={!selectedVersion || versionsLoading}>
              {!installing ? <PackagePlus className="size-4" aria-hidden="true" /> : null}
              {installing ? 'Downloading & installing…' : 'Install'}
            </Button>
          </>
        }
      >
        {selected ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-card">
                {selected.iconUrl ? <img src={selected.iconUrl} alt="" className="size-12 object-cover" /> : <Box className="size-5 text-muted-foreground" aria-hidden="true" />}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">{selected.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{selected.description}</p>
                <a href={projectUrl(selected)} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-primary hover:underline">
                  Open project page <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              </div>
            </div>

            {versionsLoading ? (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/25 px-3 py-2.5 text-xs text-muted-foreground"><RefreshCw className="size-3.5 animate-spin" aria-hidden="true" /> Loading compatible versions…</div>
            ) : versionsError ? (
              <div className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2.5 text-xs text-danger">{versionsError}</div>
            ) : versions.length === 0 ? (
              <div className="rounded-lg border border-warning/30 bg-warning/8 px-3 py-2.5 text-xs text-warning">
                No version of this project supports {server.software} {server.version}. Installation is blocked to avoid an incompatible {kind}.
              </div>
            ) : (
              <div>
                <label htmlFor="version-select" className="text-[13px] font-medium text-foreground">Compatible version</label>
                <Select id="version-select" value={selectedVersion} onChange={(event) => setSelectedVersion(event.target.value)} className="mt-1.5">
                  {versions.map((version) => (
                    <option key={version.id} value={version.id}>
                      {version.versionNumber || version.name || version.id}
                      {version.gameVersions?.length ? ` · ${version.gameVersions.slice(0, 3).join(', ')}` : ''}
                      {version.filename ? ` · ${version.filename}` : ''}
                    </option>
                  ))}
                </Select>
                <p className="mt-1.5 text-[11px] text-muted-foreground">Loaded {versions.length} compatible version{versions.length === 1 ? '' : 's'} directly from the provider API.</p>
              </div>
            )}

            {installError ? <div role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2.5 text-xs text-danger">{installError}</div> : null}

            <p className="rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3 py-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
              The panel downloads the artifact from the provider, writes it to /{kind === 'plugin' ? 'plugins' : 'mods'}, and records the install. The server may start briefly if it was stopped, so the file can be written through the agent. Restart the server after installation to load the {kind}.
            </p>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onClose={() => (!removing ? setRemoveTarget(null) : undefined)}
        onConfirm={() => uninstall()}
        title={`Remove ${removeTarget?.name ?? 'add-on'}?`}
        description="The JAR file is deleted from the server directory. The server must be restarted to unload it."
        confirmLabel={removing ? 'Removing…' : 'Remove'}
        tone="danger"
      />
    </div>
  )
}
