import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  Archive,
  Clock,
  LogIn,
  MapPin,
  Network,
  Plus,
  Server as ServerIcon,
  Settings,
  UserPlus,
  Users,
} from 'lucide-react'
import { ResourceChart } from '@/components/charts/ResourceChart'
import { Button, buttonClasses } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/helpers'
import { StatCard } from '@/components/ui/stat-card'
import { CreateServerDialog } from '@/features/servers/CreateServerDialog'
import { ServerCard } from '@/features/servers/ServerCard'
import { serverDiskUsedGb, serverSnapshot, serverTelemetryConfig } from '@/features/servers/server-utils'
import { useTelemetry } from '@/hooks/useTelemetry'
import { useAuth } from '@/store/AuthProvider'
import { useData } from '@/store/DataProvider'
import { cn, formatMemory, longDate, round, timeAgo } from '@/lib/utils'
import type { ActivityItem, TelemetryConfig } from '@/types'

const ACTIVITY_ICON: Record<ActivityItem['targetType'], typeof ServerIcon> = {
  server: ServerIcon,
  backup: Archive,
  node: Network,
  subuser: UserPlus,
  user: Users,
  location: MapPin,
  settings: Settings,
  auth: LogIn,
}

const ACTIVITY_TONE: Record<ActivityItem['tone'], string> = {
  info: 'border-info/25 bg-info/10 text-info',
  success: 'border-success/25 bg-success/10 text-success',
  warning: 'border-warning/25 bg-warning/10 text-warning',
  danger: 'border-danger/25 bg-danger/10 text-danger',
}

const STATUS_ORDER: Record<string, number> = { running: 0, starting: 1, stopped: 2, offline: 3 }

export function DashboardPage() {
  const { user } = useAuth()
  const { data } = useData()
  const [createOpen, setCreateOpen] = useState(false)

  const myServers = useMemo(
    () => data.servers.filter((server) => server.ownerId === user?.id),
    [data.servers, user?.id],
  )
  const sortedServers = useMemo(
    () => [...myServers].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]),
    [myServers],
  )
  const runningServers = myServers.filter((server) => server.status === 'running')
  const nodeName = (nodeId: string) => data.nodes.find((node) => node.id === nodeId)?.name

  const totalAllocatedMb = myServers.reduce((sum, server) => sum + server.memoryMb, 0)
  const playersOnline = runningServers.reduce((sum, server) => sum + server.players.online, 0)
  const uniqueNodes = new Set(myServers.map((server) => server.nodeId)).size

  const aggregateConfig = useMemo<TelemetryConfig>(() => {
    const snapshots = runningServers.map(serverSnapshot)
    const memoryMaxGb = runningServers.reduce((sum, server) => sum + server.memoryMb / 1024, 0)
    const memoryUsedGb = snapshots.reduce((sum, snap) => sum + snap.ramUsedGb, 0)
    const cpuBase = snapshots.length > 0 ? round(snapshots.reduce((sum, snap) => sum + snap.cpuPercent, 0) / snapshots.length, 1) : 18
    return {
      kind: 'aggregate' as const,
      seed: `dashboard-${user?.id ?? 'guest'}`,
      active: runningServers.length > 0,
      cpuBase,
      cpuVariance: 3.1,
      ramBaseGb: memoryUsedGb || memoryMaxGb * 0.45,
      ramMaxGb: Math.max(memoryMaxGb, 1),
      diskBaseGb: myServers.reduce((sum, server) => sum + serverDiskUsedGb(server), 0),
      diskMaxGb: Math.max(myServers.reduce((sum, server) => sum + server.diskGb, 0), 1),
      netBaseKbps: runningServers.reduce(
        (sum, server) => sum + serverTelemetryConfig(server).netBaseKbps,
        0,
      ),
      maxPlayers: myServers.reduce((sum, server) => sum + server.players.max, 0),
    }
  }, [myServers, runningServers, user?.id])

  const telemetry = useTelemetry(aggregateConfig)

  const pulseData = useMemo(
    () =>
      telemetry.seriesFor(15).map((point) => ({
        t: point.t,
        cpu: point.cpu,
        memory: aggregateConfig.ramMaxGb > 0 ? round((point.ramUsedGb / aggregateConfig.ramMaxGb) * 100, 1) : 0,
      })),
    [telemetry, aggregateConfig.ramMaxGb],
  )

  const recentActivity = useMemo(
    () =>
      data.activity
        .filter((item) => item.ownerId === user?.id || item.actorId === user?.id)
        .slice(0, 5),
    [data.activity, user?.id],
  )

  const today = longDate(Date.now())

  return (
    <div className="space-y-6 lg:space-y-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-muted-foreground">{today}</p>
          <h1 className="mt-2 text-balance text-[1.65rem] font-semibold leading-tight tracking-[-0.035em] text-foreground sm:text-[2rem]">
            Welcome back, <span className="text-primary">{user?.username}</span>.
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {myServers.length === 0
              ? 'Your workspace is ready for its first world.'
              : `Here’s what’s happening across your worlds today.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" aria-hidden="true" />
            New server
          </Button>
        </div>
      </div>

      <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Servers"
          value={myServers.length}
          hint={
            myServers.length === 0
              ? 'No servers yet'
              : `${myServers.length - runningServers.length} not running right now`
          }
          icon={<ServerIcon />}
          tone="primary"
        />
        <StatCard
          label="Running"
          value={runningServers.length}
          hint={myServers.length === 0 ? 'Nothing deployed yet' : `of ${myServers.length} server${myServers.length === 1 ? '' : 's'}`}
          icon={<Activity />}
          tone="success"
        />
        <StatCard
          label="Allocated memory"
          value={totalAllocatedMb > 0 ? formatMemory(totalAllocatedMb) : '0 GB'}
          hint={uniqueNodes > 0 ? `Across ${uniqueNodes} node${uniqueNodes === 1 ? '' : 's'}` : 'Memory appears here once you deploy'}
          icon={<Network />}
          tone="info"
        />
        <StatCard
          label="Players online"
          value={playersOnline}
          hint={runningServers.length > 0 ? `Across ${runningServers.length} live server${runningServers.length === 1 ? '' : 's'}` : 'No live servers'}
          icon={<Users />}
          tone="warning"
        />
      </div>

      {myServers.length === 0 ? (
        <section className="panel relative overflow-hidden px-6 py-12 text-center sm:px-10 sm:py-16">
          <div
            className="pointer-events-none absolute inset-0 opacity-60"
            style={{
              background:
                'radial-gradient(600px 300px at 50% 0%, color-mix(in srgb, var(--primary) 15%, transparent), transparent 70%)',
            }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-0 opacity-40"
            style={{
              backgroundImage:
                'linear-gradient(to right, color-mix(in srgb, var(--foreground) 5%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--foreground) 5%, transparent) 1px, transparent 1px)',
              backgroundSize: '44px 44px',
              maskImage: 'radial-gradient(ellipse 70% 70% at 50% 40%, #000 10%, transparent 80%)',
              WebkitMaskImage: 'radial-gradient(ellipse 70% 70% at 50% 40%, #000 10%, transparent 80%)',
            }}
            aria-hidden="true"
          />
          <div className="relative mx-auto max-w-lg">
            <div className="mx-auto flex size-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary shadow-[0_20px_50px_-20px_var(--primary)]">
              <ServerIcon className="size-7" aria-hidden="true" />
            </div>
            <p className="eyebrow mt-6">Empty workspace</p>
            <h2 className="mt-3 text-balance text-2xl font-semibold tracking-[-0.035em] text-foreground sm:text-[1.85rem]">
              Your first world starts here.
            </h2>
            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
              This account has no servers yet. Create a server to use the console, file manager, backups and live telemetry.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
              <Button variant="primary" size="lg" onClick={() => setCreateOpen(true)} data-autofocus="true">
                <Plus className="size-4" aria-hidden="true" />
                Create your first server
              </Button>
              <Link to="/settings?tab=appearance" className={buttonClasses({ variant: 'outline', size: 'lg' })}>
                Personalise your workspace
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              Signed in to the SILENTPANEL hosting panel
            </p>
          </div>
        </section>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_370px]">
          <div className="min-w-0 space-y-5">
            <section aria-labelledby="your-servers-heading">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h2 id="your-servers-heading" className="section-title">
                    Your servers
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {runningServers.length > 0
                      ? `${runningServers.length} live now`
                      : 'Nothing is running at the moment'}
                  </p>
                </div>
                <Link
                  to="/servers"
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
                >
                  View all servers
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
              <div className="stagger grid gap-4 sm:grid-cols-2">
                {sortedServers.slice(0, 4).map((server) => (
                  <ServerCard key={server.id} server={server} nodeName={nodeName(server.nodeId)} />
                ))}
              </div>
            </section>
          </div>

          <aside className="min-w-0 space-y-5">
            {runningServers.length > 0 ? (
              <ResourceChart
                title="Resource pulse"
                subtitle="Combined CPU and memory across running servers"
                icon={<Activity />}
                
                data={pulseData}
                series={[
                  { key: 'cpu', label: 'CPU average', color: 'var(--chart-1)', format: (value) => `${value.toFixed(0)}%` },
                  { key: 'memory', label: 'Memory used', color: 'var(--chart-2)', format: (value) => `${value.toFixed(0)}%` },
                ]}
                height={196}
                yMax={100}
                yTickFormatter={(value) => `${value}%`}
                showLegend
              />
            ) : (
              <section className="panel p-5">
                <div className="flex items-start gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
                    <Activity className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="section-title">Resource pulse</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">Live usage across your running servers</p>
                  </div>
                </div>
                <div className="mt-5 rounded-xl border border-dashed border-border px-4 py-7 text-center">
                  <p className="text-sm font-medium text-foreground">No live telemetry yet</p>
                  <p className="mx-auto mt-1 max-w-[230px] text-xs leading-relaxed text-muted-foreground">
                    Start one of your servers and its CPU and memory history will appear here.
                  </p>
                </div>
              </section>
            )}

            <section className="panel p-5" aria-labelledby="recent-activity-heading">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Clock className="size-4 text-primary" aria-hidden="true" />
                  <h2 id="recent-activity-heading" className="section-title">
                    Recent activity
                  </h2>
                </div>
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Activity</span>
              </div>
              {recentActivity.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-border px-4 py-6 text-center text-xs leading-relaxed text-muted-foreground">
                  Actions you take on your servers will show up here.
                </p>
              ) : (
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
              )}
            </section>
          </aside>
        </div>
      )}

      <CreateServerDialog open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  )
}
