import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  Cpu,
  Globe,
  LayoutGrid,
  List,
  MemoryStick,
  Plus,
  SearchX,
  Server as ServerIcon,
  Users,
} from 'lucide-react'
import { Button, buttonClasses } from '@/components/ui/button'
import { EmptyState, SearchInput, Segmented } from '@/components/ui/helpers'
import { Select } from '@/components/ui/input'
import { StatusBadge } from '@/components/ui/badges'
import { Progress, usageTone } from '@/components/ui/progress'
import { CopyButton } from '@/components/ui/helpers'
import { CreateServerDialog } from '@/features/servers/CreateServerDialog'
import { ServerCard } from '@/features/servers/ServerCard'
import { ServerPowerControls } from '@/features/servers/PowerControls'
import { serverSnapshot } from '@/features/servers/server-utils'
import { useAuth } from '@/store/AuthProvider'
import { useData } from '@/store/DataProvider'
import { cn, formatMemory } from '@/lib/utils'
import type { Server, ServerStatus } from '@/types'

type SortKey = 'status' | 'name' | 'created' | 'memory' | 'players'
type StatusFilter = 'all' | ServerStatus
type ViewMode = 'grid' | 'list'

const STATUS_ORDER: Record<ServerStatus, number> = { running: 0, starting: 1, stopped: 2, offline: 3 }
const VIEW_KEY = 'silentpanel.servers.view'

function ServerListRow({ server, nodeName }: { server: Server; nodeName?: string }) {
  const snap = serverSnapshot(server)
  const memGb = server.memoryMb / 1024
  const running = server.status === 'running'
  return (
    <article className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-4">
        <Link
          to={`/servers/${server.id}`}
          className="relative block h-[64px] w-[92px] shrink-0 overflow-hidden rounded-xl border border-border bg-secondary/50"
          aria-label={`Open ${server.name}`}
        >
          {server.cover ? (
            <img src={server.cover} alt="" className="size-full object-cover" loading="lazy" />
          ) : (
            <span className="flex size-full items-center justify-center bg-gradient-to-br from-primary/20 to-secondary text-primary">
              <ServerIcon className="size-6" aria-hidden="true" />
            </span>
          )}
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/servers/${server.id}`}
              className="truncate text-[15px] font-semibold tracking-tight text-foreground transition-colors hover:text-primary"
            >
              {server.name}
            </Link>
            <StatusBadge status={server.status} className="h-5 text-[9.5px]" />
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>{server.software} {server.version}</span>
            <span aria-hidden="true">·</span>
            <span>{formatMemory(server.memoryMb)} RAM</span>
            <span aria-hidden="true">·</span>
            <span>{server.cpuCores} vCPU</span>
            {nodeName ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{nodeName}</span>
              </>
            ) : null}
          </p>
          <div className="mt-2 flex items-center gap-1.5 text-muted-foreground">
            <Globe className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate font-mono text-[11px] text-foreground/85">{server.joinAddress}</span>
            <CopyButton value={server.joinAddress} label="Copy join address" className="size-6 !h-6 !w-6" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4 lg:w-[330px] lg:shrink-0">
        <div>
          <p className="flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
            <Cpu className="size-3" aria-hidden="true" /> CPU
          </p>
          <p className="mt-1 font-mono text-xs font-medium text-foreground">
            {running ? `${snap.cpuPercent}%` : '—'}
          </p>
          <Progress value={running ? snap.cpuPercent : 0} tone={usageTone(snap.cpuPercent)} className="mt-1.5 h-1" label={`${server.name} CPU`} />
        </div>
        <div>
          <p className="flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
            <MemoryStick className="size-3" aria-hidden="true" /> RAM
          </p>
          <p className="mt-1 font-mono text-xs font-medium text-foreground">
            {running ? `${snap.ramUsedGb.toFixed(1)}/${memGb}G` : `0/${memGb}G`}
          </p>
          <Progress value={running ? snap.ramPercent : 0} tone={usageTone(snap.ramPercent)} className="mt-1.5 h-1" label={`${server.name} memory`} />
        </div>
        <div>
          <p className="flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
            <Users className="size-3" aria-hidden="true" /> Players
          </p>
          <p className="mt-1 font-mono text-xs font-medium text-foreground">
            {running ? `${server.players.online}/${server.players.max}` : `0/${server.players.max}`}
          </p>
          <p className="mt-1 truncate text-[10.5px] text-muted-foreground">{running ? 'online now' : 'offline'}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border pt-4 lg:justify-end lg:border-0 lg:pt-0">
        <ServerPowerControls server={server} size="sm" showLabels={false} />
        <Link to={`/servers/${server.id}`} className={buttonClasses({ variant: 'outline', size: 'sm', className: 'gap-1.5' })}>
          Open
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  )
}

function LoadingGrid() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-live="polite" aria-label="Loading servers">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="panel overflow-hidden">
          <div className="skeleton h-[116px] rounded-none" />
          <div className="space-y-3 p-5">
            <div className="skeleton h-4 w-2/5" />
            <div className="skeleton h-3 w-3/5" />
            <div className="skeleton h-9 w-full" />
            <div className="grid grid-cols-2 gap-3">
              <div className="skeleton h-8" />
              <div className="skeleton h-8" />
            </div>
            <div className="flex gap-2 pt-1">
              <div className="skeleton h-8 flex-1" />
              <div className="skeleton h-8 w-16" />
            </div>
          </div>
        </div>
      ))}
      <span className="sr-only">Loading your servers…</span>
    </div>
  )
}

export function ServersPage() {
  const { user } = useAuth()
  const { data } = useData()
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [sortKey, setSortKey] = useState<SortKey>('status')
  const [view, setView] = useState<ViewMode>(() => {
    try {
      return window.localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'
    } catch {
      return 'grid'
    }
  })
  const [createOpen, setCreateOpen] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const timer = window.setTimeout(() => setLoading(false), 550)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_KEY, view)
    } catch {
      // View preference is best-effort.
    }
  }, [view])

  const myServers = useMemo(
    () => data.servers.filter((server) => server.ownerId === user?.id),
    [data.servers, user?.id],
  )
  const nodeName = (nodeId: string) => data.nodes.find((node) => node.id === nodeId)?.name

  const counts = useMemo(() => {
    const base: Record<StatusFilter, number> = { all: myServers.length, running: 0, stopped: 0, starting: 0, offline: 0 }
    for (const server of myServers) base[server.status] += 1
    return base
  }, [myServers])

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    const list = myServers.filter((server) => {
      if (statusFilter !== 'all' && server.status !== statusFilter) return false
      if (!normalized) return true
      const haystack = [
        server.name,
        server.software,
        server.version,
        server.joinAddress,
        nodeName(server.nodeId) ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(normalized)
    })
    return [...list].sort((a, b) => {
      switch (sortKey) {
        case 'name':
          return a.name.localeCompare(b.name)
        case 'created':
          return b.createdAt - a.createdAt
        case 'memory':
          return b.memoryMb - a.memoryMb
        case 'players':
          return b.players.online - a.players.online
        default:
          return STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.name.localeCompare(b.name)
      }
    })
  }, [myServers, query, statusFilter, sortKey, data.nodes])

  const filtersActive = query.trim().length > 0 || statusFilter !== 'all'
  const clearFilters = () => {
    setQuery('')
    setStatusFilter('all')
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Your fleet</p>
          <h1 className="mt-2 text-[1.65rem] font-semibold leading-tight tracking-[-0.035em] text-foreground sm:text-[2rem]">
            My servers
          </h1>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Every world you own, with its live status, allocation and join address in one place.
          </p>
        </div>
        <Button variant="primary" onClick={() => setCreateOpen(true)}>
          <Plus className="size-4" aria-hidden="true" />
          New server
        </Button>
      </div>

      <div className="panel flex flex-col gap-3 p-3.5 sm:p-4 lg:flex-row lg:items-center">
        <div className="min-w-0 flex-1">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search by name, software, node or address…"
            ariaLabel="Search your servers"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            className="min-w-[160px]"
          >
            <option value="all">All statuses ({counts.all})</option>
            <option value="running">Running ({counts.running})</option>
            <option value="starting">Starting ({counts.starting})</option>
            <option value="stopped">Stopped ({counts.stopped})</option>
            <option value="offline">Offline ({counts.offline})</option>
          </Select>
          <Select
            aria-label="Sort servers"
            value={sortKey}
            onChange={(event) => setSortKey(event.target.value as SortKey)}
            className="min-w-[170px]"
          >
            <option value="status">Status (online first)</option>
            <option value="name">Name (A–Z)</option>
            <option value="created">Newest first</option>
            <option value="memory">Memory (high to low)</option>
            <option value="players">Players online</option>
          </Select>
          <Segmented<ViewMode>
            ariaLabel="Server layout"
            value={view}
            onChange={setView}
            className="shrink-0"
            options={[
              { value: 'grid', label: '', icon: <LayoutGrid />, title: 'Grid view' },
              { value: 'list', label: '', icon: <List />, title: 'List view' },
            ]}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <p aria-live="polite">
          {loading
            ? 'Loading servers…'
            : `Showing ${filtered.length} of ${myServers.length} server${myServers.length === 1 ? '' : 's'}`}
        </p>
        {filtersActive && !loading ? (
          <button
            type="button"
            onClick={clearFilters}
            className="rounded-md px-2 py-1 font-medium text-primary transition-colors hover:bg-primary/10"
          >
            Clear filters
          </button>
        ) : null}
      </div>

      {loading ? (
        <LoadingGrid />
      ) : myServers.length === 0 ? (
        <EmptyState
          icon={<ServerIcon />}
          title="No servers yet"
          description="Create your first server to use the console, backups, files, players and live telemetry."
          action={
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" aria-hidden="true" />
              Create your first server
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<SearchX />}
          title="No servers match those filters"
          description="Try a different search term or widen the status filter to see more of your fleet."
          action={
            <Button variant="secondary" onClick={clearFilters}>
              Clear filters
            </Button>
          }
        />
      ) : view === 'grid' ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((server) => (
            <ServerCard key={server.id} server={server} nodeName={nodeName(server.nodeId)} />
          ))}
        </div>
      ) : (
        <div className={cn('panel divide-y divide-border overflow-hidden')}>
          {filtered.map((server) => (
            <ServerListRow key={server.id} server={server} nodeName={nodeName(server.nodeId)} />
          ))}
        </div>
      )}

      <CreateServerDialog open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  )
}
