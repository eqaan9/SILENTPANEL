import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react'
import { api } from '@/lib/api'
import { Chip } from '@/components/ui/badges-reexport'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'

export interface ServerOperationLog {
  at: string
  level: 'info' | 'warn' | 'error'
  message: string
}

export interface ServerOperation {
  id: string
  type: string
  status: 'running' | 'succeeded' | 'failed' | string
  step: string
  progress: number
  logs?: ServerOperationLog[] | null
  result?: any
  error?: string | null
  startedAt: string
  completedAt?: string | null
}

export function OperationProgress({
  serverId,
  operationId,
  onFinished,
  title,
}: {
  serverId: string
  operationId: string
  onFinished?: (operation: ServerOperation) => void
  title?: string
}) {
  const [operation, setOperation] = useState<ServerOperation | null>(null)
  const [error, setError] = useState<string | null>(null)
  const finishedRef = useRef(false)
  const onFinishedRef = useRef(onFinished)
  onFinishedRef.current = onFinished

  useEffect(() => {
    let cancelled = false
    let timer: number | undefined
    finishedRef.current = false
    setOperation(null)
    setError(null)

    const poll = async () => {
      try {
        const op = await api<ServerOperation>(`/servers/${serverId}/operations/${operationId}`)
        if (cancelled) return
        setOperation(op)
        setError(null)
        if (op.status !== 'running') {
          if (!finishedRef.current) {
            finishedRef.current = true
            onFinishedRef.current?.(op)
          }
          return
        }
        timer = window.setTimeout(poll, 1000)
      } catch (cause) {
        if (cancelled) return
        setError(cause instanceof Error ? cause.message : 'Could not read operation status.')
        timer = window.setTimeout(poll, 2000)
      }
    }
    void poll()
    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
    }
  }, [serverId, operationId])

  const logs = operation?.logs ?? []
  const running = !operation || operation.status === 'running'
  const succeeded = operation?.status === 'succeeded'
  const failed = operation?.status === 'failed'

  return (
    <section className="panel p-4 sm:p-5" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {running ? <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" /> : succeeded ? <CheckCircle2 className="size-4 text-success" aria-hidden="true" /> : <AlertTriangle className="size-4 text-danger" aria-hidden="true" />}
          <h3 className="text-sm font-semibold text-foreground">{title ?? 'Installation progress'}</h3>
        </div>
        <Chip tone={succeeded ? 'success' : failed ? 'danger' : 'warning'} className="h-5">
          {running ? (operation?.step || 'working') : succeeded ? 'Completed' : failed ? 'Failed' : operation?.status}
        </Chip>
      </div>
      {operation ? (
        <div className="mt-3">
          <Progress value={Math.max(0, Math.min(100, Number(operation.progress) || 0))} tone={failed ? 'danger' : succeeded ? 'success' : 'primary'} className="h-1.5" label="Operation progress" />
          <p className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
            <span>Step: {operation.step || 'working'}</span>
            <span className="font-mono">{Math.max(0, Math.min(100, Number(operation.progress) || 0))}%</span>
          </p>
        </div>
      ) : (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><RefreshCw className="size-3.5 animate-spin" aria-hidden="true" /> Starting operation…</p>
      )}
      {error ? <p className="mt-3 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p> : null}
      {operation?.error ? <p className="mt-3 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">{operation.error}</p> : null}
      {logs.length > 0 ? (
        <div className="mt-3 max-h-64 overflow-y-auto rounded-[var(--radius-control)] border border-border bg-secondary/30 p-3 font-mono text-[11px] leading-relaxed">
          {logs.map((entry, index) => (
            <p key={`${entry.at}-${index}`} className={cn('break-words', entry.level === 'error' ? 'text-danger' : entry.level === 'warn' ? 'text-warning' : 'text-muted-foreground')}>
              <span className="text-foreground/45">{new Date(entry.at).toLocaleTimeString()} </span>
              {entry.message}
            </p>
          ))}
        </div>
      ) : null}
      {succeeded && operation?.result ? (
        <p className="mt-3 text-[11px] text-muted-foreground">
          {operation.result?.kept ? `Kept: ${(operation.result.kept as string[]).join(', ')}.` : operation.result?.preserved ? `Preserved: ${(operation.result.preserved as string[]).join(', ')}.` : 'Operation completed and saved.'}
        </p>
      ) : null}
    </section>
  )
}
