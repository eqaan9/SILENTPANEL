import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  MapPin,
  Network,
  RefreshCw,
  Server as ServerIcon,
  ShieldCheck,
  Terminal,
  WifiOff,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/badges-reexport'
import { Tabs } from '@/components/ui/tabs'
import { Field, Input } from '@/components/ui/input'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { cn } from '@/lib/utils'
import { copyText } from '@/lib/utils'
import type { Node } from '@/types'

type TabId = 'interactive' | 'command'

export function NodeInstallPage() {
  const { nodeId } = useParams<{ nodeId: string }>()
  const { data, api, refresh } = useData()
  const toast = useToast()
  const navigate = useNavigate()

  const node = data.nodes.find((item) => item.id === nodeId)

  const [enrollment, setEnrollment] = useState<{
    command: string
    token: string
    expiresAt: string
    panelUrl?: string
    alreadyEnrolled?: boolean
  } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<TabId>('interactive')
  const [revealToken, setRevealToken] = useState(false)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const requested = useRef<string | null>(null)
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({})

  const generate = useCallback(async () => {
    if (!nodeId) return
    setLoading(true)
    setError(null)
    try {
      const res = await api.createEnrollmentToken(nodeId)
      if (res?.alreadyEnrolled) {
        setEnrollment({ command: '', token: '', expiresAt: '', alreadyEnrolled: true, panelUrl: res.panelUrl })
        await refresh()
        return
      }
      if (!res?.token) throw new Error('The panel did not return an enrollment token.')
      setEnrollment({
        command: res.command || '',
        token: res.token,
        expiresAt: res.expiresAt,
        panelUrl: res.panelUrl,
      })
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Could not generate an enrollment token.'
      setError(message)
      toast.error('Enrollment token failed', message)
    } finally {
      setLoading(false)
    }
  }, [api, nodeId, refresh, toast])

  useEffect(() => {
    if (!nodeId || !node) return
    if (node.status === 'online' && node.enrollment === 'enrolled') return
    if (requested.current === nodeId) return
    requested.current = nodeId
    void generate()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeId, node?.id])

  // Poll for real status changes.
  useEffect(() => {
    if (!nodeId) return
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh()
    }, 5000)
    return () => window.clearInterval(timer)
  }, [nodeId, refresh])

  const copyValue = async (key: string, value: string, isToken = false) => {
    try {
      await copyText(value)
      setCopiedKey(key)
      window.setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 1600)
      toast.success('Copied to clipboard')
    } catch {
      if (isToken) setRevealToken(true)
      const el = inputRefs.current[key]
      if (el) {
        el.focus()
        el.select()
      }
      toast.error('Clipboard blocked', 'The value is selected. Press Ctrl/Cmd+C to copy it manually.')
    }
  }

  const regenerate = async () => {
    requested.current = null
    await generate()
    requested.current = nodeId ?? null
  }

  if (!node) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link to="/admin/nodes" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to nodes
        </Link>
        <div className="panel p-8 text-center text-sm text-muted-foreground">
          {data.nodes.length === 0 ? 'Loading node…' : 'Node not found.'}
        </div>
      </div>
    )
  }

  const enrolled = node.status === 'online' && node.enrollment === 'enrolled'
  const pending = node.status === 'pending' || node.enrollment !== 'enrolled'
  const offline = node.status === 'offline'
  const panelUrl = enrollment?.panelUrl || ''
  const token = enrollment?.token || ''
  const nodeName = node.name

  const statusTone = enrolled ? 'success' : offline ? 'danger' : 'warning'
  const statusLabel = enrolled ? 'Online' : offline ? 'Offline' : 'Pending enrollment'

  const tabs = [
    { id: 'interactive', label: 'Interactive installation', icon: <Terminal /> },
    ...(enrollment?.command ? [{ id: 'command', label: 'One-command installation', icon: <Copy /> }] : []),
  ]

  const renderField = (key: string, label: string, value: string, options?: { masked?: boolean; hint?: string }) => {
    const masked = options?.masked && !revealToken
    const displayValue = masked ? '•'.repeat(Math.min(value.length, 24)) : value
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-medium text-foreground">{label}</label>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void copyValue(key, value, options?.masked)}
            disabled={!value || loading}
          >
            {copiedKey === key ? <Check className="size-3.5 text-success" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
            <span>{copiedKey === key ? 'Copied' : 'Copy'}</span>
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <Input
            ref={(el) => {
              inputRefs.current[key] = el
            }}
            value={displayValue}
            readOnly
            type="text"
            className="font-mono text-[12px]"
            onFocus={(event) => event.currentTarget.select()}
          />
          {options?.masked ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => setRevealToken((v) => !v)}>
              {revealToken ? 'Hide' : 'Reveal'}
            </Button>
          ) : null}
        </div>
        {options?.hint ? <p className="text-[11px] text-muted-foreground">{options.hint}</p> : null}
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to={`/admin/nodes/${node.id}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to node
        </Link>
        <div className="flex items-center gap-2">
          <Chip tone={statusTone} className="h-6 gap-1.5">
            <span className={cn('status-dot', enrolled ? 'bg-success' : offline ? 'bg-danger' : 'bg-warning')} data-live={enrolled} aria-hidden="true" />
            {statusLabel}
          </Chip>
          <Button variant="secondary" size="sm" onClick={() => void refresh()}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      <section className="panel p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
            <ServerIcon className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight text-foreground">Install node: {node.name}</h1>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Use these details on the VPS that will host this node. The agent enrolls itself; Online appears only after the first heartbeat.
            </p>
          </div>
        </div>

        {error ? (
          <div role="alert" className="mt-4 flex items-start gap-2 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3.5 py-3 text-xs text-danger">
            <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        {enrolled ? (
          <div className="mt-4 flex items-start gap-3 rounded-[var(--radius-control)] border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-medium">Node is online.</p>
              <p className="mt-0.5 text-xs text-success/85">Enrollment completed and heartbeats are arriving. No further installation is needed.</p>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-5">
              <Tabs tabs={tabs} value={tab} onChange={(id) => setTab(id as TabId)} ariaLabel="Installation method" variant="pill" />
            </div>

            {tab === 'interactive' ? (
              <div className="mt-5 grid gap-5 lg:grid-cols-2">
                <div className="space-y-4">
                  {loading && !enrollment ? (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      Generating enrollment details…
                    </div>
                  ) : null}

                  {renderField('panelUrl', 'Panel URL', panelUrl, {
                    hint: 'Paste this when the installer asks for the Panel URL.',
                  })}
                  {renderField('token', 'Enrollment token', token, {
                    masked: true,
                    hint: 'Masked by default. Reveal or copy; it works once and expires.',
                  })}
                  {renderField('nodeName', 'Node name', nodeName, {
                    hint: 'Paste this when the installer asks for the Node name.',
                  })}

                  <div className="rounded-[var(--radius-control)] border border-border bg-secondary/20 p-3.5 text-xs text-muted-foreground">
                    <p className="font-medium text-foreground">Additional values (not prompted interactively)</p>
                    <dl className="mt-2 space-y-1">
                      <div className="flex justify-between gap-3">
                        <dt>Connection mode</dt>
                        <dd className="font-medium text-foreground">{node.connectionMode === 'outbound' ? 'Outbound-only' : 'Direct'}</dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt>Location</dt>
                        <dd className="font-medium text-foreground">{node.location || 'Not set'}</dd>
                      </div>
                    </dl>
                    {node.connectionMode === 'outbound' ? (
                      <p className="mt-2 text-[11px]">
                        Outbound-only mode does not require an FQDN or public IPv4 address. Advanced networking fields stay out of the basic flow.
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={() => void regenerate()} loading={loading}>
                      <RefreshCw className="size-3.5" aria-hidden="true" />
                      {loading ? 'Regenerating…' : 'Regenerate token'}
                    </Button>
                  </div>
                </div>

                <div className="space-y-3">
                  <h2 className="text-sm font-semibold text-foreground">Installation guide</h2>
                  <ol className="space-y-2 text-xs leading-relaxed text-muted-foreground">
                    {[
                      'Open the terminal on the VPS that will host the node.',
                      'Start the node installer using the panel’s installation instructions.',
                      'Paste the panel URL when requested.',
                      'Paste the enrollment token when requested.',
                      'Paste the node name when requested.',
                      'Complete any remaining required prompts.',
                      'Return to the panel and check the node status.',
                    ].map((step, index) => (
                      <li key={step} className="flex gap-2.5">
                        <span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-border bg-secondary/40 font-mono text-[10px] text-foreground">
                          {index + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                  <p className="flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
                    <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    The enrollment token is short-lived and single-use. If it expires or is exposed, regenerate it here without recreating the node.
                  </p>
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                <div className="overflow-hidden rounded-[var(--radius-control)] border border-border bg-[#05090c]">
                  <div className="flex items-center justify-between gap-2 border-b border-white/8 px-3.5 py-2">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/45">
                      One-command installation{enrollment?.expiresAt ? ` · expires ${new Date(enrollment.expiresAt).toLocaleTimeString()}` : ''}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void copyValue('command', enrollment?.command || '')}
                      disabled={!enrollment?.command}
                      className="text-white/70 hover:bg-white/10 hover:text-white"
                    >
                      {copiedKey === 'command' ? <Check className="size-3.5 text-success" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
                      <span>{copiedKey === 'command' ? 'Copied' : 'Copy command'}</span>
                    </Button>
                  </div>
                  <pre className="overflow-x-auto px-3.5 py-3.5 font-mono text-[11.5px] leading-relaxed text-[#b9cbd3]">
                    {enrollment?.command}
                  </pre>
                </div>
                <p className="flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
                  <WifiOff className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  The one-command method uses the same node record and enrollment workflow. Never run it with an empty required argument.
                </p>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}
