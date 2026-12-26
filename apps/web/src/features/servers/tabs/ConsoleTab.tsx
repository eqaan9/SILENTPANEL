import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ChevronDown, Copy, Eraser, Pause, Play, Send, Terminal, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/badges-reexport'
import { api } from '@/lib/api'
import { copyText, formatTime } from '@/lib/utils'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import type { Server } from '@/types'

type LineLevel = 'INFO' | 'WARN' | 'ERROR' | 'COMMAND'

interface ConsoleLine {
  id: string
  t: number
  level: LineLevel
  text: string
}

const consoleCache = new Map<string, ConsoleLine[]>()
const MAX_LINES = 500

const LEVEL_STYLE: Record<LineLevel, string> = {
  INFO: 'text-[#b9cbd3]',
  WARN: 'text-[#ffc56b]',
  ERROR: 'text-[#ff8a93]',
  COMMAND: 'text-[#7de8d5]',
}

function stripAnsi(text: string) {
  return text.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')
}

function parseLogs(serverId: string, raw: string, existing: ConsoleLine[]): ConsoleLine[] {
  const rows = stripAnsi(raw).split(/\r?\n/).filter((line) => line.trim().length > 0)
  const existingTexts = new Set(existing.map((line) => line.text))
  const now = Date.now()
  const next: ConsoleLine[] = []
  rows.forEach((row, index) => {
    if (existingTexts.has(row)) return
    const level: LineLevel = /\b(ERROR|FATAL|Exception)\b/i.test(row)
      ? 'ERROR'
      : /\bWARN(ING)?\b/i.test(row)
        ? 'WARN'
        : 'INFO'
    next.push({
      id: `${serverId}-${now}-${index}-${row.slice(0, 16)}`,
      t: now,
      level,
      text: row,
    })
  })
  return next
}

function formatLineForCopy(line: ConsoleLine) {
  return `[${formatTime(line.t)}] ${line.level === 'COMMAND' ? '> ' : ''}${line.text}`
}

export function ConsoleTab({ server }: { server: Server }) {
  const { refresh } = useData()
  const toast = useToast()
  const [lines, setLines] = useState<ConsoleLine[]>(() => consoleCache.get(server.id) ?? [])
  const [paused, setPaused] = useState(false)
  const [autoScroll, setAutoScroll] = useState(true)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [updatedAt, setUpdatedAt] = useState<number>(0)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const atBottomRef = useRef(true)

  useEffect(() => {
    const el = scrollContainerRef.current
    if (!el) return
    const onScroll = () => {
      atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => el.removeEventListener('scroll', onScroll)
  }, [active])

  useEffect(() => {
    atBottomRef.current = true
  }, [server.id])

  const active = server.status === 'running' || server.status === 'starting'

  const append = useCallback(
    (incoming: ConsoleLine[]) => {
      if (incoming.length === 0) return
      setLines((current) => {
        const merged = [...current, ...incoming].slice(-MAX_LINES)
        consoleCache.set(server.id, merged)
        return merged
      })
    },
    [server.id],
  )

  const loadLogs = useCallback(async () => {
    if (!active) {
      setLoading(false)
      return
    }
    try {
      const res = await api<{ logs: string; state: string }>(`/servers/${server.id}/logs?tail=300`)
      const existing = consoleCache.get(server.id) ?? []
      append(parseLogs(server.id, res?.logs ?? '', existing))
      setUpdatedAt(Date.now())
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not read console logs.')
    } finally {
      setLoading(false)
    }
  }, [active, append, server.id])

  useEffect(() => {
    if (!active) return
    if (pausedRef.current) return
    void loadLogs()
    const timer = window.setInterval(() => {
      if (!document.hidden && !pausedRef.current) void loadLogs()
    }, 3000)
    return () => window.clearInterval(timer)
  }, [active, loadLogs, paused])

  useEffect(() => {
    if (!autoScroll || paused) return
    const el = scrollContainerRef.current
    if (el && atBottomRef.current) el.scrollTop = el.scrollHeight
  }, [lines, autoScroll, paused])

  useEffect(() => {
    if (!autoScroll) return
    const el = scrollContainerRef.current
    if (!el) return
    atBottomRef.current = true
    el.scrollTop = el.scrollHeight
  }, [autoScroll])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const command = input.trim()
    if (!command || sending) return
    if (server.status !== 'running') {
      toast.error('Server is not running', 'Start the server before sending commands.')
      return
    }
    setSending(true)
    try {
      const res: any = await api(`/servers/${server.id}/command`, { method: 'POST', body: { command } })
      append([{ id: `${server.id}-cmd-${Date.now()}`, t: Date.now(), level: 'COMMAND', text: command }])
      if (res?.output) {
        append(parseLogs(server.id, String(res.output), consoleCache.get(server.id) ?? []))
      }
      setInput('')
      setError(null)
      await refresh()
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Command could not be sent.'
      toast.error('Command failed', message)
      setError(message)
    } finally {
      setSending(false)
    }
  }

  const handleCopy = async () => {
    try {
      await copyText(lines.map(formatLineForCopy).join('\n'))
      toast.success('Console copied', `${lines.length} lines copied to the clipboard.`)
    } catch {
      toast.error('Copy failed', 'Your browser blocked clipboard access.')
    }
  }

  const handleClear = () => {
    consoleCache.set(server.id, [])
    setLines([])
  }

  const statusChip = useMemo(() => {
    if (server.status === 'running') return <Chip tone="success" className="h-6">Live</Chip>
    if (server.status === 'starting') return <Chip tone="warning" className="h-6">Starting</Chip>
    return <Chip tone="default" className="h-6">Offline</Chip>
  }, [server.status])

  return (
    <div className="space-y-4" role="tabpanel" id="panel-console" aria-labelledby="tab-console">
      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
              <Terminal className="size-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-foreground">Live console</h2>
              <p className="text-[11px] text-muted-foreground">
                {updatedAt ? `Updated ${formatTime(updatedAt)} · real process output` : 'Waiting for log output'}
              </p>
            </div>
            {statusChip}
            {paused ? <Chip tone="warning" className="h-6">Paused</Chip> : null}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="secondary" size="sm" onClick={() => setPaused((value) => !value)} disabled={!active}>
              {paused ? <Play className="size-3.5" aria-hidden="true" /> : <Pause className="size-3.5" aria-hidden="true" />}
              {paused ? 'Resume' : 'Pause'}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setAutoScroll((value) => !value)}>
              <ChevronDown className="size-3.5" aria-hidden="true" />
              {autoScroll ? 'Auto-scroll on' : 'Auto-scroll off'}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void handleCopy()} disabled={lines.length === 0}>
              <Copy className="size-3.5" aria-hidden="true" />
              Copy
            </Button>
            <Button variant="ghost" size="sm" onClick={handleClear} disabled={lines.length === 0}>
              <Eraser className="size-3.5" aria-hidden="true" />
              Clear
            </Button>
          </div>
        </div>

        {!active ? (
          <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
            <WifiOff className="size-6 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">
              {server.status === 'offline' ? 'Node is unreachable' : 'Server is not running'}
            </p>
            <p className="max-w-sm text-xs text-muted-foreground">
              Start the server to stream real console output from its process. Logs from the previous session may be kept in the server folder.
            </p>
          </div>
        ) : (
          <div ref={scrollContainerRef} className="max-h-[460px] min-h-[260px] overflow-y-auto bg-[#05090c] px-3.5 py-3 font-mono text-[11.5px] leading-relaxed">
            {error ? (
              <div className="mb-2 rounded border border-danger/40 bg-danger/10 px-2.5 py-2 text-danger">{error}</div>
            ) : null}
            {loading && lines.length === 0 ? (
              <p className="text-white/45">Reading logs from the node agent…</p>
            ) : lines.length === 0 ? (
              <p className="text-white/45">No log lines yet. Output appears as soon as the server writes it.</p>
            ) : (
              lines.map((line) => (
                <div key={line.id} className={`whitespace-pre-wrap break-words ${LEVEL_STYLE[line.level]}`}>
                  <span className="mr-2 text-white/25">{formatTime(line.t)}</span>
                  {line.level === 'COMMAND' ? '> ' : ''}
                  {line.text}
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-border bg-secondary/20 px-3.5 py-3">
          <span className="font-mono text-xs text-primary">&gt;</span>
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={server.status === 'running' ? 'Send a server command, for example: list' : 'Start the server to send commands'}
            disabled={server.status !== 'running' || sending}
            aria-label="Server command"
            className="h-9 min-w-0 flex-1 rounded-[var(--radius-control)] border border-border bg-card px-3 font-mono text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/50 disabled:opacity-60"
          />
          <Button type="submit" variant="primary" size="sm" loading={sending} disabled={!input.trim() || server.status !== 'running'}>
            <Send className="size-3.5" aria-hidden="true" />
            Send
          </Button>
        </form>
      </section>

      <p className="text-[11.5px] leading-relaxed text-muted-foreground">
        Commands are sent to the real server process on its node. Output is polled from the agent every few seconds and kept in this tab for up to {MAX_LINES} lines.
      </p>
    </div>
  )
}
