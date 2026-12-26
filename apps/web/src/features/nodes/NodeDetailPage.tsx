import { useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Clock,
  Cpu,
  Gauge,
  HardDrive,
  Info,
  LayoutDashboard,
  MapPin,
  MemoryStick,
  Network,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Server as ServerIcon,
  Settings,
  ShieldCheck,
  Trash2,
  WifiOff,
} from 'lucide-react'
import { ResourceChart } from '@/components/charts/ResourceChart'
import { Button, buttonClasses } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { StatusBadge } from '@/components/ui/badges'
import { Chip } from '@/components/ui/badges-reexport'
import { CopyButton, EmptyState, Segmented } from '@/components/ui/helpers'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { Progress, usageTone } from '@/components/ui/progress'
import { StatCard } from '@/components/ui/stat-card'
import { Tabs } from '@/components/ui/tabs'
import { ServerPowerControls } from '@/features/servers/PowerControls'
import { nodeAllocations, nodeLastSeenLabel, nodeTelemetryConfig, sleep } from '@/features/servers/server-utils'
import { NodeEnrollmentPanel } from '@/features/nodes/NodeEnrollmentPanel'
import { NodeAllocationsPanel } from '@/features/nodes/NodeAllocationsPanel'
import { useTelemetry } from '@/hooks/useTelemetry'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import {
  cn,
  formatDate,
  formatDateTime,
  formatGb,
  formatKbps,
  formatMemory,
  formatStorage,
  formatTime,
  round,
  timeAgo,
} from '@/lib/utils'
import type { Node, Server, TelemetryRange } from '@/types'

const TAB_IDS = ['overview', 'servers', 'allocations', 'monitoring', 'settings'] as const
type TabId = (typeof TAB_IDS)[number]

/* ------------------------------------------------------------------ overview */

function NodeInfoPanel({ node, onEdit }: { node: Node; onEdit?: () => void }) {
  const { data } = useData()
  const location = data.locations.find((item) => item.id === node.locationId)

  const rows: { label: string; value: ReactNode }[] = [
    {
      label: 'Location',
      value: location ? `${location.name}, ${location.country} · ${location.code}` : 'Unknown',
    },
    { label: 'Connection mode', value: node.connectionMode === 'outbound' ? 'Outbound-only agent' : 'Direct connection' },
    { label: 'Node hostname / FQDN', value: node.hostname || 'Assigned at enrollment' },
    ...(node.addressSuspect
      ? [
          {
            label: 'Agent address',
            value: <span className="text-warning">Not reachable directly. Commands use the outbound channel.</span>,
          },
        ]
      : []),
    {
      label: 'Service bind address',
      value: node.bindAddress ? `${node.bindAddress}:${node.port}` : `Automatic · port ${node.port}`,
    },
    {
      label: 'SFTP address',
      value: node.sftpAddress ? `${node.sftpAddress}:${node.sftpPort}` : 'Not configured',
    },
    {
      label: 'Agent transport',
      value:
        node.enrollment === 'enrolled' ? (
          <span className="inline-flex items-center gap-1.5 text-success">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Signed HTTP (HMAC)
          </span>
        ) : (
          <span className="text-warning">Pending enrollment</span>
        ),
    },
    { label: 'CPU capacity', value: `${node.cpuCores} cores` },
    { label: 'Memory capacity', value: `${node.memoryGb} GB` },
    { label: 'Disk capacity', value: `${formatStorage(node.diskGb)} · ${node.diskType === 'nvme' ? 'NVMe' : 'SSD'}` },
    { label: 'Created', value: formatDate(node.createdAt) },
    {
      label: 'Last seen',
      value:
        node.status === 'pending'
          ? 'Never'
          : node.status === 'online'
            ? 'Just now · live heartbeat'
            : `${timeAgo(node.lastSeen)} · ${formatDateTime(node.lastSeen)}`,
    },
  ]

  return (
    <section className="panel p-5" aria-labelledby="node-info-heading">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
            <Info className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2 id="node-info-heading" className="section-title">
              Node details
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Connection, capacity and identity</p>
          </div>
        </div>
        {onEdit ? (
          <Button variant="secondary" size="sm" onClick={onEdit}>
            Edit
          </Button>
        ) : null}
      </div>
      <dl className="mt-4 divide-y divide-border">
        {rows.map((row) => (
          <div key={row.label} className="flex items-start justify-between gap-4 py-2.5 text-xs first:pt-0 last:pb-0">
            <dt className="shrink-0 text-muted-foreground">{row.label}</dt>
            <dd className="min-w-0 break-words text-right font-medium text-foreground [&_svg]:align-[-2px]">{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function NodeOverviewSection({
  node,
  onOpenMonitoring,
  onOpenSettings,
}: {
  node: Node
  onOpenMonitoring: () => void
  onOpenSettings: () => void
}) {
  const { data } = useData()
  const attached = data.servers.filter((server) => server.nodeId === node.id)
  const config = useMemo(() => nodeTelemetryConfig(node), [node])
  const telemetry = useTelemetry(config)

  const needsEnrollment = node.enrollment !== 'enrolled' || node.status === 'pending'

  const points = useMemo(
    () => telemetry.seriesFor(15).map((point) => ({ t: point.t, cpu: point.cpu })),
    [telemetry],
  )
  const events = useMemo(
    () => data.activity.filter((item) => item.target === node.name).slice(0, 4),
    [data.activity, node.name],
  )

  if (needsEnrollment) {
    return (
      <div className="space-y-5" role="tabpanel" id="panel-overview" aria-labelledby="tab-overview">
        <div className="flex justify-end">
          <Link to={`/admin/nodes/${node.id}/install`} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            Open install page
          </Link>
        </div>
        <NodeEnrollmentPanel node={node} />
        <NodeInfoPanel node={node} onEdit={onOpenSettings} />
      </div>
    )
  }

  const telemetryIsStale = telemetry.isOffline
  const cpu = telemetry.current.cpu
  const ramUsed = telemetry.current.ramUsedGb
  const ramPercent = node.memoryGb > 0 ? round((ramUsed / node.memoryGb) * 100, 1) : 0
  const diskPercent = node.diskGb > 0 ? round((node.diskUsedGb / node.diskGb) * 100, 1) : 0
  const runningServers = attached.filter((server) => server.status === 'running').length
  const disconnected = node.status === 'offline' || node.status === 'reconnecting'

  return (
    <div className="space-y-5" role="tabpanel" id="panel-overview" aria-labelledby="tab-overview">
      {disconnected ? (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-[var(--radius-control)] border border-warning/30 bg-warning/10 px-4 py-3 text-warning sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="flex items-start gap-3 text-sm leading-relaxed">
            <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              <span className="font-semibold">{node.name} is {node.status}.</span>{' '}
              <span className="text-warning/85">
                Last heartbeat {timeAgo(node.lastSeen)}. Figures below show the last known data.
              </span>
            </span>
          </p>
          <Button variant="secondary" size="sm" onClick={onOpenMonitoring} className="shrink-0">
            Open monitoring
          </Button>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="CPU utilization"
          value={`${cpu.toFixed(1)}%`}
          hint={`Sampled across ${node.cpuCores} cores${telemetryIsStale ? ' · last known' : ''}`}
          icon={<Cpu />}
          tone={usageTone(cpu) === 'primary' ? 'primary' : usageTone(cpu)}
        />
        <StatCard
          label="Memory"
          value={
            <>
              {ramUsed.toFixed(1)}
              <span className="ml-1 text-base font-medium text-muted-foreground">/ {node.memoryGb} GB</span>
            </>
          }
          hint={`${ramPercent}% of node capacity`}
          icon={<MemoryStick />}
          tone={usageTone(ramPercent) === 'primary' ? 'info' : usageTone(ramPercent)}
        />
        <StatCard
          label="Disk"
          value={formatStorage(node.diskUsedGb)}
          hint={`of ${formatStorage(node.diskGb)} · ${diskPercent}% used`}
          icon={<HardDrive />}
          tone={usageTone(diskPercent) === 'primary' ? 'success' : usageTone(diskPercent)}
        />
        <StatCard
          label="Servers"
          value={attached.length}
          hint={attached.length > 0 ? `${runningServers} running on this node` : 'No servers attached'}
          icon={<ServerIcon />}
          tone="primary"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <ResourceChart
          title="CPU utilization"
          subtitle="Recorded agent telemetry · 15-minute window"
          icon={<Cpu />}
          data={points}
          series={[
            {
              key: 'cpu',
              label: 'Node CPU',
              color: 'var(--chart-1)',
              format: (value) => `${value.toFixed(1)}%`,
            },
          ]}
          height={230}
          yMax={100}
          yTickFormatter={(value) => `${value}%`}
          stale={telemetryIsStale}
          staleLabel="Node unreachable — last known telemetry"
          actions={
            <Button variant="secondary" size="sm" onClick={onOpenMonitoring}>
              Full monitoring
            </Button>
          }
        />
        <NodeInfoPanel node={node} onEdit={onOpenSettings} />
      </div>

      <section className="panel p-5" aria-labelledby="node-events-heading">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Clock className="size-4 text-primary" aria-hidden="true" />
            <h2 id="node-events-heading" className="section-title">
              Recent events
            </h2>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Logs</span>
        </div>
        {events.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-border px-4 py-6 text-center text-xs leading-relaxed text-muted-foreground">
            No events recorded for this node yet. Changes made in the admin workspace will appear here.
          </p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {events.map((item) => (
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
  )
}

/* ------------------------------------------------------------------- servers */

function NodeServersSection({ node }: { node: Node }) {
  const { data } = useData()
  const servers = data.servers.filter((server) => server.nodeId === node.id)
  const allocation = nodeAllocations(node, data.servers)
  const memoryPercent = allocation.memoryPercent
  const cpuPercent = allocation.cpuPercent
  const diskPercent = allocation.diskPercent

  return (
    <div className="space-y-5" role="tabpanel" id="panel-servers" aria-labelledby="tab-servers">
      <section className="panel p-5" aria-labelledby="allocation-node-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
              <Gauge className="size-4" aria-hidden="true" />
            </span>
            <div>
              <h2 id="allocation-node-heading" className="section-title">
                Allocated on {node.name}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Resources reserved by attached servers, separate from actual live utilization.
              </p>
            </div>
          </div>
          <Chip tone="default">{servers.length} server{servers.length === 1 ? '' : 's'}</Chip>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Memory allocated</span>
              <span className="font-mono text-[11px] font-medium text-foreground">
                {formatMemory(allocation.memoryUsedMb)} / {node.memoryGb} GB
              </span>
            </div>
            <Progress value={memoryPercent} tone={usageTone(memoryPercent)} className="mt-2 h-1.5" label="Allocated memory" />
            <p className="mt-1.5 text-[11px] text-muted-foreground">{formatMemory(allocation.memoryFreeMb)} still free</p>
          </div>
          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">CPU allocated</span>
              <span className="font-mono text-[11px] font-medium text-foreground">
                {allocation.cpuUsed} / {node.cpuCores} cores
              </span>
            </div>
            <Progress value={cpuPercent} tone={usageTone(cpuPercent)} className="mt-2 h-1.5" label="Allocated CPU" />
            <p className="mt-1.5 text-[11px] text-muted-foreground">{allocation.cpuFree} cores still free</p>
          </div>
          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Disk allocated</span>
              <span className="font-mono text-[11px] font-medium text-foreground">
                {formatStorage(allocation.diskUsedGb)} / {formatStorage(node.diskGb)}
              </span>
            </div>
            <Progress value={diskPercent} tone={usageTone(diskPercent)} className="mt-2 h-1.5" label="Allocated disk" />
            <p className="mt-1.5 text-[11px] text-muted-foreground">{formatStorage(allocation.diskFreeGb)} still free</p>
          </div>
        </div>
      </section>

      {servers.length === 0 ? (
        <EmptyState
          icon={<ServerIcon />}
          title="No servers on this node"
          description={`${node.name} has no servers attached yet. Create one from the admin server wizard and choose this node in the placement step.`}
          action={
            <Link to="/admin/servers?new=1" className={buttonClasses({ variant: 'primary' })}>
              Create a server
            </Link>
          }
        />
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table-shell min-w-[840px]">
              <thead>
                <tr>
                  <th>Server</th>
                  <th>Status</th>
                  <th>Owner</th>
                  <th>Resources</th>
                  <th>Players</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {servers.map((server: Server) => {
                  const owner = data.users.find((user) => user.id === server.ownerId)
                  return (
                    <tr key={server.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="relative h-9 w-12 shrink-0 overflow-hidden rounded-lg border border-border bg-secondary/50">
                            {server.cover ? (
                              <img src={server.cover} alt="" className="size-full object-cover" loading="lazy" />
                            ) : (
                              <span className="flex size-full items-center justify-center text-primary">
                                <ServerIcon className="size-4" aria-hidden="true" />
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <Link
                              to={`/admin/servers/${server.id}`}
                              className="block max-w-[200px] truncate text-[13px] font-medium text-foreground transition-colors hover:text-primary"
                            >
                              {server.name}
                            </Link>
                            <p className="mt-0.5 max-w-[200px] truncate font-mono text-[10px] text-muted-foreground">
                              {server.joinAddress}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={server.status} className="h-5 text-[9.5px]" />
                      </td>
                      <td>
                        <span className="text-[12.5px] text-foreground">{owner?.username ?? 'Unknown'}</span>
                      </td>
                      <td>
                        <p className="font-mono text-[11px] text-foreground">
                          {formatMemory(server.memoryMb)} · {server.cpuCores} vCPU
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">{server.diskGb} GB disk</p>
                      </td>
                      <td>
                        <span className="font-mono text-[11.5px] text-foreground">
                          {server.status === 'running' ? `${server.players.online}/${server.players.max}` : `—/${server.players.max}`}
                        </span>
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1.5">
                          <ServerPowerControls server={server} size="sm" showLabels={false} />
                          <Link
                            to={`/admin/servers/${server.id}`}
                            className={buttonClasses({ variant: 'outline', size: 'sm', className: 'gap-1' })}
                          >
                            Manage
                            <ArrowUpRight className="size-3.5" aria-hidden="true" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- monitoring */

function NodeMonitoringSection({ node, onOpenOverview }: { node: Node; onOpenOverview: () => void }) {
  const { data, api } = useData()
  const toast = useToast()
  const [range, setRange] = useState<'5' | '15' | '60'>('15')
  const [reconnecting, setReconnecting] = useState(false)

  const config = useMemo(() => nodeTelemetryConfig(node), [node])
  const telemetry = useTelemetry(config)
  const location = data.locations.find((item) => item.id === node.locationId)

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

  const needsEnrollment = node.enrollment !== 'enrolled' || node.status === 'pending'

  if (needsEnrollment) {
    return (
      <div role="tabpanel" id="panel-monitoring" aria-labelledby="tab-monitoring">
        <EmptyState
          icon={<Activity />}
          title="Monitoring starts after enrollment"
          description="Once the node agent completes its first handshake, live CPU, memory, disk, network and heartbeat telemetry will appear here."
          action={
            <Button variant="secondary" onClick={onOpenOverview}>
              View enrollment instructions
            </Button>
          }
        />
      </div>
    )
  }

  const isStaleNode = telemetry.isOffline
  const canPause = node.status === 'online'
  const cpu = telemetry.current.cpu
  const ramUsed = telemetry.current.ramUsedGb
  const ramPercent = node.memoryGb > 0 ? round((ramUsed / node.memoryGb) * 100, 1) : 0
  const diskPercent = node.diskGb > 0 ? round((node.diskUsedGb / node.diskGb) * 100, 1) : 0
  const totalKbps = telemetry.current.netInKbps + telemetry.current.netOutKbps

  const lastUpdatedLabel = isStaleNode
    ? `Last known sample ${formatTime(telemetry.lastUpdated)}`
    : telemetry.paused
      ? `Paused · last sample ${formatTime(telemetry.lastUpdated)}`
      : `Updated ${formatTime(telemetry.lastUpdated)}`

  const requestReconnect = async () => {
    if (reconnecting) return
    setReconnecting(true)
    try {
      await api.reconnectNode(node.id)
      toast.info('Reconnect requested', 'The panel marked the node for reconnect. It comes online after its next heartbeat.')
    } catch (cause) {
      toast.error('Reconnect failed', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setReconnecting(false)
    }
  }

  return (
    <div className="space-y-5" role="tabpanel" id="panel-monitoring" aria-labelledby="tab-monitoring">
      {isStaleNode ? (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-[var(--radius-control)] border border-warning/30 bg-warning/10 px-4 py-3 text-warning lg:flex-row lg:items-center lg:justify-between"
        >
          <p className="flex items-start gap-3 text-sm leading-relaxed">
            <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              <span className="font-semibold">{node.name} is {node.status}.</span>{' '}
              <span className="text-warning/85">
                The last heartbeat arrived {timeAgo(node.lastSeen)}. Charts show the last recorded samples until the agent reconnects.
              </span>
            </span>
          </p>
          <Button variant="secondary" size="sm" onClick={() => void requestReconnect()} loading={reconnecting} className="shrink-0">
            {!reconnecting ? <RefreshCw className="size-3.5" aria-hidden="true" /> : null}
            {reconnecting ? 'Reconnecting…' : 'Request reconnect'}
          </Button>
        </div>
      ) : null}

      <div className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="flex items-center gap-2 text-xs font-medium text-foreground">
            <span
              className={cn('status-dot', canPause && !telemetry.paused ? 'bg-primary' : 'bg-muted-foreground')}
              data-live={canPause && !telemetry.paused}
              aria-hidden="true"
            />
            Node telemetry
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
            disabled={!canPause || isStaleNode}
            aria-label={telemetry.paused ? 'Resume live updates' : 'Pause live updates'}
          >
            {telemetry.paused ? <Play className="size-3.5" aria-hidden="true" /> : <Pause className="size-3.5" aria-hidden="true" />}
            {telemetry.paused ? 'Resume' : 'Pause'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="CPU utilization"
          value={`${cpu.toFixed(1)}%`}
          hint={`Sampled across ${node.cpuCores} cores`}
          icon={<Cpu />}
          tone={usageTone(cpu) === 'primary' ? 'primary' : usageTone(cpu)}
        />
        <StatCard
          label="Memory"
          value={
            <>
              {ramUsed.toFixed(1)}
              <span className="ml-1 text-base font-medium text-muted-foreground">/ {node.memoryGb} GB</span>
            </>
          }
          hint={`${ramPercent}% of node capacity`}
          icon={<MemoryStick />}
          tone={usageTone(ramPercent) === 'primary' ? 'info' : usageTone(ramPercent)}
        />
        <StatCard
          label="Disk"
          value={formatStorage(node.diskUsedGb)}
          hint={`of ${formatStorage(node.diskGb)} · ${diskPercent}% used`}
          icon={<HardDrive />}
          tone={usageTone(diskPercent) === 'primary' ? 'success' : usageTone(diskPercent)}
        />
        <StatCard
          label="Network"
          value={formatKbps(totalKbps)}
          hint={`In ${formatKbps(telemetry.current.netInKbps)} · Out ${formatKbps(telemetry.current.netOutKbps)}`}
          icon={<Network />}
          tone="info"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <ResourceChart
          title="CPU utilization"
          subtitle="Share of the node CPU used, sampled every 3 seconds"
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
          height={224}
          yMax={100}
          yTickFormatter={(value) => `${value}%`}
          stale={isStaleNode}
          staleLabel="Node unreachable — last known telemetry"
        />
        <ResourceChart
          title="Memory usage"
          subtitle={`Used memory out of ${node.memoryGb} GB installed`}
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
          height={224}
          yMax={node.memoryGb}
          yTickFormatter={(value) => `${round(value, 1)}G`}
          stale={isStaleNode}
          staleLabel="Node unreachable — last known telemetry"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <ResourceChart
          title="Network traffic"
          subtitle="Inbound and outbound traffic across all servers on this node"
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
          height={226}
          yTickFormatter={(value) => (value >= 1000 ? `${round(value / 1000, 1)}M` : `${Math.round(value)}K`)}
          stale={isStaleNode}
          staleLabel="Node unreachable — last known telemetry"
        />

        <section className="panel p-5" aria-labelledby="heartbeat-heading">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
              <Activity className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="heartbeat-heading" className="section-title">
                Heartbeat &amp; agent
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">How the control plane sees this node</p>
            </div>
          </div>

          <div
            className={cn(
              'mt-4 flex items-center justify-between gap-3 rounded-[var(--radius-control)] border px-3.5 py-3',
              isStaleNode ? 'border-warning/25 bg-warning/8' : 'border-success/25 bg-success/8',
            )}
          >
            <div className="flex items-center gap-2.5">
              <WifiOff className={cn('size-4', isStaleNode ? 'text-warning' : 'hidden')} aria-hidden="true" />
              <span
                className={cn('status-dot', isStaleNode ? 'bg-warning' : 'bg-success')}
                data-live={!isStaleNode}
                aria-hidden="true"
              />
              <span className="text-sm font-medium text-foreground">
                {isStaleNode ? 'Heartbeat interrupted' : 'Heartbeat healthy'}
              </span>
            </div>
            <StatusBadge status={node.status} className="h-5 text-[9.5px]" />
          </div>

          <dl className="mt-4 divide-y divide-border">
            {[
              [
                'Last heartbeat',
                node.status === 'online'
                  ? 'Just now · live heartbeat'
                  : `${timeAgo(node.lastSeen)} · ${formatDateTime(node.lastSeen)}`,
              ],
              ['Expected interval', `Every ${data.settings.heartbeatIntervalSec}s (panel setting)`],
              ['Connection mode', node.connectionMode === 'outbound' ? 'Outbound-only agent' : 'Direct connection'],
              ['Node hostname', node.hostname || 'Not reported'],
              ['Service endpoint', node.bindAddress ? `${node.bindAddress}:${node.port}` : `Port ${node.port}`],
              ['Location', location ? `${location.name}, ${location.country} · ${location.code}` : 'Unknown'],
              ['TLS verification', node.tls === 'verified' ? 'Verified' : 'Pending'],
            ].map(([label, value]) => (
              <div key={label} className="flex items-start justify-between gap-4 py-2.5 text-xs first:pt-0 last:pb-0">
                <dt className="shrink-0 text-muted-foreground">{label}</dt>
                <dd className="min-w-0 break-words text-right font-medium text-foreground">{value}</dd>
              </div>
            ))}
          </dl>

          <p className="mt-4 flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
            The node agent records these metrics on every heartbeat and the panel polls the stored history.
            heartbeats over its encrypted connection every {data.settings.heartbeatIntervalSec} seconds.
          </p>
        </section>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ settings */

interface NodeForm {
  name: string
  locationId: string
  description: string
  cpuCores: string
  memoryGb: string
  diskGb: string
  diskType: 'nvme' | 'ssd'
  connectionMode: 'outbound' | 'direct'
  hostname: string
  bindAddress: string
  port: string
  sftpAddress: string
  sftpPort: string
}

function isValidHostInput(value: string): boolean {
  const host = value.trim().toLowerCase()
  const isIPv4 = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) && host.split('.').every((part) => Number(part) <= 255)
  const isFqdn = /^(?=.{1,255}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(host)
  return isIPv4 || isFqdn
}

function formFromNode(node: Node): NodeForm {
  return {
    name: node.name,
    locationId: node.locationId,
    description: node.description,
    cpuCores: String(node.cpuCores),
    memoryGb: String(node.memoryGb),
    diskGb: String(node.diskGb),
    diskType: node.diskType,
    connectionMode: node.connectionMode,
    hostname: node.hostname,
    bindAddress: node.bindAddress,
    port: String(node.port),
    sftpAddress: node.sftpAddress,
    sftpPort: String(node.sftpPort),
  }
}

function NodeSettingsSection({ node, onDelete }: { node: Node; onDelete: () => void }) {
  const { data, api } = useData()
  const toast = useToast()
  const nameId = useId()
  const locationId = useId()
  const descriptionId = useId()
  const cpuId = useId()
  const memoryId = useId()
  const diskId = useId()
  const diskTypeId = useId()
  const hostnameId = useId()
  const bindId = useId()
  const portId = useId()
  const sftpAddressId = useId()
  const sftpPortId = useId()

  const [form, setForm] = useState<NodeForm>(() => formFromNode(node))
  const [errors, setErrors] = useState<Partial<Record<keyof NodeForm, string>> & { form?: string }>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setForm(formFromNode(node))
    setErrors({})
    // Reset only when switching to another node record.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id])

  const baseline = useMemo(() => formFromNode(node), [node])
  const dirty = JSON.stringify(form) !== JSON.stringify(baseline)

  const allocations = nodeAllocations(node, data.servers)
  const minCpu = Math.max(1, allocations.cpuUsed)
  const minMemory = Math.max(1, allocations.memoryUsedMb > 0 ? Math.ceil(allocations.memoryUsedMb / 1024) : 1, Math.ceil(node.ramUsageGb))
  const minDisk = Math.max(10, Math.ceil(allocations.diskUsedGb), Math.ceil(node.diskUsedGb))
  const direct = form.connectionMode === 'direct'

  const update = <K extends keyof NodeForm>(key: K, value: NodeForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined, form: undefined }))
  }

  const validate = () => {
    const next: Partial<Record<keyof NodeForm, string>> = {}
    const name = form.name.trim().toLowerCase()
    if (name.length < 3 || name.length > 32) next.name = 'Node name must be 3–32 characters.'
    else if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) next.name = 'Use lowercase letters, numbers and dashes only.'
    else if (data.nodes.some((item) => item.id !== node.id && item.name === name)) {
      next.name = 'A node with that name already exists.'
    }
    if (!data.locations.some((item) => item.id === form.locationId)) next.locationId = 'Choose a valid location.'

    const cpu = Number(form.cpuCores)
    if (!Number.isInteger(cpu) || cpu < 1) next.cpuCores = 'CPU capacity must be a whole number of cores.'
    else if (cpu < minCpu) next.cpuCores = `${allocations.cpuUsed} cores are reserved by attached servers. Capacity cannot drop below ${minCpu}.`
    else if (cpu > 256) next.cpuCores = 'CPU capacity cannot exceed 256 cores.'

    const memory = Number(form.memoryGb)
    if (!Number.isInteger(memory) || memory < 1) next.memoryGb = 'Memory capacity must be a whole number of GB.'
    else if (memory < minMemory) next.memoryGb = `At least ${minMemory} GB is required by attached servers and current usage.`
    else if (memory > 4096) next.memoryGb = 'Memory capacity cannot exceed 4096 GB.'

    const disk = Number(form.diskGb)
    if (!Number.isInteger(disk) || disk < 10) next.diskGb = 'Disk capacity must be a whole number of at least 10 GB.'
    else if (disk < minDisk) next.diskGb = `At least ${minDisk} GB is required by attached servers and current usage.`
    else if (disk > 200000) next.diskGb = 'Disk capacity cannot exceed 200,000 GB.'

    if (form.port.trim()) {
      const port = Number(form.port)
      if (!Number.isInteger(port) || port < 1 || port > 65535) next.port = 'Service port must be between 1 and 65535.'
    }
    if (form.sftpPort.trim()) {
      const sftpPort = Number(form.sftpPort)
      if (!Number.isInteger(sftpPort) || sftpPort < 1 || sftpPort > 65535) next.sftpPort = 'SFTP port must be between 1 and 65535.'
    }
    if (direct && !form.hostname.trim()) next.hostname = 'Direct connection needs a node hostname or FQDN.'
    else if (form.hostname.trim() && !isValidHostInput(form.hostname)) {
      next.hostname = 'Enter a valid IP address or FQDN, for example node-03.example.com.'
    }
    return next
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    const nextErrors = validate()
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      setErrors((current) => ({ ...current, form: 'Please fix the highlighted fields before saving.' }))
      return
    }
    setSaving(true)
    try {
      const updated = await api.updateNode(node.id, {
        name: form.name.trim().toLowerCase(),
        locationId: form.locationId,
        description: form.description.trim(),
        cpuCores: Number(form.cpuCores),
        memoryGb: Number(form.memoryGb),
        diskGb: Number(form.diskGb),
        diskType: form.diskType,
        connectionMode: form.connectionMode,
        hostname: form.hostname.trim(),
        bindAddress: form.bindAddress.trim(),
        port: form.port.trim() ? Number(form.port) : 8443,
        sftpAddress: form.sftpAddress.trim(),
        sftpPort: form.sftpPort.trim() ? Number(form.sftpPort) : 2022,
      })
      setForm(formFromNode(updated))
      setErrors({})
      toast.success('Node updated', `${updated.name} was saved.`)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The node could not be updated.'
      setErrors({ form: message })
      toast.error('Could not update node', message)
    } finally {
      setSaving(false)
    }
  }

  const handleCancel = () => {
    setForm(baseline)
    setErrors({})
    if (dirty) toast.info('Changes discarded', 'The form was reset to the saved node values.')
  }

  const inputClass = 'font-mono text-[13px]'

  return (
    <div className="space-y-5" role="tabpanel" id="panel-settings" aria-labelledby="tab-settings">
      <form onSubmit={handleSubmit} noValidate className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          {errors.form ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] leading-relaxed text-danger"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{errors.form}</span>
            </div>
          ) : null}

          <section className="panel p-5 sm:p-6" aria-labelledby="node-identity-heading">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
                <ServerIcon className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h2 id="node-identity-heading" className="section-title">
                  Identity
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  The node’s name, location and description as they appear in the admin workspace.
                </p>
              </div>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Node name" htmlFor={nameId} error={errors.name} hint="Lowercase letters, numbers and dashes." required>
                <Input
                  id={nameId}
                  value={form.name}
                  onChange={(event) => update('name', event.target.value.toLowerCase())}
                  maxLength={32}
                  invalid={Boolean(errors.name)}
                  disabled={saving}
                  spellCheck={false}
                  autoCapitalize="none"
                />
              </Field>
              <Field label="Location" htmlFor={locationId} error={errors.locationId} required>
                <Select
                  id={locationId}
                  value={form.locationId}
                  onChange={(event) => update('locationId', event.target.value)}
                  invalid={Boolean(errors.locationId)}
                  disabled={saving}
                >
                  {data.locations.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}, {item.country} ({item.code})
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Description" htmlFor={descriptionId} className="sm:col-span-2" hint="Optional note for other administrators.">
                <Textarea
                  id={descriptionId}
                  value={form.description}
                  onChange={(event) => update('description', event.target.value)}
                  rows={2}
                  maxLength={200}
                  disabled={saving}
                />
              </Field>
            </div>
          </section>

          <section className="panel p-5 sm:p-6" aria-labelledby="node-capacity-heading">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
                <Cpu className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h2 id="node-capacity-heading" className="section-title">
                  Capacity
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  What this machine can offer. Capacity cannot be reduced below what attached servers
                  already reserve.
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-[var(--radius-control)] border border-border bg-secondary/30 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
              Attached servers currently reserve{' '}
              <span className="font-medium text-foreground">{allocations.cpuUsed} vCPU</span>,{' '}
              <span className="font-medium text-foreground">{formatMemory(allocations.memoryUsedMb)} RAM</span> and{' '}
              <span className="font-medium text-foreground">{formatStorage(allocations.diskUsedGb)} disk</span>.
              Minimums: {minCpu} cores, {minMemory} GB RAM, {minDisk} GB disk.
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Field label="CPU cores" htmlFor={cpuId} error={errors.cpuCores}>
                <Input
                  id={cpuId}
                  type="number"
                  min={minCpu}
                  max={256}
                  step={1}
                  value={form.cpuCores}
                  onChange={(event) => update('cpuCores', event.target.value)}
                  invalid={Boolean(errors.cpuCores)}
                  disabled={saving}
                  trailing={<span className="pr-1 text-[11px] text-muted-foreground">cores</span>}
                  className="pr-14"
                />
              </Field>
              <Field label="Memory" htmlFor={memoryId} error={errors.memoryGb}>
                <Input
                  id={memoryId}
                  type="number"
                  min={minMemory}
                  max={4096}
                  step={1}
                  value={form.memoryGb}
                  onChange={(event) => update('memoryGb', event.target.value)}
                  invalid={Boolean(errors.memoryGb)}
                  disabled={saving}
                  trailing={<span className="pr-1 text-[11px] text-muted-foreground">GB</span>}
                  className="pr-10"
                />
              </Field>
              <Field label="Disk" htmlFor={diskId} error={errors.diskGb}>
                <Input
                  id={diskId}
                  type="number"
                  min={minDisk}
                  max={200000}
                  step={10}
                  value={form.diskGb}
                  onChange={(event) => update('diskGb', event.target.value)}
                  invalid={Boolean(errors.diskGb)}
                  disabled={saving}
                  trailing={<span className="pr-1 text-[11px] text-muted-foreground">GB</span>}
                  className="pr-10"
                />
              </Field>
              <Field label="Disk type" htmlFor={diskTypeId}>
                <Select
                  id={diskTypeId}
                  value={form.diskType}
                  onChange={(event) => update('diskType', event.target.value as 'nvme' | 'ssd')}
                  disabled={saving}
                >
                  <option value="nvme">NVMe</option>
                  <option value="ssd">SSD</option>
                </Select>
              </Field>
            </div>
          </section>

          <section className="panel p-5 sm:p-6" aria-labelledby="node-connection-heading">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
                <Network className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h2 id="node-connection-heading" className="section-title">
                  Connection
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  How the node agent reaches the panel, and where the panel can find it if needed.
                </p>
              </div>
            </div>

            <div className="mt-5">
              <p className="field-label" id="node-mode-label">
                Connection mode
              </p>
              <Segmented
                ariaLabel="Connection mode"
                value={form.connectionMode}
                onChange={(value) => update('connectionMode', value)}
                fullWidth
                className="mt-1.5 sm:max-w-md"
                options={[
                  { value: 'outbound', label: 'Outbound-only' },
                  { value: 'direct', label: 'Direct connection' },
                ]}
              />
              <p className="field-hint max-w-2xl">
                {direct
                  ? 'The panel connects to this node at the hostname below. It must be reachable from the panel, and a hostname is required.'
                  : 'The agent calls out to the panel, so no public IP or inbound port is needed. Hostname and endpoint fields are optional in this mode.'}
              </p>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field
                label="Node hostname / FQDN"
                htmlFor={hostnameId}
                error={errors.hostname}
                hint={direct ? 'Required for direct connection. Example: node-03.example.com' : 'Optional in outbound-only mode.'}
              >
                <Input
                  id={hostnameId}
                  value={form.hostname}
                  onChange={(event) => update('hostname', event.target.value)}
                  placeholder="node-03.example.com"
                  invalid={Boolean(errors.hostname)}
                  disabled={saving}
                  spellCheck={false}
                  autoCapitalize="none"
                />
              </Field>
              <Field label="Service bind address" htmlFor={bindId} hint="Local address the agent listens on. Leave blank for automatic.">
                <Input
                  id={bindId}
                  value={form.bindAddress}
                  onChange={(event) => update('bindAddress', event.target.value)}
                  placeholder="10.24.0.20"
                  disabled={saving}
                  spellCheck={false}
                  className={errors.form ? inputClass : undefined}
                />
              </Field>
              <Field label="Service port" htmlFor={portId} error={errors.port} hint="Default 8443 — the control-plane port.">
                <Input
                  id={portId}
                  type="number"
                  min={1}
                  max={65535}
                  value={form.port}
                  onChange={(event) => update('port', event.target.value)}
                  invalid={Boolean(errors.port)}
                  disabled={saving}
                />
              </Field>
              <Field label="TLS verification" htmlFor={`${portId}-tls`} hint="Managed by the agent handshake.">
                <div id={`${portId}-tls`} className="flex h-[42px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/35 px-3">
                  <span className="text-xs text-muted-foreground">Status</span>
                  {node.tls === 'verified' ? (
                    <Chip tone="success" className="h-5 gap-1">
                      <ShieldCheck className="size-3" aria-hidden="true" />
                      Verified
                    </Chip>
                  ) : (
                    <Chip tone="warning" className="h-5">Pending</Chip>
                  )}
                </div>
              </Field>
              <Field label="SFTP address" htmlFor={sftpAddressId} hint="For file transfer only. Example: sftp.fra.example.com">
                <Input
                  id={sftpAddressId}
                  value={form.sftpAddress}
                  onChange={(event) => update('sftpAddress', event.target.value)}
                  placeholder="sftp.fra.example.com"
                  disabled={saving}
                  spellCheck={false}
                  autoCapitalize="none"
                />
              </Field>
              <Field label="SFTP port" htmlFor={sftpPortId} error={errors.sftpPort} hint="Default 2022 — separate from the service port.">
                <Input
                  id={sftpPortId}
                  type="number"
                  min={1}
                  max={65535}
                  value={form.sftpPort}
                  onChange={(event) => update('sftpPort', event.target.value)}
                  invalid={Boolean(errors.sftpPort)}
                  disabled={saving}
                />
              </Field>
            </div>
          </section>

          <div className="panel flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
              <span className={dirty ? 'status-dot bg-warning' : 'status-dot bg-success'} data-live={dirty} aria-hidden="true" />
              {dirty ? 'You have unsaved changes.' : 'All changes are saved.'}
            </p>
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" onClick={handleCancel} disabled={!dirty || saving}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={saving} disabled={!dirty}>
                {!saving ? <Save className="size-3.5" aria-hidden="true" /> : null}
                {saving ? 'Saving…' : 'Save changes'}
              </Button>
            </div>
          </div>
        </div>

        <aside className="min-w-0 space-y-5">
          <section className="panel p-5" aria-labelledby="node-facts-heading">
            <h2 id="node-facts-heading" className="mono-label text-[10px]">
              Node record
            </h2>
            <dl className="mt-3 space-y-3">
              <div className="flex items-center justify-between gap-3 text-sm">
                <dt className="flex items-center gap-2 text-xs text-muted-foreground">
                  <CalendarDays className="size-3.5" aria-hidden="true" />
                  Created
                </dt>
                <dd className="text-[12.5px] font-medium text-foreground">{formatDate(node.createdAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 text-sm">
                <dt className="flex items-center gap-2 text-xs text-muted-foreground">
                  <MapPin className="size-3.5" aria-hidden="true" />
                  Location
                </dt>
                <dd className="text-[12.5px] font-medium text-foreground">
                  {data.locations.find((item) => item.id === node.locationId)?.code ?? '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 text-sm">
                <dt className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Clock className="size-3.5" aria-hidden="true" />
                  Last seen
                </dt>
                <dd className="text-[12.5px] font-medium text-foreground">{node.status === 'pending' ? 'Never' : nodeLastSeenLabel(node)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 text-sm">
                <dt className="text-xs text-muted-foreground">Node ID</dt>
                <dd className="max-w-[140px] truncate font-mono text-[11px] text-foreground">{node.id}</dd>
              </div>
            </dl>
          </section>

          <section className="panel border-danger/25 p-5" aria-labelledby="node-danger-heading">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="size-4 text-danger" aria-hidden="true" />
              <h2 id="node-danger-heading" className="section-title">
                Danger zone
              </h2>
            </div>
            <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
              Deleting a node permanently removes its enrollment, telemetry and record. If it still hosts
              servers, deletion is blocked until they are moved or deleted.
            </p>
            <Button variant="danger-ghost" className="mt-4 w-full" onClick={onDelete}>
              <Trash2 className="size-3.5" aria-hidden="true" />
              Delete node
            </Button>
          </section>
        </aside>
      </form>

      <NodeEnrollmentPanel node={node} />
    </div>
  )
}

/* ---------------------------------------------------------------------- page */

export function NodeDetailPage() {
  const { nodeId } = useParams<{ nodeId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const { data, api } = useData()
  const toast = useToast()
  const navigate = useNavigate()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const node = data.nodes.find((item) => item.id === nodeId)

  if (!node) {
    return (
      <div className="panel p-6 sm:p-10">
        <EmptyState
          icon={<Network />}
          title="Node not found"
          description="This node may have been deleted. Return to the node list to pick another machine."
          action={
            <Link to="/admin/nodes" className={buttonClasses({ variant: 'primary' })}>
              Back to nodes
            </Link>
          }
          className="border-0 bg-transparent py-6"
        />
      </div>
    )
  }

  const location = data.locations.find((item) => item.id === node.locationId)
  const attachedServers = data.servers.filter((server) => server.nodeId === node.id)
  const runningOnNode = attachedServers.filter((server) => server.status === 'running').length

  const rawTab = searchParams.get('tab') as TabId | null
  const activeTab: TabId = rawTab && TAB_IDS.includes(rawTab) ? rawTab : 'overview'

  const setTab = (next: string) => {
    const params = new URLSearchParams(searchParams)
    if (next === 'overview') params.delete('tab')
    else params.set('tab', next)
    setSearchParams(params, { replace: true })
  }

  const handleDelete = async () => {
    if (!node) return
    setDeleting(true)
    try {
      await api.deleteNode(node.id)
      toast.success('Node deleted', `${node.name} was removed from the infrastructure.`)
      setDeleteOpen(false)
      navigate('/admin/nodes', { replace: true })
    } catch (cause) {
      toast.error('Could not delete node', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setDeleting(false)
    }
  }

  const statusToneClass =
    node.status === 'online'
      ? 'border-primary/25 bg-primary/10 text-primary'
      : node.status === 'offline'
        ? 'border-danger/25 bg-danger/10 text-danger'
        : 'border-warning/25 bg-warning/10 text-warning'

  return (
    <div className="space-y-5">
      <Link
        to="/admin/nodes"
        className="inline-flex w-fit items-center gap-1.5 rounded-md text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        All nodes
      </Link>

      <header className="panel overflow-hidden">
        <div
          className="relative p-5 sm:p-6"
          style={{
            background:
              'radial-gradient(700px 260px at 12% 0%, color-mix(in srgb, var(--primary) 12%, transparent), transparent 70%)',
          }}
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <span className={cn('flex size-12 shrink-0 items-center justify-center rounded-2xl border', statusToneClass)}>
                <ServerIcon className="size-6" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="truncate text-[1.55rem] font-semibold leading-tight tracking-[-0.035em] text-foreground sm:text-[1.9rem]">
                    {node.name}
                  </h1>
                  <StatusBadge status={node.status} />
                  <Chip tone={node.connectionMode === 'outbound' ? 'primary' : 'default'} className="h-5">
                    {node.connectionMode === 'outbound' ? 'Outbound-only' : 'Direct'}
                  </Chip>
                </div>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="size-3.5" aria-hidden="true" />
                    {location ? `${location.name}, ${location.country} · ${location.code}` : 'Unknown location'}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="size-3.5" aria-hidden="true" />
                    {node.status === 'pending' ? `Created ${timeAgo(node.createdAt)}` : `Last seen ${nodeLastSeenLabel(node)}`}
                  </span>
                </p>
                {node.description ? (
                  <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">{node.description}</p>
                ) : null}
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={() => setTab('settings')}>
                <Settings className="size-3.5" aria-hidden="true" />
                Edit node
              </Button>
              <Button variant="danger-ghost" onClick={() => setDeleteOpen(true)}>
                <Trash2 className="size-3.5" aria-hidden="true" />
                Delete
              </Button>
            </div>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-px border-t border-border bg-border/60 sm:grid-cols-4">
          <div className="bg-card px-4 py-3.5 sm:px-6">
            <dt className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
              <Cpu className="size-3" aria-hidden="true" />
              Capacity
            </dt>
            <dd className="mt-1 text-[13px] font-medium text-foreground">
              {node.cpuCores} cores · {node.memoryGb} GB · {formatStorage(node.diskGb)}
            </dd>
          </div>
          <div className="bg-card px-4 py-3.5 sm:px-6">
            <dt className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
              <ServerIcon className="size-3" aria-hidden="true" />
              Servers
            </dt>
            <dd className="mt-1 text-[13px] font-medium text-foreground">
              {attachedServers.length} attached{runningOnNode > 0 ? ` · ${runningOnNode} running` : ''}
            </dd>
          </div>
          <div className="bg-card px-4 py-3.5 sm:px-6">
            <dt className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
              <Network className="size-3" aria-hidden="true" />
              Enrollment
            </dt>
            <dd className="mt-1 text-[13px] font-medium capitalize text-foreground">{node.enrollment}</dd>
          </div>
          <div className="bg-card px-4 py-3.5 sm:px-6">
            <dt className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
              <ShieldCheck className="size-3" aria-hidden="true" />
              TLS
            </dt>
            <dd className="mt-1 text-[13px] font-medium capitalize text-foreground">
              {node.tls === 'verified' ? 'Verified' : node.tls === 'not-configured' ? 'Not configured' : node.tls}
            </dd>
          </div>
        </dl>
      </header>

      <Tabs
        ariaLabel="Node sections"
        value={activeTab}
        onChange={setTab}
        tabs={[
          { id: 'overview', label: 'Overview', icon: <LayoutDashboard /> },
          { id: 'servers', label: 'Servers', icon: <ServerIcon />, count: attachedServers.length },
          { id: 'allocations', label: 'Allocations', icon: <Network /> },
          { id: 'monitoring', label: 'Monitoring', icon: <Activity /> },
          { id: 'settings', label: 'Settings', icon: <Settings /> },
        ]}
      />

      {activeTab === 'overview' ? (
        <NodeOverviewSection node={node} onOpenMonitoring={() => setTab('monitoring')} onOpenSettings={() => setTab('settings')} />
      ) : null}
      {activeTab === 'servers' ? <NodeServersSection node={node} /> : null}
      {activeTab === 'allocations' ? <NodeAllocationsPanel nodeId={node.id} /> : null}
      {activeTab === 'monitoring' ? (
        <NodeMonitoringSection node={node} onOpenOverview={() => setTab('overview')} />
      ) : null}
      {activeTab === 'settings' ? <NodeSettingsSection node={node} onDelete={() => setDeleteOpen(true)} /> : null}

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => {
          if (!deleting) setDeleteOpen(false)
        }}
        onConfirm={handleDelete}
        title={`Delete node “${node.name}”?`}
        description={
          attachedServers.length > 0
            ? `This node still hosts ${attachedServers.length} server${attachedServers.length === 1 ? '' : 's'}. Deletion is blocked until every server has a new home.`
            : `This permanently removes the node from ${location?.name ?? 'its location'} and releases its enrollment record.`
        }
        confirmLabel="Delete node"
        busyLabel="Deleting node…"
        confirmDisabled={attachedServers.length > 0}
      >
        {attachedServers.length > 0 ? (
          <div className="space-y-2.5">
            <div className="rounded-[var(--radius-control)] border border-warning/30 bg-warning/8 px-3.5 py-3 text-xs leading-relaxed">
              <p className="font-medium text-foreground">
                Dependency: {attachedServers.length} server{attachedServers.length === 1 ? '' : 's'} on this node
              </p>
              <ul className="mt-2 space-y-1.5">
                {attachedServers.map((server) => (
                  <li key={server.id} className="flex items-center justify-between gap-3">
                    <Link
                      to={`/admin/servers/${server.id}`}
                      onClick={() => setDeleteOpen(false)}
                      className="font-medium text-primary underline-offset-4 hover:underline"
                    >
                      {server.name}
                    </Link>
                    <span className="font-mono text-[10.5px] text-muted-foreground">
                      {formatMemory(server.memoryMb)} · {server.cpuCores} vCPU
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-[11.5px] leading-relaxed text-muted-foreground">
              Open each server and move it to another online node, or delete it, before removing {node.name}.
              Nothing is deleted while dependencies remain.
            </p>
          </div>
        ) : (
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/35 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">No servers depend on this node</p>
            <p className="mt-1">
              Removing it discards its node record and telemetry history. Other nodes and
              locations are not affected.
            </p>
          </div>
        )}
      </ConfirmDialog>
    </div>
  )
}
