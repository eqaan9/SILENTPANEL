import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { useData } from '@/store/DataProvider'
import type { TelemetryConfig, TelemetryPoint, TelemetryRange } from '@/types'

const POLL_MS = 10000
const HISTORY_LIMIT = 1000

interface UseTelemetryResult {
  history: TelemetryPoint[]
  current: TelemetryPoint
  lastUpdated: number
  paused: boolean
  togglePaused: () => void
  setPaused: (paused: boolean) => void
  isStale: boolean
  isOffline: boolean
  seriesFor: (range: TelemetryRange) => TelemetryPoint[]
}

const EMPTY_POINT: TelemetryPoint = {
  t: Date.now(),
  cpu: 0,
  ramUsedGb: 0,
  netInKbps: 0,
  netOutKbps: 0,
  diskUsedGb: 0,
  players: 0,
}

function mapServerRows(rows: any[]): TelemetryPoint[] {
  const sorted = [...rows].sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime())
  const out: TelemetryPoint[] = []
  let prev: any = null
  for (const row of sorted) {
    const t = new Date(row.recordedAt).getTime()
    let netInKbps = 0
    let netOutKbps = 0
    if (prev) {
      const dt = (t - prev.t) / 1000
      if (dt > 0) {
        const rx = Number(row.networkRx) || 0
        const tx = Number(row.networkTx) || 0
        const prx = Number(prev.row.networkRx) || 0
        const ptx = Number(prev.row.networkTx) || 0
        // Counters can reset when the container restarts; never report negative rates.
        netInKbps = Math.max(0, ((rx - prx) * 8) / 1000 / dt)
        netOutKbps = Math.max(0, ((tx - ptx) * 8) / 1000 / dt)
      }
    }
    out.push({
      t,
      cpu: Number(row.cpuPercent) || 0,
      ramUsedGb: Math.round(((Number(row.memoryUsedMb) || 0) / 1024) * 100) / 100,
      netInKbps: Math.round(netInKbps),
      netOutKbps: Math.round(netOutKbps),
      diskUsedGb: Math.round(((Number(row.diskUsedMb) || 0) / 1024) * 100) / 100,
      players: 0,
    })
    prev = { t, row }
  }
  return out
}

function mapNodeRows(rows: any[]): TelemetryPoint[] {
  const sorted = [...rows].sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime())
  const out: TelemetryPoint[] = []
  let prev: any = null
  for (const row of sorted) {
    const t = new Date(row.recordedAt).getTime()
    let netInKbps = 0
    let netOutKbps = 0
    if (prev) {
      const dt = (t - prev.t) / 1000
      if (dt > 0) {
        const rx = Number(row.networkRx) || 0
        const tx = Number(row.networkTx) || 0
        const prx = Number(prev.row.networkRx) || 0
        const ptx = Number(prev.row.networkTx) || 0
        netInKbps = Math.max(0, ((rx - prx) * 8) / 1000 / dt)
        netOutKbps = Math.max(0, ((tx - ptx) * 8) / 1000 / dt)
      }
    }
    out.push({
      t,
      cpu: Number(row.cpuPercent) || 0,
      ramUsedGb: Math.round(((Number(row.ramUsedMb) || 0) / 1024) * 100) / 100,
      netInKbps: Math.round(netInKbps),
      netOutKbps: Math.round(netOutKbps),
      diskUsedGb: Number(row.diskUsedGb) || 0,
      players: 0,
    })
    prev = { t, row }
  }
  return out
}

function aggregateSeries(series: TelemetryPoint[][], mode: 'sum' | 'avg'): TelemetryPoint[] {
  const nonEmpty = series.filter((s) => s.length > 0)
  if (nonEmpty.length === 0) return []
  const timestamps = [...new Set(nonEmpty.flatMap((s) => s.map((p) => p.t)))].sort((a, b) => a - b)
  const cursors = nonEmpty.map(() => 0)
  const latest: (TelemetryPoint | null)[] = nonEmpty.map(() => null)
  const out: TelemetryPoint[] = []
  for (const t of timestamps) {
    for (let i = 0; i < nonEmpty.length; i += 1) {
      const s = nonEmpty[i]
      while (cursors[i] < s.length && s[cursors[i]].t <= t) {
        latest[i] = s[cursors[i]]
        cursors[i] += 1
      }
    }
    const active = latest.filter((p): p is TelemetryPoint => Boolean(p))
    if (active.length === 0) continue
    const sum = (key: keyof TelemetryPoint) => active.reduce((acc, p) => acc + (p[key] as number), 0)
    out.push({
      t,
      cpu: mode === 'avg' ? sum('cpu') / active.length : sum('cpu'),
      ramUsedGb: Math.round(sum('ramUsedGb') * 100) / 100,
      netInKbps: sum('netInKbps'),
      netOutKbps: sum('netOutKbps'),
      diskUsedGb: Math.round(sum('diskUsedGb') * 10) / 10,
      players: sum('players'),
    })
  }
  if (out.length <= 240) return out
  const step = Math.ceil(out.length / 240)
  return out.filter((_, index) => index % step === 0 || index === out.length - 1)
}

export function useTelemetry(config: TelemetryConfig, options: { disabled?: boolean } = {}): UseTelemetryResult {
  const { data } = useData()
  const [history, setHistory] = useState<TelemetryPoint[]>([])
  const [lastUpdated, setLastUpdated] = useState<number>(0)
  const [paused, setPaused] = useState(false)
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible')
  const pausedRef = useRef(paused)
  pausedRef.current = paused

  useEffect(() => {
    const onVisibility = () => setVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  const aggregateIds = useMemo(() => {
    if (config.kind !== 'aggregate') return [] as string[]
    const seed = String(config.seed)
    if (seed.startsWith('cluster-')) {
      return data.nodes.filter((n) => n.status === 'online').map((n) => n.id)
    }
    if (seed.startsWith('dashboard-')) {
      return data.servers.map((s) => s.id)
    }
    return []
  }, [config.kind, config.seed, data.nodes, data.servers])

  const aggregateKey = aggregateIds.join(',')

  const applyResult = useCallback((points: TelemetryPoint[]) => {
    setHistory(points.slice(-HISTORY_LIMIT))
    if (points.length > 0) setLastUpdated(points[points.length - 1].t)
    else setLastUpdated(0)
  }, [])

  useEffect(() => {
    setHistory([])
    setLastUpdated(0)
  }, [config.kind, config.targetId])

  useEffect(() => {
    if (options.disabled || paused || !visible) return
    let cancelled = false
    let inFlight = false
    const kind = config.kind
    if (!kind) return
    if (kind !== 'aggregate' && !config.targetId) return

    const load = async () => {
      if (inFlight || document.hidden) return
      inFlight = true
      try {
        if (kind === 'server' && config.targetId) {
          const rows = await api<any[]>(`/servers/${config.targetId}/metrics?minutes=60&limit=1000`)
          if (!cancelled) applyResult(mapServerRows(rows ?? []))
        } else if (kind === 'node' && config.targetId) {
          const res = await api<any>(`/nodes/${config.targetId}/health?minutes=60`)
          if (!cancelled) applyResult(mapNodeRows(res?.metrics ?? []))
        } else if (kind === 'aggregate') {
          const seed = String(config.seed)
          const isCluster = seed.startsWith('cluster-')
          if (aggregateIds.length === 0) {
            if (!cancelled) applyResult([])
            return
          }
          const results = await Promise.all(
            aggregateIds.map(async (id) => {
              try {
                if (isCluster) {
                  const res = await api<any>(`/nodes/${id}/health?minutes=60`)
                  return mapNodeRows(res?.metrics ?? [])
                }
                const rows = await api<any[]>(`/servers/${id}/metrics?minutes=60&limit=1000`)
                return mapServerRows(rows ?? [])
              } catch {
                return []
              }
            }),
          )
          if (!cancelled) applyResult(aggregateSeries(results, isCluster ? 'avg' : 'sum'))
        }
      } catch {
        // Keep the previous real history if a poll fails; stale state is shown.
      } finally {
        inFlight = false
      }
    }

    void load()
    const id = window.setInterval(() => {
      if (!pausedRef.current) void load()
    }, POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [config.kind, config.targetId, config.seed, aggregateKey, aggregateIds, options.disabled, paused, visible, applyResult])

  const lastPoint = history.length > 0 ? history[history.length - 1] : null
  const current = lastPoint ?? { ...EMPTY_POINT, t: lastUpdated }
  const isOffline = Boolean(config.offline)
  const isStale = isOffline || paused || !visible || !lastPoint || Date.now() - lastUpdated > 90000
  const seriesFor = useCallback(
    (range: TelemetryRange) => {
      const cutoff = Date.now() - range * 60000
      const filtered = history.filter((point) => point.t >= cutoff)
      return filtered.length > 0 ? filtered : history.slice(-Math.max(1, Math.ceil((range * 60000) / 30000)))
    },
    [history],
  )
  const togglePaused = useCallback(() => setPaused((value) => !value), [])

  return useMemo(
    () => ({
      history,
      current,
      lastUpdated,
      paused,
      togglePaused,
      setPaused,
      isStale,
      isOffline,
      seriesFor,
    }),
    [history, current, lastUpdated, paused, togglePaused, isStale, isOffline, seriesFor],
  )
}
