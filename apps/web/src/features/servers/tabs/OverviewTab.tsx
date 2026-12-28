import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  Clock,
  Cpu,
  HardDrive,
  Info,
  MemoryStick,
  Network,
  Pause,
  Play,
  Users,
  WifiOff,
} from 'lucide-react'
import { ResourceChart } from '@/components/charts/ResourceChart'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/helpers'
import { Progress, usageTone } from '@/components/ui/progress'
import { StatCard } from '@/components/ui/stat-card'
import {
  serverDiskUsedGb,
  serverSnapshot,
  serverTelemetryConfig,
} from '@/features/servers/server-utils'
import { useTelemetry } from '@/hooks/useTelemetry'
import { api } from '@/lib/api'
import { useData } from '@/store/DataProvider'
import { cn, formatGb, formatMemory, formatSizeMb, formatTime, formatUptime, round, timeAgo } from '@/lib/utils'
import type { Server, TelemetryRange } from '@/types'

function rangeTone(value: number): 'primary' | 'warning' | 'danger' {
  if (value >= 85) return 'danger'
  if (value >= 70) return 'warning'
  return 'primary'
}

export function OverviewTab({ server }: { server: Server }) {
  const { data } = useData()
  const node = data.nodes.find((item) => item.id === server.nodeId)
  const location = node ? data.locations.find((item) => item.id === node.locationId) : undefined
  const [range, setRange] = useState<'5' | '15' | '60'>('15')
  const [tps, setTps] = useState<{ available: boolean; reason?: string; tps?: { oneMin?: number; fiveMin?: number; fifteenMin?: number }; mspt?: { fiveSec?: number; oneMin?: number; fiveMin?: number } } | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      if (document.hidden) return
      if (server.status !== 'running') {
        if (!cancelled) setTps(null)
        return
      }
      try {
        const res = await api<any>(`/servers/${server.id}/tps`)
        if (!cancelled) setTps(res)
      } catch (cause) {
        if (!cancelled) setTps({ available: false, reason: cause instanceof Error && cause.message ? `TPS error: ${cause.message}` : 'Could not read TPS.' })
      }
    }
    void load()
    const timer = window.setInterval(() => void load(), 15000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [server.id, server.status])

  const config = useMemo(() => serverTelemetryConfig(server), [server])
  const telemetry = useTelemetry(config)
  const snap = serverSnapshot(server)
  const memGb = server.memoryMb / 1024
  const diskUsedGb = serverDiskUsedGb(server)
  const diskPercent = round((diskUsedGb / server.diskGb) * 100, 1)
  const totalBackupMb = server.backups.reduce((sum, item) => sum + item.sizeMb, 0)

  const totalPoints = useMemo(
    () => telemetry.seriesFor(Number(range) as TelemetryRange),
    [telemetry, range],
  )

  const cpuData = useMemo(() => totalPoints.map((point) => ({ t: point.t, cpu: point.cpu })), [totalPoints])
  const ramData = useMemo(() => totalPoints.map((point) => ({ t: point.t, ram: point.ramUsedGb })), [totalPoints])
  const networkData = useMemo(
    () =>
      totalPoints.map((point) => ({
        t: point.t,
        download: point.netInKbps,
        upload: point.netOutKbps,
      })),
    [totalPoints],
  )

  // Only report the node as unreachable when the node list says it is offline.
  const nodeOffline = Boolean(node && (node.status === 'offline' || node.status === 'reconnecting'))
  const isOffline = server.status === 'offline' && nodeOffline
  const isStopped = server.status === 'stopped' || (server.status === 'offline' && !nodeOffline)
  const isStarting = server.status === 'starting'
  const isRunning = server.status === 'running'

  const displayCpu = isStopped ? 0 : telemetry.current.cpu
  const displayRam = isStopped ? 0 : telemetry.current.ramUsedGb
  const ramPercent = memGb > 0 ? round((displayRam / memGb) * 100, 1) : 0
  const canPause = isRunning

  const serverActivity = useMemo(
    () => data.activity.filter((item) => item.target === server.name).slice(0, 5),
    [data.activity, server.name],
  )

  const lastUpdatedLabel = isStopped
    ? 'No live samples'
    : telemetry.isOffline
      ? `Last known sample ${formatTime(telemetry.lastUpdated)}`
      : telemetry.paused
        ? `Paused · last sample ${formatTime(telemetry.lastUpdated)}`
        : `Updated ${formatTime(telemetry.lastUpdated)}`

  return (
    <div className="space-y-5" role="tabpanel" id="panel-overview" aria-labelledby="tab-overview">
      {isOffline ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-4 py-3 text-danger"
        >
          <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p className="text-sm leading-relaxed">
            <span className="font-semibold">This server is offline.</span>{' '}
            <span className="text-danger/85">
              Its node stopped responding, so the charts show the last recorded telemetry and will not update until the node reconnects.
            </span>
          </p>
        </div>
      ) : isStopped ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-[var(--radius-control)] border border-border bg-secondary/35 px-4 py-3 text-muted-foreground"
        >
          <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <p className="text-sm leading-relaxed">
            <span className="font-medium text-foreground">This server is stopped.</span> Telemetry is
            flat until you start it from the controls above.
          </p>
        </div>
      ) : isStarting ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-[var(--radius-control)] border border-warning/30 bg-warning/10 px-4 py-3 text-warning"
        >
          <Activity className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p className="text-sm leading-relaxed">
            <span className="font-semibold">Server is booting.</span> Live telemetry begins as soon as
            the world finishes loading.
          </p>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="CPU load"
          value={`${isStopped ? '0.0' : displayCpu.toFixed(1)}%`}
          hint={`Allocated ${server.cpuCores} vCPU`}
          icon={<Cpu />}
          tone={isStopped ? 'muted' : rangeTone(displayCpu)}
        />
        <StatCard
          label="Memory"
          value={
            <>
              {isStopped ? '0.0' : displayRam.toFixed(1)}
              <span className="ml-1 text-base font-medium text-muted-foreground">/ {memGb} GB</span>
            </>
          }
          hint={`${isStopped ? 0 : ramPercent}% of allocated memory`}
          icon={<MemoryStick />}
          tone={isStopped ? 'muted' : rangeTone(ramPercent)}
        />
        <StatCard
          label="Players"
          value={`${isRunning ? server.players.online : 0} / ${server.players.max}`}
          hint={isRunning ? 'Connected right now' : isStarting ? 'Joins open after boot' : 'Not accepting players'}
          icon={<Users />}
          tone={isRunning ? 'info' : 'muted'}
        />
        <StatCard
          label="Uptime"
          value={isRunning ? formatUptime(server.startedAt) : isStarting ? 'Booting' : '—'}
          hint={isRunning ? `Started ${timeAgo(server.startedAt ?? Date.now())}` : 'Since the last start'}
          icon={<Clock />}
          tone={isRunning ? 'success' : 'muted'}
        />
      </div>

      <section className="panel p-4 sm:p-5" aria-labelledby="startup-stages-heading">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Activity className="size-4 text-primary" aria-hidden="true" />
            <h3 id="startup-stages-heading" className="section-title">Startup stages &amp; performance</h3>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">Live status</span>
        </div>
        <ol className="mt-4 flex flex-wrap items-center gap-2" aria-label="Startup stages">
          {(['installing', 'offline', 'starting', 'running'] as const).map((stage, index) => {
            const current =
              (stage === 'running' && isRunning) ||
              (stage === 'starting' && isStarting) ||
              (stage === 'offline' && (server.status === 'offline' || server.status === 'stopped')) ||
              (stage === 'installing' && server.status === 'installing')
            return (
              <li key={stage} className="flex items-center gap-2">
                <span
                  className={cn(
                    'flex size-6 items-center justify-center rounded-full border text-[10px] font-semibold',
                    current
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-secondary/40 text-muted-foreground',
                  )}
                  aria-current={current ? 'step' : undefined}
                >
                  {index + 1}
                </span>
                <span className={cn('text-xs font-medium', current ? 'text-foreground' : 'text-muted-foreground')}>
                  {stage.charAt(0).toUpperCase() + stage.slice(1)}
                </span>
                {index < 3 ? <span className="text-muted-foreground/50" aria-hidden="true">→</span> : null}
              </li>
            )
          })}
        </ol>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-border bg-secondary/30 px-3 py-2.5">
            <dt className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">TPS</dt>
            <dd className="mt-0.5 text-sm font-semibold text-foreground">
              {tps?.available && tps.tps
                ? `${(tps.tps.oneMin ?? 0).toFixed(1)} / ${(tps.tps.fiveMin ?? 0).toFixed(1)} / ${(tps.tps.fifteenMin ?? 0).toFixed(1)}`
                : 'N/A'}
            </dd>
            <p className="mt-0.5 text-[10px] text-muted-foreground">{tps?.available ? '1m / 5m / 15m' : (tps?.reason ?? 'Start the server to read TPS.')}</p>
          </div>
          <div className="rounded-xl border border-border bg-secondary/30 px-3 py-2.5">
            <dt className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">MSPT</dt>
            <dd className="mt-0.5 text-sm font-semibold text-foreground">{tps?.available ? (tps.mspt?.fiveSec ?? '—') : 'N/A'}</dd>
            <p className="mt-0.5 text-[10px] text-muted-foreground">{tps?.available ? 'ms per tick' : (tps?.reason ?? 'Not collected yet.')}</p>
          </div>
          <div className="rounded-xl border border-border bg-secondary/30 px-3 py-2.5">
            <dt className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">Status</dt>
            <dd className="mt-0.5 text-sm font-semibold text-foreground">{server.status}</dd>
            <p className="mt-0.5 text-[10px] text-muted-foreground">Current server state.</p>
          </div>
          <div className="rounded-xl border border-border bg-secondary/30 px-3 py-2.5">
            <dt className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">Uptime</dt>
            <dd className="mt-0.5 text-sm font-semibold text-foreground">{isRunning ? formatUptime(server.startedAt) : '—'}</dd>
            <p className="mt-0.5 text-[10px] text-muted-foreground">Since last start.</p>
          </div>
        </dl>
      </section>

      <div className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="flex items-center gap-2 text-xs font-medium text-foreground">
            <span
              className={cn('status-dot', isRunning && !telemetry.paused ? 'bg-primary' : 'bg-muted-foreground')}
              data-live={isRunning && !telemetry.paused}
              aria-hidden="true"
            />
            Live telemetry
          </span>
          <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground" aria-live="polite">
            {lastUpdatedLabel}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            ariaLabel="Telemetry time window"
            size="sm"
            value={range}
            onChange={setRange}
            options={[
              { value: '5', label: '5 min' },
              { value: '15', label: '15 min' },
              { value: '60', label: '1 hour' },
            ]}
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={telemetry.togglePaused}
            disabled={!canPause || telemetry.isOffline}
            aria-label={telemetry.paused ? 'Resume live updates' : 'Pause live updates'}
          >
            {telemetry.paused ? <Play className="size-3.5" aria-hidden="true" /> : <Pause className="size-3.5" aria-hidden="true" />}
            {telemetry.paused ? 'Resume' : 'Pause'}
          </Button>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <ResourceChart
          title="CPU utilization"
          subtitle="Share of allocated vCPU used, from recorded agent metrics"
          icon={<Cpu />}
          data={cpuData}
          series={[
            {
              key: 'cpu',
              label: 'CPU',
              color: 'var(--chart-1)',
              format: (value) => `${value.toFixed(1)}%`,
            },
          ]}
          height={220}
          yMax={100}
          yTickFormatter={(value) => `${value}%`}
          stale={telemetry.isOffline}
          staleLabel="Node unreachable — last known telemetry"
          showLegend
        />
        <ResourceChart
          title="Memory usage"
          subtitle={`Used memory out of ${formatMemory(server.memoryMb)} allocated`}
          icon={<MemoryStick />}
          data={ramData}
          series={[
            {
              key: 'ram',
              label: 'RAM used',
              color: 'var(--chart-2)',
              format: (value) => formatGb(value, 2),
            },
          ]}
          height={220}
          yMax={memGb}
          yTickFormatter={(value) => `${round(value, 1)}G`}
          stale={telemetry.isOffline}
          staleLabel="Node unreachable — last known telemetry"
          showLegend
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <ResourceChart
          title="Network activity"
          subtitle="Inbound and outbound traffic on the server port"
          icon={<Network />}
          data={networkData}
          series={[
            {
              key: 'download',
              label: 'Inbound',
              color: 'var(--chart-1)',
              format: (value) => (value >= 1000 ? `${round(value / 1000, 2)} Mbps` : `${Math.round(value)} Kbps`),
            },
            {
              key: 'upload',
              label: 'Outbound',
              color: 'var(--chart-3)',
              format: (value) => (value >= 1000 ? `${round(value / 1000, 2)} Mbps` : `${Math.round(value)} Kbps`),
            },
          ]}
          height={224}
          yTickFormatter={(value) => (value >= 1000 ? `${round(value / 1000, 1)}M` : `${Math.round(value)}K`)}
          stale={telemetry.isOffline}
          staleLabel="Node unreachable — last known telemetry"
          showLegend
        />

        <div className="space-y-5">
          <section className="panel p-5" aria-labelledby="disk-heading">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
                  <HardDrive className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 id="disk-heading" className="section-title">
                    Disk &amp; allocation
                  </h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">Storage and assigned resources</p>
                </div>
              </div>
              <span className="font-mono text-[11px] text-muted-foreground">{diskPercent}%</span>
            </div>
            <div className="mt-4 flex items-baseline justify-between gap-2">
              <p className="text-xl font-semibold tracking-tight text-foreground">
                {formatGb(diskUsedGb, 1)}
                <span className="ml-1.5 text-sm font-normal text-muted-foreground">of {server.diskGb} GB used</span>
              </p>
            </div>
            <Progress
              value={diskUsedGb}
              max={server.diskGb}
              tone={usageTone(diskPercent)}
              className="mt-2"
              label="Disk usage"
            />
            <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
              Disk usage is read from the latest agent metric for the server container. Backups are stored separately in the node backup folder ({server.backups.length} backup{server.backups.length === 1 ? '' : 's'}).
            </p>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-4 text-xs">
              <div>
                <dt className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">Allocated CPU</dt>
                <dd className="mt-0.5 font-medium text-foreground">{server.cpuCores} vCPU</dd>
              </div>
              <div>
                <dt className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">Allocated memory</dt>
                <dd className="mt-0.5 font-medium text-foreground">{formatMemory(server.memoryMb)}</dd>
              </div>
              <div>
                <dt className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">Host node</dt>
                <dd className="mt-0.5 font-medium text-foreground">{node?.name ?? 'Unknown'}</dd>
              </div>
              <div>
                <dt className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">Location</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {location ? `${location.name}, ${location.country}` : 'Unknown'}
                </dd>
              </div>
            </dl>
          </section>

          <section className="panel p-5" aria-labelledby="events-heading">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Clock className="size-4 text-primary" aria-hidden="true" />
                <h3 id="events-heading" className="section-title">
                  Recent events
                </h3>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">Recent events</span>
            </div>
            {serverActivity.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-border px-4 py-5 text-center text-xs leading-relaxed text-muted-foreground">
                No events recorded for this server yet. Power actions and edits will appear here.
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {serverActivity.map((item) => (
                  <li key={item.id} className="flex items-start gap-2.5 text-xs">
                    <span
                      className={cn(
                        'mt-1.5 size-1.5 shrink-0 rounded-full',
                        item.tone === 'success' && 'bg-success',
                        item.tone === 'warning' && 'bg-warning',
                        item.tone === 'danger' && 'bg-danger',
                        item.tone === 'info' && 'bg-info',
                      )}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="leading-relaxed text-muted-foreground">
                        <span className="font-medium text-foreground">{item.actorName}</span> {item.action}{' '}
                        <span className="font-medium text-foreground">{item.target}</span>
                      </p>
                      <p className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted-foreground/75">
                        {timeAgo(item.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
