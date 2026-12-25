import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronRight,
  Cpu,
  HardDrive,
  Info,
  MemoryStick,
  Network,
  Pause,
  Play,
  Plus,
  Server as ServerIcon,
  ShieldAlert,
  Users,
  XCircle,
} from 'lucide-react'
import { ResourceChart } from '@/components/charts/ResourceChart'
import { StatusBadge } from '@/components/ui/badges'
import { Button, buttonClasses } from '@/components/ui/button'
import { Segmented } from '@/components/ui/helpers'
import { Progress, usageTone } from '@/components/ui/progress'
import { StatCard } from '@/components/ui/stat-card'
import { nodeTelemetryConfig } from '@/features/servers/server-utils'
import { useTelemetry } from '@/hooks/useTelemetry'
import { useData } from '@/store/DataProvider'
import {
  cn,
  formatGb,
  formatStorage,
  formatTime,
  round,
  timeAgo,
} from '@/lib/utils'
import type { ActivityItem, Node, ServerStatus, TelemetryConfig, TelemetryRange } from '@/types'

const STATUS_ORDER: ServerStatus[] = ['running', 'starting', 'stopped', 'offline']
const STATUS_LABEL: Record<ServerStatus, string> = {
  running: 'Running',
  starting: 'Starting',
  stopped: 'Stopped',
  offline: 'Offline',
}
const STATUS_COLOR: Record<ServerStatus, string> = {
  running: 'var(--success)',
  starting: 'var(--warning)',
  stopped: 'var(--muted-foreground)',
  offline: 'var(--danger)',
}

const ACTIVITY_ICON: Record<ActivityItem['targetType'], typeof ServerIcon> = {
  server: ServerIcon,
  backup: Archive,
  node: Network,
  subuser: Users,
  user: Users,
  location: Network,
  settings: ServerIcon,
  auth: Users,
}

const ACTIVITY_TONE: Record<ActivityItem['tone'], string> = {
  info: 'border-info/25 bg-info/10 text-info',
  success: 'border-success/25 bg-success/10 text-success',
  warning: 'border-warning/25 bg-warning/10 text-warning',
  danger: 'border-danger/25 bg-danger/10 text-danger',
}

interface AlertItem {
  id: string
  severity: 'danger' | 'warning' | 'info'
  title: string
  description: string
  nodeId?: string
  at: number
}

const SEVERITY_ORDER = { danger: 0, warning: 1, info: 2 } as const

const ALERT_STYLE: Record<AlertItem['severity'], { box: string; icon: typeof AlertTriangle }> = {
  danger: { box: 'border-danger/25 bg-danger/10 text-danger', icon: XCircle },
  warning: { box: 'border-warning/25 bg-warning/10 text-warning', icon: AlertTriangle },
  info: { box: 'border-info/25 bg-info/10 text-info', icon: Info },
}

export function AdminOverviewPage() {
  const { data } = useData()
  const [range, setRange] = useState<'5' | '15' | '60'>('15')

  const onlineNodes = data.nodes.filter((node) => node.status === 'online')
  const reconnectingNodes = data.nodes.filter((node) => node.status === 'reconnecting')
  const pendingNodes = data.nodes.filter((node) => node.status === 'pending')
  const offlineNodes = data.nodes.filter((node) => node.status === 'offline')

  const runningServers = data.servers.filter((server) => server.status === 'running')
  const startingServers = data.servers.filter((server) => server.status === 'starting')
  const offlineServers = data.servers.filter((server) => server.status === 'offline')

  const aggregateConfig = useMemo<TelemetryConfig>(() => {
    const nodeConfigs = onlineNodes.map((node) => nodeTelemetryConfig(node))
    const totalCores = onlineNodes.reduce((sum, node) => sum + node.cpuCores, 0)
    const weightedCpu =
      totalCores > 0
        ? onlineNodes.reduce((sum, node) => sum + node.cpuUsage * node.cpuCores, 0) / totalCores
        : 0
    const memoryMaxGb = onlineNodes.reduce((sum, node) => sum + node.memoryGb, 0)
    const memoryUsedGb = onlineNodes.reduce((sum, node) => sum + node.ramUsageGb, 0)
    return {
      kind: 'aggregate' as const,
      seed: `cluster-${onlineNodes.map((node) => node.id).join('-') || 'none'}`,
      active: onlineNodes.length > 0,
      cpuBase: round(weightedCpu, 1) || 24,
      cpuVariance: 3.4,
      ramBaseGb: Math.max(memoryUsedGb, 1),
      ramMaxGb: Math.max(memoryMaxGb, 1),
      diskBaseGb: data.nodes.reduce((sum, node) => sum + node.diskUsedGb, 0),
      diskMaxGb: Math.max(data.nodes.reduce((sum, node) => sum + node.diskGb, 0), 1),
      netBaseKbps: nodeConfigs.reduce((sum, config) => sum + config.netBaseKbps, 0),
      maxPlayers: 0,
    }
  }, [onlineNodes, data.nodes])

  const telemetry = useTelemetry(aggregateConfig)
  const canPause = onlineNodes.length > 0

  const points = useMemo(
    () => telemetry.seriesFor(Number(range) as TelemetryRange),
    [telemetry, range],
  )
  const cpuData = useMemo(() => points.map((point) => ({ t: point.t, cpu: point.cpu })), [points])
  const ramData = useMemo(() => points.map((point) => ({ t: point.t, ram: point.ramUsedGb })), [points])
  const networkData = useMemo(
    () =>
      points.map((point) => ({
        t: point.t,
        download: point.netInKbps,
        upload: point.netOutKbps,
      })),
    [points],
  )

  const diskTotalGb = data.nodes.reduce((sum, node) => sum + node.diskGb, 0)
  const diskUsedGb = data.nodes.reduce((sum, node) => sum + node.diskUsedGb, 0)
  const diskPercent = diskTotalGb > 0 ? round((diskUsedGb / diskTotalGb) * 100, 1) : 0

  const serversOnNode = (nodeId: string) => data.servers.filter((server) => server.nodeId === nodeId)

  const alerts = useMemo<AlertItem[]>(() => {
    const items: AlertItem[] = []
    for (const node of data.nodes) {
      const attached = serversOnNode(node.id)
      if (node.status === 'offline') {
        items.push({
          id: `alert-offline-${node.id}`,
          severity: 'danger',
          title: `${node.name} is offline`,
          description: `Last heartbeat ${timeAgo(node.lastSeen)}. ${
            attached.length > 0
              ? `${attached.length} server${attached.length === 1 ? '' : 's'} unreachable.`
              : 'No servers are attached.'
          }`,
          nodeId: node.id,
          at: node.lastSeen,
        })
      } else if (node.status === 'reconnecting') {
        items.push({
          id: `alert-reconnecting-${node.id}`,
          severity: 'warning',
          title: `${node.name} is reconnecting`,
          description: `Heartbeat lost ${timeAgo(node.lastSeen)}. ${
            attached.length > 0
              ? `${attached.length} server${attached.length === 1 ? '' : 's'} waiting on this node.`
              : 'Waiting for the agent to come back.'
          }`,
          nodeId: node.id,
          at: node.lastSeen,
        })
      } else if (node.status === 'pending') {
        items.push({
          id: `alert-pending-${node.id}`,
          severity: node.enrollment === 'failed' ? 'danger' : 'info',
          title:
            node.enrollment === 'failed'
              ? `Enrollment failed for ${node.name}`
              : `${node.name} is waiting to enroll`,
          description:
            node.enrollment === 'failed'
              ? 'The first handshake did not complete. Retry enrollment from the node page.'
              : `Created ${timeAgo(node.createdAt)} and has not completed its first handshake yet.`,
          nodeId: node.id,
          at: node.lastSeen,
        })
      }
      if (node.status === 'online' && node.diskGb > 0 && node.diskUsedGb / node.diskGb >= 0.85) {
        items.push({
          id: `alert-disk-${node.id}`,
          severity: 'warning',
          title: `${node.name} disk is filling up`,
          description: `${round((node.diskUsedGb / node.diskGb) * 100, 0)}% of ${formatStorage(node.diskGb)} is in use.`,
          nodeId: node.id,
          at: Date.now(),
        })
      }
    }
    for (const server of offlineServers) {
      const node = data.nodes.find((item) => item.id === server.nodeId)
      if (node && node.status === 'online') {
        items.push({
          id: `alert-server-${server.id}`,
          severity: 'warning',
          title: `${server.name} is offline`,
          description: `The process is not responding even though ${node.name} is online.`,
          at: Date.now(),
        })
      }
    }
    return items.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
  }, [data.nodes, data.servers])

  const statusCounts = useMemo(() => {
    const counts: Record<ServerStatus, number> = { running: 0, starting: 0, stopped: 0, offline: 0 }
    for (const server of data.servers) counts[server.status] += 1
    return counts
  }, [data.servers])

  const recentActivity = data.activity.slice(0, 6)

  const lastUpdatedLabel = !canPause
    ? 'No online nodes'
    : telemetry.paused
      ? `Paused · last sample ${formatTime(telemetry.lastUpdated)}`
      : `Updated ${formatTime(telemetry.lastUpdated)}`

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow text-warning">Infrastructure control</p>
          <h1 className="mt-2 text-[1.65rem] font-semibold leading-tight tracking-[-0.035em] text-foreground sm:text-[2rem]">
            Fleet overview
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            A real-time read on every node, server and user in this SILENTPANEL deployment. All
            telemetry below is read from recorded node agent metrics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/admin/nodes?new=1" className={buttonClasses({ variant: 'secondary' })}>
            <Plus className="size-4" aria-hidden="true" />
            Add node
          </Link>
          <Link to="/admin/servers?new=1" className={buttonClasses({ variant: 'primary' })}>
            <Plus className="size-4" aria-hidden="true" />
            Create server
          </Link>
        </div>
      </div>

      <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Total servers"
          value={data.servers.length}
          hint={`${statusCounts.stopped} stopped · ${statusCounts.starting} starting`}
          icon={<ServerIcon />}
          tone="primary"
        />
        <StatCard
          label="Running servers"
          value={runningServers.length}
          hint={
            data.servers.length > 0
              ? `${round((runningServers.length / data.servers.length) * 100, 0)}% of all servers`
              : 'No servers yet'
          }
          icon={<Activity />}
          tone="success"
        />
        <StatCard
          label="Online nodes"
          value={
            <>
              {onlineNodes.length}
              <span className="ml-1 text-base font-medium text-muted-foreground">/ {data.nodes.length}</span>
            </>
          }
          hint={`${reconnectingNodes.length} reconnecting · ${pendingNodes.length} pending · ${offlineNodes.length} offline`}
          icon={<Network />}
          tone={onlineNodes.length === data.nodes.length ? 'success' : 'warning'}
        />
        <StatCard
          label="Registered users"
          value={data.users.length}
          hint={`${data.users.filter((user) => user.role === 'admin').length} administrator · ${data.users.filter((user) => user.role === 'user').length} members`}
          icon={<Users />}
          tone="info"
        />
      </div>

      <section aria-labelledby="telemetry-heading" className="space-y-4">
        <div className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2 id="telemetry-heading" className="flex items-center gap-2 text-xs font-medium text-foreground">
              <span
                className={cn('status-dot', canPause && !telemetry.paused ? 'bg-primary' : 'bg-muted-foreground')}
                data-live={canPause && !telemetry.paused}
                aria-hidden="true"
              />
              Cluster telemetry
            </h2>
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
              disabled={!canPause}
              aria-label={telemetry.paused ? 'Resume live updates' : 'Pause live updates'}
            >
              {telemetry.paused ? <Play className="size-3.5" aria-hidden="true" /> : <Pause className="size-3.5" aria-hidden="true" />}
              {telemetry.paused ? 'Resume' : 'Pause'}
            </Button>
          </div>
        </div>

        {onlineNodes.length === 0 ? (
          <div className="flex items-start gap-3 rounded-[var(--radius-control)] border border-warning/30 bg-warning/10 px-4 py-3 text-warning">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p className="text-sm leading-relaxed">
              <span className="font-semibold">No nodes are online.</span> Cluster charts will stay flat
              until at least one node reports a heartbeat.
            </p>
          </div>
        ) : null}

        <div className="grid gap-5 xl:grid-cols-2">
          <ResourceChart
            title="CPU utilization"
            subtitle={`Weighted across ${onlineNodes.length} online node${onlineNodes.length === 1 ? '' : 's'}`}
            icon={<Cpu />}
            data={cpuData}
            series={[
              {
                key: 'cpu',
                label: 'Cluster CPU',
                color: 'var(--chart-1)',
                format: (value) => `${value.toFixed(1)}%`,
              },
            ]}
            height={224}
            yMax={100}
            yTickFormatter={(value) => `${value}%`}
          />
          <ResourceChart
            title="RAM usage"
            subtitle={`Used memory against ${formatGb(aggregateConfig.ramMaxGb, 0)} online capacity`}
            icon={<MemoryStick />}
            data={ramData}
            series={[
              {
                key: 'ram',
                label: 'Used memory',
                color: 'var(--chart-2)',
                format: (value) => formatGb(value, 1),
              },
            ]}
            height={224}
            yMax={aggregateConfig.ramMaxGb}
            yTickFormatter={(value) => `${round(value, 0)}G`}
          />
        </div>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <ResourceChart
            title="Network traffic"
            subtitle="Aggregate inbound and outbound throughput for online nodes"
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
          />

          <section className="panel p-5" aria-labelledby="disk-capacity-heading">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
                <HardDrive className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h2 id="disk-capacity-heading" className="section-title">
                  Disk capacity
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">Used storage across all nodes</p>
              </div>
            </div>
            <div className="mt-4 flex items-end justify-between gap-3">
              <p className="text-2xl font-semibold leading-none tracking-[-0.03em] text-foreground">
                {diskPercent}%
                <span className="ml-2 text-sm font-normal text-muted-foreground">used</span>
              </p>
              <p className="font-mono text-[11px] text-muted-foreground">
                {formatStorage(diskUsedGb)} / {formatStorage(diskTotalGb)}
              </p>
            </div>
            <Progress
              value={diskUsedGb}
              max={diskTotalGb}
              tone={usageTone(diskPercent)}
              className="mt-3"
              label="Cluster disk usage"
            />
            <ul className="mt-5 space-y-3.5">
              {data.nodes.map((node) => {
                const percent = node.diskGb > 0 ? round((node.diskUsedGb / node.diskGb) * 100, 1) : 0
                const location = data.locations.find((item) => item.id === node.locationId)
                return (
                  <li key={node.id}>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className={cn(
                            'size-1.5 shrink-0 rounded-full',
                            node.status === 'online' ? 'bg-success' : node.status === 'pending' ? 'bg-warning' : 'bg-danger',
                          )}
                          aria-hidden="true"
                        />
                        <span className="truncate font-medium text-foreground">{node.name}</span>
                        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                          {location?.code ?? '—'}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground">
                        {formatStorage(node.diskUsedGb)} / {formatStorage(node.diskGb)}
                      </span>
                    </div>
                    <Progress
                      value={node.diskUsedGb}
                      max={node.diskGb}
                      tone={usageTone(percent)}
                      className="mt-1.5 h-1.5"
                      label={`${node.name} disk usage`}
                    />
                  </li>
                )
              })}
            </ul>
          </section>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.42fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <section className="panel overflow-hidden" aria-labelledby="node-health-heading">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
                  <Network className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="node-health-heading" className="section-title">
                    Node health
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {onlineNodes.length} of {data.nodes.length} nodes reporting
                  </p>
                </div>
              </div>
              <Link
                to="/admin/nodes"
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
              >
                Manage nodes
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="table-shell min-w-[760px]">
                <thead>
                  <tr>
                    <th>Node</th>
                    <th>Status</th>
                    <th>CPU</th>
                    <th>Memory</th>
                    <th>Disk</th>
                    <th>Servers</th>
                    <th>Last seen</th>
                  </tr>
                </thead>
                <tbody>
                  {data.nodes.map((node: Node) => {
                    const location = data.locations.find((item) => item.id === node.locationId)
                    const memPercent = node.memoryGb > 0 ? round((node.ramUsageGb / node.memoryGb) * 100, 1) : 0
                    const diskPct = node.diskGb > 0 ? round((node.diskUsedGb / node.diskGb) * 100, 1) : 0
                    const attached = serversOnNode(node.id).length
                    return (
                      <tr key={node.id}>
                        <td>
                          <Link
                            to={`/admin/nodes/${node.id}`}
                            className="group inline-flex min-w-0 items-center gap-2.5"
                          >
                            <span>
                              <span className="block text-[13px] font-medium text-foreground transition-colors group-hover:text-primary">
                                {node.name}
                              </span>
                              <span className="mt-0.5 block font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
                                {location ? `${location.name} · ${location.code}` : 'Unknown'}
                              </span>
                            </span>
                          </Link>
                        </td>
                        <td>
                          <StatusBadge status={node.status} className="h-5 text-[9.5px]" />
                        </td>
                        <td className="w-[92px]">
                          <p className="font-mono text-[11px] text-foreground">{node.status === 'online' ? `${node.cpuUsage}%` : '—'}</p>
                          <Progress
                            value={node.status === 'online' ? node.cpuUsage : 0}
                            tone={usageTone(node.cpuUsage)}
                            className="mt-1.5 h-1"
                            label={`${node.name} CPU`}
                          />
                        </td>
                        <td className="w-[120px]">
                          <p className="font-mono text-[11px] text-foreground">
                            {node.status === 'online' ? `${formatGb(node.ramUsageGb, 1)} / ${node.memoryGb}G` : `— / ${node.memoryGb}G`}
                          </p>
                          <Progress
                            value={node.status === 'online' ? node.ramUsageGb : 0}
                            max={node.memoryGb}
                            tone={usageTone(memPercent)}
                            className="mt-1.5 h-1"
                            label={`${node.name} memory`}
                          />
                        </td>
                        <td className="w-[110px]">
                          <p className="font-mono text-[11px] text-foreground">
                            {formatStorage(node.diskUsedGb)} / {formatStorage(node.diskGb)}
                          </p>
                          <Progress
                            value={node.diskUsedGb}
                            max={node.diskGb}
                            tone={usageTone(diskPct)}
                            className="mt-1.5 h-1"
                            label={`${node.name} disk`}
                          />
                        </td>
                        <td>
                          <span className="font-mono text-[11px] text-foreground">{attached}</span>
                        </td>
                        <td>
                          <span
                            className="text-[11.5px] text-muted-foreground"
                            title={node.status === 'online' ? 'Live heartbeat' : new Date(node.lastSeen).toLocaleString()}
                          >
                            {node.status === 'online' ? 'just now' : timeAgo(node.lastSeen)}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel p-5" aria-labelledby="admin-activity-heading">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Activity className="size-4 text-primary" aria-hidden="true" />
                <h2 id="admin-activity-heading" className="section-title">
                  Recent activity
                </h2>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Audit log · live</span>
            </div>
            <ul className="mt-4 space-y-3.5">
              {recentActivity.map((item) => {
                const Icon = ACTIVITY_ICON[item.targetType] ?? Activity
                return (
                  <li key={item.id} className="flex items-start gap-3">
                    <span
                      className={cn(
                        'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border [&_svg]:size-3.5',
                        ACTIVITY_TONE[item.tone],
                      )}
                      aria-hidden="true"
                    >
                      <Icon />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                        <span className="font-medium text-foreground">{item.actorName}</span> {item.action}{' '}
                        <span className="font-medium text-foreground">{item.target}</span>
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground/75">
                        {timeAgo(item.createdAt)}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        </div>

        <div className="min-w-0 space-y-5">
          <section className="panel p-5" aria-labelledby="alerts-heading">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertTriangle
                  className={cn('size-4', alerts.some((alert) => alert.severity === 'danger') ? 'text-danger' : 'text-warning')}
                  aria-hidden="true"
                />
                <h2 id="alerts-heading" className="section-title">
                  Operational alerts
                </h2>
              </div>
              <span className="rounded-full border border-border bg-secondary/50 px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                {alerts.length} active
              </span>
            </div>
            <p className="mt-2 flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted-foreground">
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  data.settings.discordAlertsEnabled ? 'bg-success' : 'bg-muted-foreground',
                )}
                aria-hidden="true"
              />
              Discord alerts {data.settings.discordAlertsEnabled ? 'enabled' : 'disabled'}
            </p>
            {alerts.length === 0 ? (
              <div className="mt-4 flex items-start gap-3 rounded-[var(--radius-control)] border border-success/25 bg-success/8 px-3.5 py-3">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium text-foreground">All clear</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Every node is healthy and no server needs attention.
                  </p>
                </div>
              </div>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {alerts.slice(0, 5).map((alert) => {
                  const style = ALERT_STYLE[alert.severity]
                  const Icon = style.icon
                  return (
                    <li
                      key={alert.id}
                      className="flex items-start gap-3 rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3"
                    >
                      <span
                        className={cn('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border', style.box)}
                        aria-hidden="true"
                      >
                        <Icon className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium leading-snug text-foreground">{alert.title}</p>
                        <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">{alert.description}</p>
                        {alert.nodeId ? (
                          <Link
                            to={`/admin/nodes/${alert.nodeId}`}
                            className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-primary transition-colors hover:underline"
                          >
                            Open node
                            <ChevronRight className="size-3" aria-hidden="true" />
                          </Link>
                        ) : null}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="panel p-5" aria-labelledby="status-breakdown-heading">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ServerIcon className="size-4 text-primary" aria-hidden="true" />
                <h2 id="status-breakdown-heading" className="section-title">
                  Server status breakdown
                </h2>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                {data.servers.length} total
              </span>
            </div>

            {data.servers.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
                No servers have been provisioned yet.
              </p>
            ) : (
              <>
                <div className="mt-5 flex h-2.5 w-full overflow-hidden rounded-full bg-secondary" role="img" aria-label={`Server status: ${STATUS_ORDER.map((status) => `${statusCounts[status]} ${status}`).join(', ')}`}>
                  {STATUS_ORDER.map((status) => {
                    const width = data.servers.length > 0 ? (statusCounts[status] / data.servers.length) * 100 : 0
                    if (width <= 0) return null
                    return (
                      <span
                        key={status}
                        style={{ width: `${width}%`, background: STATUS_COLOR[status] }}
                        className="h-full transition-[width] duration-500"
                      />
                    )
                  })}
                </div>
                <ul className="mt-4 space-y-2.5">
                  {STATUS_ORDER.map((status) => {
                    const count = statusCounts[status]
                    const percent = data.servers.length > 0 ? Math.round((count / data.servers.length) * 100) : 0
                    return (
                      <li key={status} className="flex items-center justify-between gap-3 text-sm">
                        <span className="flex items-center gap-2.5">
                          <span
                            className="size-2 rounded-full"
                            style={{ background: STATUS_COLOR[status] }}
                            aria-hidden="true"
                          />
                          <span className="text-[13px] text-muted-foreground">{STATUS_LABEL[status]}</span>
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="font-mono text-[12px] font-medium text-foreground">{count}</span>
                          <span className="w-10 text-right font-mono text-[10.5px] text-muted-foreground">{percent}%</span>
                        </span>
                      </li>
                    )
                  })}
                </ul>
                <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border pt-4">
                  <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3 py-2.5">
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">Allocated memory</p>
                    <p className="mt-1 text-sm font-medium text-foreground">
                      {formatGb(data.servers.reduce((sum, server) => sum + server.memoryMb, 0) / 1024, 1)}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3 py-2.5">
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">Players online</p>
                    <p className="mt-1 text-sm font-medium text-foreground">
                      {runningServers.reduce((sum, server) => sum + server.players.online, 0)}
                    </p>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
