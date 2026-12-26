import { lazy, Suspense, useEffect, useMemo } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  Archive,
  CalendarDays,
  FolderOpen,
  Gauge,
  Globe,
  MapPin,
  Network,
  Server as ServerIcon,
  Settings,
  ShieldAlert,
  Puzzle,
  Terminal,
  Users,
  Sparkles,
  Loader2,
} from 'lucide-react'
import { Tabs } from '@/components/ui/tabs'
import { StatusBadge } from '@/components/ui/badges'
import { CopyButton, EmptyState } from '@/components/ui/helpers'
import { buttonClasses } from '@/components/ui/button'
import { ServerPowerControls } from '@/features/servers/PowerControls'
import { OverviewTab } from '@/features/servers/tabs/OverviewTab'
import { useAuth } from '@/store/AuthProvider'
import { useData } from '@/store/DataProvider'
import { formatDate, formatMemory } from '@/lib/utils'

const ConsoleTab = lazy(() => import('@/features/servers/tabs/ConsoleTab').then((m) => ({ default: m.ConsoleTab })))
const FilesTab = lazy(() => import('@/features/servers/tabs/FilesTab').then((m) => ({ default: m.FilesTab })))
const BackupsTab = lazy(() => import('@/features/servers/tabs/BackupsTab').then((m) => ({ default: m.BackupsTab })))
const SubusersTab = lazy(() => import('@/features/servers/tabs/SubusersTab').then((m) => ({ default: m.SubusersTab })))
const PlayersTab = lazy(() => import('@/features/servers/tabs/PlayersTab').then((m) => ({ default: m.PlayersTab })))
const AddonsTab = lazy(() => import('@/features/servers/tabs/AddonsTab').then((m) => ({ default: m.AddonsTab })))
const AiTab = lazy(() => import('@/features/servers/tabs/AiTab').then((m) => ({ default: m.AiTab })))
const ServerSettingsTab = lazy(() => import('@/features/servers/ServerSettingsTab').then((m) => ({ default: m.ServerSettingsTab })))

const TAB_IDS = ['overview', 'console', 'files', 'backups', 'players', 'addons', 'ai', 'settings', 'subusers'] as const
type TabId = (typeof TAB_IDS)[number]

export function ServerPage() {
  const { serverId } = useParams<{ serverId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuth()
  const { data, refreshServer } = useData()

  const server = data.servers.find((item) => item.id === serverId)

  // Load only the current server's detail data, and keep its node status live.
  useEffect(() => {
    if (!serverId) return
    void refreshServer(serverId)
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshServer(serverId)
    }, 10000)
    const onVisible = () => {
      if (!document.hidden) void refreshServer(serverId)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [serverId, refreshServer])

  const rawTabParam = searchParams.get('tab')
  useEffect(() => {
    if (rawTabParam !== 'network') return
    const params = new URLSearchParams(searchParams)
    params.set('tab', 'settings')
    params.set('section', 'connectivity')
    setSearchParams(params, { replace: true })
  }, [rawTabParam, searchParams, setSearchParams])

  const canAccess = Boolean(
    server && user && (user.role === 'admin' || server.ownerId === user.id || server.subusers.some((sub) => sub.id === user.id)),
  )

  const node = useMemo(
    () => (server ? data.nodes.find((item) => item.id === server.nodeId) : undefined),
    [data.nodes, server],
  )
  const location = useMemo(
    () => (node ? data.locations.find((item) => item.id === node.locationId) : undefined),
    [data.locations, node],
  )
  const nodeOffline = Boolean(node && (node.status === 'offline' || node.status === 'reconnecting'))
  const displayStatus: Server['status'] =
    server?.status === 'offline' && !nodeOffline ? 'stopped' : server?.status ?? 'stopped'

  if (!server) {
    return (
      <div className="panel p-6 sm:p-10">
        <EmptyState
          icon={<ServerIcon />}
          title="Server not found"
          description="This server may have been deleted, or the link is out of date. Head back to your server list to pick another world."
          action={
            <Link to="/servers" className={buttonClasses({ variant: 'primary' })}>
              Back to My Servers
            </Link>
          }
          className="border-0 bg-transparent py-6"
        />
      </div>
    )
  }

  if (!canAccess) {
    return (
      <div className="panel p-6 sm:p-10">
        <EmptyState
          icon={<ShieldAlert />}
          title="You don’t have access to this server"
          description="This server belongs to another account. If someone invited you to help, ask the owner to add you as a subuser from their server settings."
          action={
            <Link to="/servers" className={buttonClasses({ variant: 'primary' })}>
              Back to My Servers
            </Link>
          }
          className="border-0 bg-transparent py-6"
        />
      </div>
    )
  }

  const rawTab = rawTabParam as TabId | null
  const activeTab: TabId = rawTabParam === 'network' ? 'settings' : rawTab && TAB_IDS.includes(rawTab) ? rawTab : 'overview'

  const setTab = (next: string) => {
    const params = new URLSearchParams(searchParams)
    if (next === 'overview') params.delete('tab')
    else params.set('tab', next)
    if (next !== 'settings') params.delete('section')
    setSearchParams(params, { replace: true })
  }

  const refreshCurrentServer = async () => {
    if (serverId) await refreshServer(serverId)
  }

  return (
    <div className="space-y-5">
      <header className="panel server-card overflow-hidden">
        <div className="relative h-28 shrink-0 sm:h-32">
          {server.cover ? (
            <img src={server.cover} alt="" className="server-cover" width={1200} height={400} />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-primary/25 via-secondary to-card">
              <div
                className="absolute inset-0 opacity-40"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, color-mix(in srgb, var(--foreground) 7%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--foreground) 7%, transparent) 1px, transparent 1px)',
                  backgroundSize: '28px 28px',
                }}
                aria-hidden="true"
              />
              <ServerIcon className="absolute -bottom-8 right-6 size-40 text-primary/10" strokeWidth={1} aria-hidden="true" />
            </div>
          )}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(4,8,10,0.25) 0%, rgba(4,8,10,0.08) 35%, color-mix(in srgb, var(--card) 78%, transparent) 100%)',
            }}
            aria-hidden="true"
          />
          <div className="absolute left-4 top-4 z-[2] flex flex-wrap items-center gap-2">
            <StatusBadge
              status={displayStatus}
              className="border-white/10 bg-[#070b0e]/65 text-white backdrop-blur-md [&[class*='chip-success']]:text-[#6df0b1] [&[class*='chip-warning']]:text-[#ffc56b] [&[class*='chip-danger']]:text-[#ff8a93]"
            />
            <span className="inline-flex h-[26px] items-center rounded-full border border-white/10 bg-[#070b0e]/65 px-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-white/85 backdrop-blur-md">
              {server.software} {server.version}
            </span>
          </div>
        </div>

        <div className="relative -mt-6 grid gap-3 px-4 pb-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div className="min-w-0 rounded-[calc(var(--radius-card)-4px)] border border-border bg-card/95 p-4 shadow-xl backdrop-blur-xl sm:p-5">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
                <ServerIcon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h1 className="truncate text-[1.35rem] font-semibold leading-tight tracking-[-0.03em] text-foreground sm:text-[1.55rem]">
                  {server.name}
                </h1>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <MapPin className="size-3.5" aria-hidden="true" />
                    {location ? `${location.name}, ${location.country}` : 'Unknown location'}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Network className="size-3.5" aria-hidden="true" />
                    {node?.name ?? 'Unknown node'}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <CalendarDays className="size-3.5" aria-hidden="true" />
                    Created {formatDate(server.createdAt)}
                  </span>
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <div className="flex min-w-0 items-center gap-1.5 rounded-[var(--radius-control)] border border-border bg-secondary/40 py-1 pl-2.5 pr-1">
                <Globe className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="truncate font-mono text-[11.5px] text-foreground/90">{server.joinAddress}</span>
                <CopyButton
                  value={server.joinAddress}
                  label="Copy join address"
                  className="size-7 !h-7 !w-7"
                  variant="ghost"
                />
              </div>
              <span className="chip">{formatMemory(server.memoryMb)} RAM</span>
              <span className="chip">{server.cpuCores} vCPU</span>
              <span className="chip">{server.players.max} slots</span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-[calc(var(--radius-card)-4px)] border border-border bg-card/95 p-2.5 shadow-xl backdrop-blur-xl lg:justify-start">
            <ServerPowerControls server={server} size="md" showLabels />
          </div>
        </div>
      </header>

      <div>
        <Tabs
          ariaLabel="Server sections"
          value={activeTab}
          onChange={setTab}
          tabs={[
            { id: 'overview', label: 'Overview', icon: <Gauge /> },
            { id: 'console', label: 'Console', icon: <Terminal /> },
            { id: 'files', label: 'Files', icon: <FolderOpen /> },
            { id: 'backups', label: 'Backups', icon: <Archive />, count: server.backups.length },
            { id: 'players', label: 'Players', icon: <Users /> },
            { id: 'addons', label: 'Add-ons', icon: <Puzzle /> },
            { id: 'ai', label: 'AI Assistant', icon: <Sparkles /> },
            { id: 'settings', label: 'Settings', icon: <Settings /> },
            { id: 'subusers', label: 'Subusers', icon: <Users />, count: server.subusers.length },
          ]}
        />
      </div>

      <Suspense
        fallback={
          <div className="panel flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" /> Loading section…
          </div>
        }
      >
        {activeTab === 'overview' ? <OverviewTab server={server} /> : null}
        {activeTab === 'console' ? <ConsoleTab server={server} /> : null}
        {activeTab === 'files' ? <FilesTab server={server} /> : null}
        {activeTab === 'backups' ? <BackupsTab server={server} /> : null}
        {activeTab === 'players' ? <PlayersTab server={server} /> : null}
        {activeTab === 'addons' ? <AddonsTab server={server} /> : null}
        {activeTab === 'ai' ? <AiTab server={server} /> : null}
        {activeTab === 'settings' ? <ServerSettingsTab server={server} onUpdated={refreshCurrentServer} /> : null}
        {activeTab === 'subusers' ? <SubusersTab server={server} /> : null}
      </Suspense>
    </div>
  )
}
