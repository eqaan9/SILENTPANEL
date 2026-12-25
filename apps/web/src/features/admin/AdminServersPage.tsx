import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Archive,
  Pencil,
  Plus,
  SearchX,
  Server as ServerIcon,
  Trash2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { EmptyState, SearchInput } from '@/components/ui/helpers'
import { Select } from '@/components/ui/input'
import { StatusBadge } from '@/components/ui/badges'
import { Avatar } from '@/components/ui/helpers'
import { ServerPowerControls } from '@/features/servers/PowerControls'
import { ServerWizard } from '@/features/admin/ServerWizard'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { cn, formatMemory, timeAgo } from '@/lib/utils'
import type { Server, ServerStatus } from '@/types'

type StatusFilter = 'all' | ServerStatus
type MemoryFilter = 'all' | '4096' | '8192' | '12288'

const ROW_COLUMNS = 8

export function AdminServersPage() {
  const { data, api } = useData()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const [wizardOpen, setWizardOpen] = useState(searchParams.get('new') === '1')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [nodeFilter, setNodeFilter] = useState('all')
  const [ownerFilter, setOwnerFilter] = useState('all')
  const [memoryFilter, setMemoryFilter] = useState<MemoryFilter>('all')
  const [deleteTarget, setDeleteTarget] = useState<Server | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const timer = window.setTimeout(() => setLoading(false), 480)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (searchParams.get('new') === '1') setWizardOpen(true)
  }, [searchParams])

  const closeWizard = () => {
    setWizardOpen(false)
    if (searchParams.has('new')) {
      const params = new URLSearchParams(searchParams)
      params.delete('new')
      setSearchParams(params, { replace: true })
    }
  }

  const openWizard = () => {
    setWizardOpen(true)
  }

  const ownerName = (ownerId: string) => data.users.find((user) => user.id === ownerId)?.username ?? 'Unknown'
  const node = (nodeId: string) => data.nodes.find((item) => item.id === nodeId)

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    return data.servers
      .filter((server) => {
        if (statusFilter !== 'all' && server.status !== statusFilter) return false
        if (nodeFilter !== 'all' && server.nodeId !== nodeFilter) return false
        if (ownerFilter !== 'all' && server.ownerId !== ownerFilter) return false
        if (memoryFilter !== 'all' && server.memoryMb < Number(memoryFilter)) return false
        if (!normalized) return true
        const haystack = [
          server.name,
          server.joinAddress,
          server.software,
          server.version,
          ownerName(server.ownerId),
          node(server.nodeId)?.name ?? '',
        ]
          .join(' ')
          .toLowerCase()
        return haystack.includes(normalized)
      })
      .sort((a, b) => b.createdAt - a.createdAt)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.servers, data.users, data.nodes, query, statusFilter, nodeFilter, ownerFilter, memoryFilter])

  const filtersActive =
    query.trim().length > 0 ||
    statusFilter !== 'all' ||
    nodeFilter !== 'all' ||
    ownerFilter !== 'all' ||
    memoryFilter !== 'all'

  const clearFilters = () => {
    setQuery('')
    setStatusFilter('all')
    setNodeFilter('all')
    setOwnerFilter('all')
    setMemoryFilter('all')
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    await api.deleteServer(target.id)
    toast.success('Server deleted', `${target.name} was removed and its allocation was released.`)
    setDeleteTarget(null)
  }

  const deleteNode = deleteTarget ? node(deleteTarget.nodeId) : undefined
  const deleteOwner = deleteTarget ? data.users.find((user) => user.id === deleteTarget.ownerId) : undefined

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow text-warning">Server management</p>
          <h1 className="mt-2 text-[1.65rem] font-semibold leading-tight tracking-[-0.035em] text-foreground sm:text-[2rem]">
            Servers
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Every server across the fleet. Search, filter by owner, node or resources, and control
            power or lifecycle without leaving this table.
          </p>
        </div>
        <Button variant="primary" onClick={openWizard}>
          <Plus className="size-4" aria-hidden="true" />
          Create server
        </Button>
      </div>

      <div className="panel flex flex-col gap-3 p-3.5 sm:p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div className="min-w-0 flex-1">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Search by server, owner, node, software or address…"
              ariaLabel="Search all servers"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:flex xl:flex-wrap">
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
              className="min-w-[136px]"
            >
              <option value="all">All statuses</option>
              <option value="running">Running</option>
              <option value="starting">Starting</option>
              <option value="stopped">Stopped</option>
              <option value="offline">Offline</option>
            </Select>
            <Select
              aria-label="Filter by node"
              value={nodeFilter}
              onChange={(event) => setNodeFilter(event.target.value)}
              className="min-w-[150px]"
            >
              <option value="all">All nodes</option>
              {data.nodes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by owner"
              value={ownerFilter}
              onChange={(event) => setOwnerFilter(event.target.value)}
              className="min-w-[140px]"
            >
              <option value="all">All owners</option>
              {data.users.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.username}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by memory allocation"
              value={memoryFilter}
              onChange={(event) => setMemoryFilter(event.target.value as MemoryFilter)}
              className="min-w-[150px]"
            >
              <option value="all">Any resources</option>
              <option value="4096">≥ 4 GB RAM</option>
              <option value="8192">≥ 8 GB RAM</option>
              <option value="12288">≥ 12 GB RAM</option>
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <p aria-live="polite">
            {loading
              ? 'Loading servers…'
              : `Showing ${filtered.length} of ${data.servers.length} server${data.servers.length === 1 ? '' : 's'}`}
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
      </div>

      <div className="panel overflow-hidden">
        {loading ? (
          <div role="status" aria-label="Loading servers" className="divide-y divide-border">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="flex items-center gap-4 px-4 py-4">
                <div className="skeleton h-10 w-14" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-3.5 w-40" />
                  <div className="skeleton h-2.5 w-28" />
                </div>
                <div className="skeleton h-5 w-20" />
                <div className="skeleton h-5 w-24" />
                <div className="skeleton h-5 w-28" />
                <div className="skeleton h-7 w-24" />
              </div>
            ))}
            <span className="sr-only">Loading all servers…</span>
          </div>
        ) : data.servers.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<ServerIcon />}
              title="No servers in the fleet yet"
              description="Provision the first server with the guided wizard. You can pick an owner, node, software and resource allocation in a few steps."
              action={
                <Button variant="primary" onClick={openWizard}>
                  <Plus className="size-4" aria-hidden="true" />
                  Create server
                </Button>
              }
              className="border-0 bg-transparent py-8"
            />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<SearchX />}
              title="No servers match these filters"
              description="Try a broader search or reset one of the status, node, owner or resource filters."
              action={
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
              className="border-0 bg-transparent py-8"
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-shell min-w-[1000px]">
              <thead>
                <tr>
                  <th>Server</th>
                  <th>Status</th>
                  <th>Node</th>
                  <th>Owner</th>
                  <th>Resources</th>
                  <th>Players</th>
                  <th>Created</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((server) => {
                  const serverNode = node(server.nodeId)
                  const serverLocation = serverNode ? data.locations.find((item) => item.id === serverNode.locationId) : undefined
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
                              className="block max-w-[220px] truncate text-[13px] font-medium text-foreground transition-colors hover:text-primary"
                            >
                              {server.name}
                            </Link>
                            <p className="mt-0.5 max-w-[220px] truncate font-mono text-[10px] text-muted-foreground">
                              {server.joinAddress}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={server.status} className="h-5 text-[9.5px]" />
                      </td>
                      <td>
                        <p className="text-[12.5px] text-foreground">{serverNode?.name ?? '—'}</p>
                        <p className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted-foreground">
                          {serverLocation?.code ?? 'unknown'}
                        </p>
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          {owner ? (
                            <Avatar
                              name={owner.username}
                              tone={owner.role === 'admin' ? 'warning' : 'primary'}
                              className="size-6 rounded-md text-[9px]"
                            />
                          ) : null}
                          <span className="text-[12.5px] text-foreground">{owner?.username ?? 'Unknown'}</span>
                        </div>
                      </td>
                      <td>
                        <p className="font-mono text-[11px] text-foreground">
                          {formatMemory(server.memoryMb)} · {server.cpuCores} vCPU
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">{server.diskGb} GB disk</p>
                      </td>
                      <td>
                        <p className="font-mono text-[11.5px] text-foreground">
                          {server.status === 'running' ? `${server.players.online}/${server.players.max}` : `—/${server.players.max}`}
                        </p>
                      </td>
                      <td>
                        <span className="text-[11.5px] text-muted-foreground">{timeAgo(server.createdAt)}</span>
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            to={`/admin/servers/${server.id}`}
                            className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                            aria-label={`View and edit ${server.name}`}
                            title="View & edit"
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                          </Link>
                          <ServerPowerControls server={server} size="sm" showLabels={false} />
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(server)}
                            className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-danger/10 hover:text-danger"
                            aria-label={`Delete ${server.name}`}
                            title="Delete server"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ServerWizard open={wizardOpen} onClose={closeWizard} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title={deleteTarget ? `Delete “${deleteTarget.name}”?` : 'Delete server'}
        description={
          deleteTarget
            ? `This permanently removes the server from ${deleteNode?.name ?? 'its node'} and revokes access for its owner${
                deleteOwner ? ` (${deleteOwner.username})` : ''
              }.`
            : undefined
        }
        confirmLabel="Delete server"
        busyLabel="Deleting server…"
      >
        {deleteTarget ? (
          <div className="space-y-2.5">
            {deleteTarget.status === 'running' || deleteTarget.status === 'starting' ? (
              <p className="rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs leading-relaxed text-danger">
                <span className="font-semibold">This server is {deleteTarget.status}.</span> Connected
                players would be disconnected immediately.
              </p>
            ) : null}
            <div className="rounded-[var(--radius-control)] border border-border bg-secondary/35 px-3.5 py-3 text-xs">
              <p className="font-medium text-foreground">What will be removed</p>
              <ul className="mt-1.5 space-y-1 text-muted-foreground">
                <li className="flex items-center gap-2">
                  <ServerIcon className="size-3.5 shrink-0" aria-hidden="true" />
                  Server files, world data and configuration
                </li>
                <li className="flex items-center gap-2">
                  <Archive className="size-3.5 shrink-0" aria-hidden="true" />
                  {deleteTarget.backups.length} backup{deleteTarget.backups.length === 1 ? '' : 's'} and{' '}
                  {deleteTarget.subusers.length} subuser record{deleteTarget.subusers.length === 1 ? '' : 's'}
                </li>
                <li className="flex items-center gap-2">
                  <ServerIcon className="size-3.5 shrink-0" aria-hidden="true" />
                  {formatMemory(deleteTarget.memoryMb)} RAM, {deleteTarget.cpuCores} vCPU and {deleteTarget.diskGb} GB disk
                  freed on {deleteNode?.name ?? 'the node'}
                </li>
              </ul>
            </div>
            <p className="text-[11.5px] leading-relaxed text-muted-foreground">
              The owner’s account is not deleted. Deleting the server removes its record, files and container. This cannot be undone.
            </p>
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  )
}
