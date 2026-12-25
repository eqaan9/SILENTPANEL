import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/badges-reexport'
import { CopyButton } from '@/components/ui/helpers'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import type { Node } from '@/types'

export function NodeEnrollmentPanel({ node }: { node: Node }) {
  const { data, api, refresh } = useData()
  const toast = useToast()
  const [enrollment, setEnrollment] = useState<{ command: string; token: string; expiresAt: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mounted = useRef(true)
  const requested = useRef<string | null>(null)

  const location = data.locations.find((item) => item.id === node.locationId)
  const enrolled = node.status === 'online' && node.enrollment === 'enrolled'
  const failed = node.enrollment === 'failed'

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const generate = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.createEnrollmentToken(node.id)
      if (!mounted.current) return
      if (res?.alreadyEnrolled) {
        await refresh()
        return
      }
      if (!res?.command || !res?.token) throw new Error('The panel did not return a ready-to-run command.')
      setEnrollment(res)
    } catch (cause) {
      if (!mounted.current) return
      const message = cause instanceof Error ? cause.message : 'Could not generate an enrollment command.'
      setError(message)
      toast.error('Enrollment command failed', message)
    } finally {
      if (mounted.current) setLoading(false)
    }
  }, [api, node.id, refresh, toast])

  useEffect(() => {
    if (enrolled) {
      setEnrollment(null)
      return
    }
    if (requested.current === node.id) return
    requested.current = node.id
    void generate()
  }, [enrolled, generate, node.id])

  useEffect(() => {
    if (enrolled) return
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh()
    }, 5000)
    return () => window.clearInterval(timer)
  }, [enrolled, refresh])

  if (enrolled) {
    return (
      <section className="panel p-5 sm:p-6" aria-labelledby="enrollment-enrolled-heading">
        <div className="flex items-start gap-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-success/25 bg-success/10 text-success">
            <CheckCircle2 className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="enrollment-enrolled-heading" className="section-title">
                Agent enrolled
              </h2>
              <Chip tone="success" className="h-5">
                Online
              </Chip>
            </div>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
              {node.name} completed enrollment and is sending heartbeats to the panel. Last heartbeat:{' '}
              {node.lastSeen ? new Date(node.lastSeen).toLocaleString() : 'not reported'}.
            </p>
          </div>
        </div>

        <dl className="mt-5 grid gap-3 rounded-[var(--radius-control)] border border-border bg-secondary/30 p-3.5 text-xs sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <dt className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Node hostname</dt>
            <dd className="mt-1 truncate font-medium text-foreground">{node.hostname || 'Not reported'}</dd>
          </div>
          <div>
            <dt className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Service endpoint</dt>
            <dd className="mt-1 truncate font-medium text-foreground">
              {node.bindAddress ? `${node.bindAddress}:${node.port}` : `Port ${node.port}`}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">SFTP</dt>
            <dd className="mt-1 truncate font-medium text-foreground">
              {node.sftpAddress ? `${node.sftpAddress}:${node.sftpPort}` : 'Not configured'}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Agent version</dt>
            <dd className="mt-1 flex items-center gap-1.5 font-medium text-success">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              {node.agentVersion || 'Reported on heartbeat'}
            </dd>
          </div>
        </dl>
        <p className="mt-3 flex items-start gap-2 text-[11.5px] leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
          To move this node to a new machine, stop its servers first. You can generate a new single-use enrollment token
          only from the backend when the node needs to re-enroll.
        </p>
      </section>
    )
  }

  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="enrollment-pending-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <span
            className={
              failed
                ? 'flex size-10 shrink-0 items-center justify-center rounded-xl border border-danger/25 bg-danger/10 text-danger'
                : 'flex size-10 shrink-0 items-center justify-center rounded-xl border border-warning/25 bg-warning/10 text-warning'
            }
          >
            {failed ? <XCircle className="size-5" aria-hidden="true" /> : <Terminal className="size-5" aria-hidden="true" />}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="enrollment-pending-heading" className="section-title">
                {failed ? 'Enrollment needs attention' : 'Enroll this node'}
              </h2>
              <Chip tone={failed ? 'danger' : 'warning'} className="h-5">
                {failed ? 'Failed' : 'Pending'}
              </Chip>
            </div>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
              {location ? `${location.name}, ${location.country} · ` : ''}
              Run the installer command on the node machine. The node comes online after its first heartbeat.
            </p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void generate()} loading={loading}>
          {!loading ? <RefreshCw className="size-3.5" aria-hidden="true" /> : null}
          {loading ? 'Generating…' : 'Regenerate command'}
        </Button>
      </div>

      {error ? (
        <div role="alert" className="mt-4 flex items-start gap-2 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3.5 py-3 text-xs text-danger">
          <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {enrollment ? (
        <div className="mt-4">
          <div className="overflow-hidden rounded-[var(--radius-control)] border border-border bg-[#05090c]">
            <div className="flex items-center justify-between gap-2 border-b border-white/8 px-3.5 py-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/45">
                Installation command · expires {new Date(enrollment.expiresAt).toLocaleTimeString()}
              </span>
              <CopyButton
                value={enrollment.command}
                label="Copy install command"
                showLabel
                toastTitle="Install command copied"
                variant="ghost"
                className="text-white/70 hover:bg-white/10 hover:text-white"
              />
            </div>
            <pre className="overflow-x-auto px-3.5 py-3.5 font-mono text-[11.5px] leading-relaxed text-[#b9cbd3]">
              {enrollment.command}
            </pre>
          </div>
          <p className="mt-2.5 flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
            <Info className="mt-0.5 size-3 shrink-0 text-primary" aria-hidden="true" />
            {node.connectionMode === 'outbound'
              ? 'Outbound-only mode does not need a public IPv4 address. The agent connects out to the panel; node management and SFTP are separate from Minecraft player ports.'
              : 'Direct mode uses the configured hostname and service port. Keep that port reachable from the panel.'}{' '}
            Tokens expire after {data.settings.enrollmentTimeoutMin} minutes and work once.
          </p>
        </div>
      ) : (
        <div className="mt-4 flex items-center gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/30 px-3.5 py-3 text-xs text-muted-foreground">
          {loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Info className="size-4" aria-hidden="true" />}
          {loading ? 'Generating a short-lived enrollment command…' : 'No active enrollment command. Select Regenerate command.'}
        </div>
      )}

      <div className="mt-4 grid gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/20 p-3.5 text-xs text-muted-foreground sm:grid-cols-2">
        <div>
          <p className="font-mono text-[9.5px] uppercase tracking-[0.1em]">Last heartbeat</p>
          <p className="mt-1 font-medium text-foreground">
            {node.lastSeen && node.status !== 'pending' ? new Date(node.lastSeen).toLocaleString() : 'Waiting for first heartbeat'}
          </p>
        </div>
        <div>
          <p className="font-mono text-[9.5px] uppercase tracking-[0.1em]">Agent version</p>
          <p className="mt-1 font-medium text-foreground">{node.agentVersion || 'Not reported yet'}</p>
        </div>
      </div>
    </section>
  )
}
