import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info, RefreshCw, Rocket, Save } from 'lucide-react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/badges-reexport'
import { Field, Select } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import { useToast } from '@/store/ToastProvider'
import { useMinecraftVersions } from '@/hooks/useMinecraftVersions'
import { OperationProgress } from '@/features/servers/OperationProgress'
import type { Server } from '@/types'

type SoftwareOption = { id: string; name: string; description: string }

export function SoftwareVersionSection({ server, onUpdated }: { server: Server; onUpdated: () => Promise<void> | void }) {
  const toast = useToast()
  const [info, setInfo] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [software, setSoftware] = useState('')
  const [version, setVersion] = useState('')
  const [build, setBuild] = useState('')
  const [builds, setBuilds] = useState<{ id: string; channel?: string }[]>([])
  const [buildsLoading, setBuildsLoading] = useState(false)
  const [buildsError, setBuildsError] = useState<string | null>(null)
  const [preview, setPreview] = useState<any>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [backup, setBackup] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [operationId, setOperationId] = useState<string | null>(null)
  const previewSeq = useRef(0)

  const { versions, loading: versionsLoading, error: versionsError, refresh: refreshVersions } = useMinecraftVersions(software, Boolean(software))

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const res: any = await api(`/servers/${server.id}/software`)
      setInfo(res)
      setSoftware(String(res.current?.software ?? server.software).toLowerCase())
      setVersion(String(res.current?.version ?? server.version))
      setBuild(String(res.current?.build ?? ''))
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'Could not load software details.')
    } finally {
      setLoading(false)
    }
  }, [server.id, server.software, server.version])

  useEffect(() => { void load() }, [load])

  const softwareOptions: SoftwareOption[] = useMemo(() => info?.software ?? [
    { id: 'vanilla', name: 'Vanilla', description: 'Official Minecraft server' },
    { id: 'paper', name: 'Paper', description: 'High-performance plugin platform' },
    { id: 'purpur', name: 'Purpur', description: 'Paper fork' },
    { id: 'fabric', name: 'Fabric', description: 'Mod loader' },
    { id: 'forge', name: 'Forge', description: 'Mod loader' },
    { id: 'neoforge', name: 'NeoForge', description: 'Modern Forge-compatible mod loader' },
  ], [info])

  const showBuilds = ['paper', 'purpur', 'fabric', 'forge', 'neoforge'].includes(software)

  useEffect(() => {
    if (versions.length > 0 && !versions.includes(version)) setVersion(versions[0])
  }, [versions, version])

  useEffect(() => {
    let cancelled = false
    if (!showBuilds || !software || !version) {
      setBuilds([])
      setBuildsError(null)
      return
    }
    setBuildsLoading(true)
    setBuildsError(null)
    void api<any[]>(`/minecraft/builds?software=${encodeURIComponent(software)}&version=${encodeURIComponent(version)}`)
      .then((list) => { if (!cancelled) setBuilds(Array.isArray(list) ? list : []) })
      .catch((cause) => { if (!cancelled) { setBuilds([]); setBuildsError(cause instanceof Error ? cause.message : 'Build list unavailable.'); } })
      .finally(() => { if (!cancelled) setBuildsLoading(false) })
    return () => { cancelled = true }
  }, [software, version, showBuilds])

  useEffect(() => {
    if (!software || !version || versionsLoading) return
    const seq = ++previewSeq.current
    setPreviewLoading(true)
    setPreviewError(null)
    const timer = window.setTimeout(async () => {
      try {
        const res: any = await api(`/servers/${server.id}/software/preview`, {
          method: 'POST',
          body: { software, version, build: build || undefined },
        })
        if (seq === previewSeq.current) setPreview(res)
      } catch (cause) {
        if (seq === previewSeq.current) {
          setPreview(null)
          setPreviewError(cause instanceof Error ? cause.message : 'Could not check compatibility.')
        }
      } finally {
        if (seq === previewSeq.current) setPreviewLoading(false)
      }
    }, 300)
    return () => window.clearTimeout(timer)
  }, [server.id, software, version, build, versionsLoading])

  const currentSoftware = String(info?.current?.software ?? server.software).toLowerCase()
  const currentVersion = String(info?.current?.version ?? server.version)
  const currentBuild = String(info?.current?.build ?? '')
  const changed = software !== currentSoftware || version !== currentVersion || (build || '') !== currentBuild

  const apply = async () => {
    if (submitting) return
    setSubmitting(true)
    try {
      const res: any = await api(`/servers/${server.id}/software`, {
        method: 'POST',
        body: { software, version, build: build || undefined, confirm: true, backup },
      })
      setConfirmOpen(false)
      setOperationId(res.operationId)
      toast.success('Change started', 'The node is installing the selected software. Follow the progress below.')
    } catch (cause) {
      toast.error('Could not start the change', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return <section className="panel p-5 text-sm text-muted-foreground">Loading software details…</section>
  }
  if (loadError) {
    return (
      <section className="panel p-5">
        <p className="text-sm text-danger">{loadError}</p>
        <Button className="mt-3" variant="secondary" size="sm" onClick={() => void load()}>Retry</Button>
      </section>
    )
  }

  return (
    <div className="space-y-5">
      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="section-title">Minecraft software &amp; version</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
              Choose the server software and a real supported Minecraft release. Applying changes replaces the server software on the node and keeps your world, configuration, plugins, mods and backups.
            </p>
          </div>
          <Chip tone="primary">{currentSoftware} {currentVersion}</Chip>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-3">
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3.5">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Installed software</p>
            <p className="mt-1 text-sm font-semibold text-foreground">{info?.current?.software} {info?.current?.version}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Java {info?.current?.javaVersion ?? server.javaVersion ?? '—'}{info?.current?.build ? ` · build ${info.current.build}` : ''}</p>
          </div>
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3.5">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Installed add-ons</p>
            <p className="mt-1 text-sm font-semibold text-foreground">{info?.installed?.plugins?.length ?? 0} plugins · {info?.installed?.mods?.length ?? 0} mods</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Checked for compatibility warnings before changes.</p>
          </div>
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3.5">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">World folder</p>
            <p className="mt-1 text-sm font-semibold text-foreground">{info?.levelName ?? 'world'}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">World data is preserved by software changes.</p>
          </div>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-3">
          <Field label="Server software">
            <Select value={software} onChange={(event) => { setSoftware(event.target.value); setVersion(''); setBuild('') }} disabled={submitting}>
              {softwareOptions.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Minecraft version" hint={versionsError ?? `${versions.length || '…'} supported releases from provider`}>
            <div className="flex gap-1.5">
              <Select value={version} onChange={(event) => { setVersion(event.target.value); setBuild('') }} disabled={submitting || versionsLoading || versions.length === 0}>
                {versionsLoading ? <option value="">Loading versions…</option> : null}
                {!versionsLoading && versions.length === 0 ? <option value="">No versions available</option> : null}
                {versions.map((item) => <option key={item} value={item}>{item}</option>)}
              </Select>
              <Button type="button" variant="secondary" size="sm" onClick={() => void refreshVersions()} loading={versionsLoading} aria-label="Refresh versions">
                {!versionsLoading ? <RefreshCw className="size-3.5" aria-hidden="true" /> : null}
              </Button>
            </div>
          </Field>
          <Field label="Build" hint={showBuilds ? (buildsError ?? 'Choose a build or keep the latest automatic build.') : 'This platform does not publish selectable builds; the latest is used.'}>
            {showBuilds ? (
              <Select value={build} onChange={(event) => setBuild(event.target.value)} disabled={submitting || buildsLoading || builds.length === 0}>
                <option value="">Latest available build (automatic)</option>
                {builds.map((item) => (
                  <option key={item.id} value={item.id}>Build {item.id}{item.channel ? ` (${item.channel})` : ''}</option>
                ))}
              </Select>
            ) : (
              <p className="rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3 py-2 text-xs text-muted-foreground">Automatic latest release</p>
            )}
          </Field>
        </div>

        <div className="mt-5 rounded-[var(--radius-control)] border border-border bg-secondary/20 p-4">
          <p className="flex items-center gap-2 text-xs font-semibold text-foreground"><Info className="size-3.5 text-primary" aria-hidden="true" /> Compatibility preview</p>
          {previewLoading ? <p className="mt-2 text-xs text-muted-foreground">Checking compatibility…</p> : null}
          {previewError ? <p className="mt-2 text-xs text-danger">{previewError}</p> : null}
          {preview ? (
            <div className="mt-3 space-y-3 text-xs">
              <p className="text-muted-foreground">
                Target: <span className="font-medium text-foreground">{preview.to?.software} {preview.to?.version}</span>
                {preview.to?.javaVersion ? <> · Java {preview.to.javaVersion}</> : null}
                {preview.requiredJava ? <> · requires Java {preview.requiredJava}+</> : null}
                {preview.downgrade ? null : null}
              </p>
              {preview.warnings?.length ? (
                <ul className="space-y-1.5">
                  {preview.warnings.map((warning: string, index: number) => (
                    <li key={index} className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-warning">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                      <span>{warning}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="flex items-center gap-2 text-success"><CheckCircle2 className="size-3.5" aria-hidden="true" /> No compatibility warnings for this selection.</p>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                <p className="rounded-lg border border-border bg-card/60 px-3 py-2 text-muted-foreground"><span className="font-medium text-foreground">Kept:</span> {(preview.preserves ?? []).join(', ')}</p>
                <p className="rounded-lg border border-border bg-card/60 px-3 py-2 text-muted-foreground"><span className="font-medium text-foreground">Replaced:</span> {(preview.replaces ?? []).join(', ')}</p>
              </div>
            </div>
          ) : null}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">{changed ? 'You have unapplied software changes.' : 'The installed software matches your selection.'}</p>
          <Button variant="primary" onClick={() => setConfirmOpen(true)} disabled={!changed || submitting || versionsLoading || Boolean(versionsError && versions.length === 0)}>
            <Rocket className="size-4" aria-hidden="true" /> Apply changes
          </Button>
        </div>
      </section>

      {operationId ? (
        <OperationProgress
          serverId={server.id}
          operationId={operationId}
          title="Software installation progress"
          onFinished={async (op) => {
            await onUpdated()
            if (op.status === 'succeeded') toast.success('Software updated', 'The server software was installed on the node. Start the server to load it.')
            else toast.error('Software change failed', op.error ?? 'Check the operation log.')
          }}
        />
      ) : null}

      <Modal
        open={confirmOpen}
        onClose={() => (!submitting ? setConfirmOpen(false) : undefined)}
        title="Apply software change"
        description="Review the proposed change before the node installs it."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={submitting}>Cancel</Button>
            <Button variant="primary" onClick={() => void apply()} loading={submitting}>
              {!submitting ? <Save className="size-4" aria-hidden="true" /> : null}
              {backup ? 'Back up and apply' : 'Apply changes'}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p>
            <span className="font-medium text-foreground">{info?.current?.software} {info?.current?.version}</span> →{' '}
            <span className="font-medium text-foreground">{software} {version}{build ? ` (build ${build})` : ''}</span>
            {preview?.to?.javaVersion ? <> · Java {preview.to.javaVersion}</> : null}
          </p>
          {preview?.warnings?.length ? (
            <ul className="list-inside list-disc space-y-1 rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs text-warning">
              {preview.warnings.map((warning: string, index: number) => <li key={index}>{warning}</li>)}
            </ul>
          ) : null}
          <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-secondary/25 p-3 text-xs">
            <input type="checkbox" checked={backup} onChange={(event) => setBackup(event.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" />
            <span>Create a safety backup before changing the software. Recommended for downgrades and platform changes.</span>
          </label>
          <p className="text-xs text-muted-foreground">World files, configuration, plugins/mods and backups are kept. Server software binaries are replaced and the container is recreated.</p>
        </div>
      </Modal>
    </div>
  )
}
