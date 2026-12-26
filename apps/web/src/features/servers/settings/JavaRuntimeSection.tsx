import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Cpu, RefreshCw } from 'lucide-react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/badges-reexport'
import { Modal } from '@/components/ui/modal'
import { useToast } from '@/store/ToastProvider'
import { OperationProgress } from '@/features/servers/OperationProgress'
import { cn } from '@/lib/utils'
import type { Server } from '@/types'

export function JavaRuntimeSection({ server, onUpdated }: { server: Server; onUpdated: () => Promise<void> | void }) {
  const toast = useToast()
  const [info, setInfo] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [operationId, setOperationId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res: any = await api(`/servers/${server.id}/java`)
      setInfo(res)
      setSelected(String(res.current?.javaVersion ?? ''))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load Java runtimes.')
    } finally {
      setLoading(false)
    }
  }, [server.id])

  useEffect(() => { void load() }, [load])

  const runtimes: any[] = info?.runtimes ?? []
  const current = info?.current
  const chosen = runtimes.find((r) => r.id === selected)
  const changed = Boolean(selected && selected !== String(current?.javaVersion ?? ''))

  const apply = async () => {
    if (submitting || !chosen) return
    setSubmitting(true)
    try {
      const res: any = await api(`/servers/${server.id}/java`, { method: 'POST', body: { javaVersion: selected, confirm: true } })
      setConfirmOpen(false)
      setOperationId(res.operationId)
      toast.success('Runtime update started', 'The node pulls the image when missing and recreates the container.')
    } catch (cause) {
      toast.error('Could not update Java runtime', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <section className="panel p-5 text-sm text-muted-foreground">Loading Java runtimes…</section>
  if (error) {
    return (
      <section className="panel p-5">
        <p className="text-sm text-danger">{error}</p>
        <Button className="mt-3" variant="secondary" size="sm" onClick={() => void load()}>Retry</Button>
      </section>
    )
  }

  return (
    <div className="space-y-5">
      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="section-title">Java runtime</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
              Select the Java runtime used by this server. The panel resolves the matching container image, pulls it on the node when missing, and recreates the container while preserving the persistent server volume.
            </p>
          </div>
          <Chip tone={current?.compatible ? 'success' : 'danger'}>Java {current?.javaVersion ?? server.javaVersion ?? '—'}</Chip>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3.5">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Current runtime</p>
            <p className="mt-1 text-sm font-semibold text-foreground">Java {current?.javaVersion}</p>
            <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">{current?.image}</p>
          </div>
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3.5">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Minecraft</p>
            <p className="mt-1 text-sm font-semibold text-foreground">{info?.software?.name} {info?.software?.version}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Minimum required: Java {current?.requiredJava ?? '—'}</p>
          </div>
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3.5">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Current compatibility</p>
            <p className={cn('mt-1 flex items-center gap-1.5 text-sm font-semibold', current?.compatible ? 'text-success' : 'text-danger')}>
              {current?.compatible ? <CheckCircle2 className="size-4" aria-hidden="true" /> : <AlertTriangle className="size-4" aria-hidden="true" />}
              {current?.compatible ? 'Compatible' : 'Incompatible'}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">The running server uses this runtime on its next start.</p>
          </div>
        </div>

        <div className="mt-5">
          <p className="text-xs font-semibold text-foreground">Supported Java versions</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">Incompatible runtimes are marked and cannot be applied. Java 21 and Java 25 are available where supported.</p>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {runtimes.map((runtime: any) => {
              const active = runtime.id === selected
              const isCurrent = runtime.id === String(current?.javaVersion ?? '')
              return (
                <button
                  key={runtime.id}
                  type="button"
                  disabled={!runtime.compatible || submitting}
                  onClick={() => setSelected(runtime.id)}
                  className={cn(
                    'rounded-[var(--radius-control)] border p-3.5 text-left transition-colors',
                    active ? 'border-primary bg-primary/10' : 'border-border bg-secondary/20 hover:border-primary/40',
                    !runtime.compatible && 'cursor-not-allowed opacity-60 hover:border-border',
                  )}
                  aria-pressed={active}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-semibold text-foreground"><Cpu className="size-3.5 text-primary" aria-hidden="true" /> {runtime.name}</span>
                    <span className="flex flex-wrap gap-1">
                      {isCurrent ? <Chip tone="primary" className="h-5">Current</Chip> : null}
                      {runtime.recommended ? <Chip tone="success" className="h-5">Recommended</Chip> : null}
                      {runtime.lts ? <Chip tone="default" className="h-5">LTS</Chip> : null}
                    </span>
                  </div>
                  <p className="mt-2 break-all font-mono text-[11px] text-muted-foreground">{runtime.image}</p>
                  <p className={cn('mt-2 flex items-center gap-1.5 text-[11px]', runtime.compatible ? 'text-success' : 'text-danger')}>
                    {runtime.compatible ? <CheckCircle2 className="size-3.5" aria-hidden="true" /> : <AlertTriangle className="size-3.5" aria-hidden="true" />}
                    {runtime.compatible
                      ? `Compatible with ${info?.software?.name} ${info?.software?.version}`
                      : `Incompatible: requires Java ${runtime.requiredJava}+`}
                  </p>
                </button>
              )
            })}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            {changed
              ? `Selected Java ${selected}. Server files are kept; the container is recreated and the image is pulled automatically if missing.`
              : 'The selected runtime matches the current runtime.'}
          </p>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void load()} disabled={submitting}>
              <RefreshCw className="size-3.5" aria-hidden="true" /> Reload
            </Button>
            <Button variant="primary" onClick={() => setConfirmOpen(true)} disabled={!changed || !chosen?.compatible || submitting}>
              Apply runtime
            </Button>
          </div>
        </div>
      </section>

      {operationId ? (
        <OperationProgress
          serverId={server.id}
          operationId={operationId}
          title="Java runtime update progress"
          onFinished={async (op) => {
            await onUpdated()
            if (op.status === 'succeeded') toast.success('Java runtime updated', 'The container now uses the selected Java image. Server files were preserved.')
            else toast.error('Java runtime update failed', op.error ?? 'Check the operation log.')
          }}
        />
      ) : null}

      <Modal
        open={confirmOpen}
        onClose={() => (!submitting ? setConfirmOpen(false) : undefined)}
        title="Change Java runtime"
        description="The server container will be recreated with the new Java image."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={submitting}>Cancel</Button>
            <Button variant="primary" onClick={() => void apply()} loading={submitting}>Update Java runtime</Button>
          </>
        }
      >
        <div className="space-y-2 text-sm">
          <p><span className="font-medium text-foreground">Java {current?.javaVersion}</span> → <span className="font-medium text-foreground">Java {chosen?.id}</span></p>
          <p className="break-all font-mono text-xs text-muted-foreground">{chosen?.image}</p>
          <ul className="list-inside list-disc space-y-1 rounded-lg border border-border bg-secondary/25 p-3 text-xs text-muted-foreground">
            <li>The node pulls the image automatically when it is not cached.</li>
            <li>The old container is removed and a new container is created on the same persistent volume.</li>
            <li>World files, configuration, plugins, mods and backups are preserved.</li>
            <li>Start the server after the update to load the new runtime.</li>
          </ul>
        </div>
      </Modal>
    </div>
  )
}
