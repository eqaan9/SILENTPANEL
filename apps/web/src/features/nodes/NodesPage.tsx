import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowUpRight,
  Cpu,
  Ellipsis,
  HardDrive,
  MapPin,
  MemoryStick,
  Network,
  Pencil,
  Plus,
  SearchX,
  Server as ServerIcon,
  Trash2,
} from 'lucide-react'
import { Button, buttonClasses } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { EmptyState, SearchInput } from '@/components/ui/helpers'
import { Select } from '@/components/ui/input'
import { StatusBadge } from '@/components/ui/badges'
import { Tabs } from '@/components/ui/tabs'
import { Menu, MenuItem, MenuSeparator } from '@/components/ui/menu'
import { Progress, usageTone } from '@/components/ui/progress'
import { AddNodeWizard } from '@/features/nodes/AddNodeWizard'
import { LocationsPanel } from '@/features/nodes/LocationsPanel'
import { nodeLastSeenLabel } from '@/features/servers/server-utils'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { formatGb, formatStorage, round, timeAgo } from '@/lib/utils'
import type { Node, NodeStatus } from '@/types'

type StatusFilter = 'all' | NodeStatus

function NodeCard({ node, onDelete }: { node: Node; onDelete: (node: Node) => void }) {
  const { data } = useData()
  const navigate = useNavigate()
  const location = data.locations.find((item) => item.id === node.locationId)
  const attached = data.servers.filter((server) => server.nodeId === node.id)
  const live = node.status === 'online'
  const staleKnown = node.status === 'reconnecting'
  const cpuPercent = live ? node.cpuUsage : 0
  const ramPercent = node.memoryGb > 0 ? round((node.ramUsageGb / node.memoryGb) * 100, 1) : 0
  const diskPercent = node.diskGb > 0 ? round((node.diskUsedGb / node.diskGb) * 100, 1) : 0
  const showRam = live || staleKnown
  const ramValue = showRam ? node.ramUsageGb : 0
  const diskValue = node.diskUsedGb

  return (
    <article className="panel panel-interactive flex flex-col p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={
              node.status === 'online'
                ? 'flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary'
                : node.status === 'pending' || node.status === 'reconnecting'
                  ? 'flex size-10 shrink-0 items-center justify-center rounded-xl border border-warning/25 bg-warning/10 text-warning'
                  : 'flex size-10 shrink-0 items-center justify-center rounded-xl border border-danger/25 bg-danger/10 text-danger'
            }
          >
            <ServerIcon className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <Link
              to={`/admin/nodes/${node.id}`}
              className="block truncate text-[15px] font-semibold tracking-tight text-foreground transition-colors hover:text-primary"
            >
              {node.name}
            </Link>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3" aria-hidden="true" />
                {location ? `${location.name}, ${location.country}` : 'Unknown location'}
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.06em]">{location?.code ?? '—'}</span>
            </p>
            {node.description ? (
              <p className="mt-1 line-clamp-1 text-[11.5px] text-muted-foreground/85">{node.description}</p>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <StatusBadge status={node.status} className="h-6" />
          <Menu
            align="end"
            width={210}
            label={`Actions for ${node.name}`}
            trigger={(props) => (
              <button
                type="button"
                {...props}
                className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                aria-label={`Actions for ${node.name}`}
              >
                <Ellipsis className="size-4" aria-hidden="true" />
              </button>
            )}
          >
            {(close) => (
              <>
                <MenuItem
                  icon={<ArrowUpRight />}
                  onClick={() => {
                    close()
                    navigate(`/admin/nodes/${node.id}`)
                  }}
                >
                  Open node
                </MenuItem>
                <MenuItem
                  icon={<Pencil />}
                  onClick={() => {
                    close()
                    navigate(`/admin/nodes/${node.id}?tab=settings`)
                  }}
                >
                  Edit node
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  icon={<Trash2 />}
                  danger
                  onClick={() => {
                    close()
                    onDelete(node)
                  }}
                >
                  Delete node
                </MenuItem>
              </>
            )}
          </Menu>
        </div>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
              <Cpu className="size-3" aria-hidden="true" />
              CPU
            </span>
            <span className="font-mono text-[11px] font-medium text-foreground">
              {live ? `${node.cpuUsage}%` : '—'}
            </span>
          </div>
          <Progress value={cpuPercent} tone={usageTone(cpuPercent)} className="mt-1.5 h-1.5" label={`${node.name} CPU utilization`} />
          <p className="mt-1 text-[10.5px] text-muted-foreground">{node.cpuCores} cores available</p>
        </div>
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
              <MemoryStick className="size-3" aria-hidden="true" />
              RAM
            </span>
            <span className="font-mono text-[11px] font-medium text-foreground">
              {showRam && node.ramUsageGb > 0 ? `${formatGb(ramValue, 1)} / ${node.memoryGb}G` : `— / ${node.memoryGb}G`}
            </span>
          </div>
          <Progress
            value={ramValue}
            max={node.memoryGb}
            tone={usageTone(ramPercent)}
            className="mt-1.5 h-1.5"
            label={`${node.name} memory utilization`}
          />
          <p className="mt-1 text-[10.5px] text-muted-foreground">
            {staleKnown && node.ramUsageGb > 0 ? 'Last known before disconnect' : 'Actual utilization'}
          </p>
        </div>
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
              <HardDrive className="size-3" aria-hidden="true" />
              Disk
            </span>
            <span className="font-mono text-[11px] font-medium text-foreground">
              {formatStorage(diskValue)} / {formatStorage(node.diskGb)}
            </span>
          </div>
          <Progress
            value={diskValue}
            max={node.diskGb}
            tone={usageTone(diskPercent)}
            className="mt-1.5 h-1.5"
            label={`${node.name} disk usage`}
          />
          <p className="mt-1 text-[10.5px] text-muted-foreground">{node.diskType === 'nvme' ? 'NVMe' : 'SSD'} storage</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip h-6">
            <ServerIcon className="size-3" aria-hidden="true" />
            {attached.length} server{attached.length === 1 ? '' : 's'}
          </span>
          <span className="chip h-6">
            <Network className="size-3" aria-hidden="true" />
            {node.connectionMode === 'outbound' ? 'Outbound-only' : 'Direct'}
          </span>
          <span className="text-[11px] text-muted-foreground">
            {node.status === 'pending'
              ? `Created ${timeAgo(node.createdAt)}`
              : `Last seen ${nodeLastSeenLabel(node)}`}
          </span>
        </div>
        <Link
          to={`/admin/nodes/${node.id}`}
          className={buttonClasses({ variant: 'outline', size: 'sm', className: 'gap-1.5' })}
        >
          Open node
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  )
}

function NodesSkeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-2" role="status" aria-label="Loading nodes">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="panel p-5">
          <div className="flex items-center gap-3">
            <div className="skeleton size-10 rounded-xl" />
            <div className="flex-1 space-y-2">
              <div className="skeleton h-4 w-36" />
              <div className="skeleton h-3 w-48" />
            </div>
            <div className="skeleton h-6 w-20 rounded-full" />
          </div>
          <div className="mt-5 grid grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((__, i) => (
              <div key={i} className="space-y-2">
                <div className="skeleton h-3 w-16" />
                <div className="skeleton h-1.5 w-full" />
                <div className="skeleton h-2.5 w-20" />
              </div>
            ))}
          </div>
          <div className="mt-5 flex justify-between border-t border-border pt-4">
            <div className="skeleton h-6 w-40" />
            <div className="skeleton h-8 w-28" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading nodes…</span>
    </div>
  )
}

export function NodesPage() {
  const { data, api } = useData()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const activeTab = searchParams.get('tab') === 'locations' ? 'locations' : 'nodes'
  const [wizardOpen, setWizardOpen] = useState(searchParams.get('new') === '1')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [locationFilter, setLocationFilter] = useState('all')
  const [deleteTarget, setDeleteTarget] = useState<Node | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const timer = window.setTimeout(() => setLoading(false), 460)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (searchParams.get('new') === '1') setWizardOpen(true)
  }, [searchParams])

  const setTab = (next: string) => {
    const params = new URLSearchParams(searchParams)
    if (next === 'nodes') params.delete('tab')
    else params.set('tab', next)
    setSearchParams(params, { replace: true })
  }

  const openWizard = () => setWizardOpen(true)

  const closeWizard = () => {
    setWizardOpen(false)
    if (searchParams.has('new')) {
      const params = new URLSearchParams(searchParams)
      params.delete('new')
      setSearchParams(params, { replace: true })
    }
  }

  const counts = useMemo(() => {
    const base: Record<StatusFilter, number> = { all: data.nodes.length, online: 0, reconnecting: 0, offline: 0, pending: 0 }
    for (const node of data.nodes) base[node.status] += 1
    return base
  }, [data.nodes])

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    return data.nodes.filter((node) => {
      if (statusFilter !== 'all' && node.status !== statusFilter) return false
      if (locationFilter !== 'all' && node.locationId !== locationFilter) return false
      if (!normalized) return true
      const location = data.locations.find((item) => item.id === node.locationId)
      const haystack = [node.name, node.hostname, node.description, location?.name ?? '', location?.country ?? '', location?.code ?? '']
        .join(' ')
        .toLowerCase()
      return haystack.includes(normalized)
    })
  }, [data.nodes, data.locations, query, statusFilter, locationFilter])

  const filtersActive = query.trim().length > 0 || statusFilter !== 'all' || locationFilter !== 'all'
  const clearFilters = () => {
    setQuery('')
    setStatusFilter('all')
    setLocationFilter('all')
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    await api.deleteNode(target.id)
    toast.success('Node deleted', `${target.name} was removed from the infrastructure.`)
    setDeleteTarget(null)
  }

  const deleteAttached = deleteTarget ? data.servers.filter((server) => server.nodeId === deleteTarget.id) : []
  const deleteLocation = deleteTarget ? data.locations.find((item) => item.id === deleteTarget.locationId) : undefined

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow text-warning">Infrastructure</p>
          <h1 className="mt-2 text-[1.65rem] font-semibold leading-tight tracking-[-0.035em] text-foreground sm:text-[2rem]">
            {activeTab === 'nodes' ? 'Nodes' : 'Locations'}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {activeTab === 'nodes'
              ? 'The machines that power your servers. Add a node with a plain-language wizard, watch enrollment and keep an eye on resource health.'
              : 'Regions where nodes can be placed. Locations group nodes geographically so players know where their world lives.'}
          </p>
        </div>
        {activeTab === 'nodes' ? (
          <Button variant="primary" onClick={openWizard}>
            <Plus className="size-4" aria-hidden="true" />
            Add node
          </Button>
        ) : null}
      </div>

      <Tabs
        ariaLabel="Infrastructure sections"
        variant="pill"
        value={activeTab}
        onChange={setTab}
        tabs={[
          { id: 'nodes', label: 'Nodes', icon: <Network />, count: data.nodes.length },
          { id: 'locations', label: 'Locations', icon: <MapPin />, count: data.locations.length },
        ]}
      />

      {activeTab === 'nodes' ? (
        <div className="space-y-5" role="tabpanel" id="panel-nodes" aria-labelledby="tab-nodes">
          <div className="panel flex flex-col gap-3 p-3.5 sm:p-4 xl:flex-row xl:items-center">
            <div className="min-w-0 flex-1">
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder="Search nodes by name, hostname, location or description…"
                ariaLabel="Search nodes"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <Select
                aria-label="Filter nodes by status"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                className="min-w-[160px]"
              >
                <option value="all">All statuses ({counts.all})</option>
                <option value="online">Online ({counts.online})</option>
                <option value="reconnecting">Reconnecting ({counts.reconnecting})</option>
                <option value="offline">Offline ({counts.offline})</option>
                <option value="pending">Pending ({counts.pending})</option>
              </Select>
              <Select
                aria-label="Filter nodes by location"
                value={locationFilter}
                onChange={(event) => setLocationFilter(event.target.value)}
                className="min-w-[170px]"
              >
                <option value="all">All locations</option>
                {data.locations.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name} ({location.code})
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <p aria-live="polite">
              {loading
                ? 'Loading nodes…'
                : `Showing ${filtered.length} of ${data.nodes.length} node${data.nodes.length === 1 ? '' : 's'} · ${counts.online} online, ${counts.reconnecting} reconnecting, ${counts.offline} offline, ${counts.pending} pending`}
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
            <NodesSkeleton />
          ) : data.nodes.length === 0 ? (
            <EmptyState
              icon={<Network />}
              title="No nodes yet"
              description="Add the first machine to your infrastructure. The wizard explains every option in plain language and doesn’t need a public IP for outbound-only nodes."
              action={
                <Button variant="primary" onClick={openWizard}>
                  <Plus className="size-4" aria-hidden="true" />
                  Add node
                </Button>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<SearchX />}
              title="No nodes match those filters"
              description="Try a different search term, or widen the status and location filters to see more of your infrastructure."
              action={
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <div className="stagger grid gap-4 lg:grid-cols-2">
              {filtered.map((node) => (
                <NodeCard key={node.id} node={node} onDelete={setDeleteTarget} />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div role="tabpanel" id="panel-locations" aria-labelledby="tab-locations">
          <LocationsPanel />
        </div>
      )}

      <AddNodeWizard open={wizardOpen} onClose={closeWizard} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title={deleteTarget ? `Delete node “${deleteTarget.name}”?` : 'Delete node'}
        description={
          deleteTarget
            ? deleteAttached.length > 0
              ? `This node still hosts ${deleteAttached.length} server${deleteAttached.length === 1 ? '' : 's'}. Deletion is blocked until every server has a new home.`
              : `This permanently removes the node from ${deleteLocation?.name ?? 'its location'} and releases its record.`
            : undefined
        }
        confirmLabel="Delete node"
        busyLabel="Deleting node…"
        confirmDisabled={deleteAttached.length > 0}
      >
        {deleteTarget ? (
          deleteAttached.length > 0 ? (
            <div className="space-y-2.5">
              <div className="rounded-[var(--radius-control)] border border-warning/30 bg-warning/8 px-3.5 py-3 text-xs leading-relaxed">
                <p className="font-medium text-foreground">Dependency: {deleteAttached.length} server{deleteAttached.length === 1 ? '' : 's'} on this node</p>
                <ul className="mt-2 space-y-1.5">
                  {deleteAttached.map((server) => (
                    <li key={server.id} className="flex items-center justify-between gap-3">
                      <Link
                        to={`/admin/servers/${server.id}`}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                        onClick={() => setDeleteTarget(null)}
                      >
                        {server.name}
                      </Link>
                      <span className="font-mono text-[10.5px] text-muted-foreground">{server.id}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                Move each server to another online node, or delete them, before removing{' '}
                {deleteTarget.name}. Nothing is deleted while dependencies remain.
              </p>
            </div>
          ) : (
            <div className="rounded-[var(--radius-control)] border border-border bg-secondary/35 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
              <p className="font-medium text-foreground">No servers depend on this node</p>
              <p className="mt-1">
                Removing it also discards its node record and telemetry history. Connected
                locations and other nodes are not affected.
              </p>
            </div>
          )
        ) : null}
      </ConfirmDialog>
    </div>
  )
}
