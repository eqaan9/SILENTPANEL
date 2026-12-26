import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  Check,
  Link2,
  Network,
  Pencil,
  Plus,
  SearchX,
  Trash2,
} from 'lucide-react'
import { api } from '@/lib/api'
import { Button, buttonClasses } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { EmptyState, SearchInput } from '@/components/ui/helpers'
import { Field, Input, Select } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import { StatusBadge } from '@/components/ui/badges'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { cn } from '@/lib/utils'
import { splitHostPort } from '@/lib/address'

interface AllocationRow {
  id: string
  nodeId: string
  ip: string
  port: number
  alias: string | null
  assigned: boolean
  serverId: string | null
  primary: boolean
  createdAt: string
}

interface AddFormState {
  ip: string
  mode: 'single' | 'range'
  port: string
  startPort: string
  endPort: string
  alias: string
}

  const emptyAddForm = (ip: string): AddFormState => ({
  ip,
  mode: 'single',
  port: '',
  startPort: '',
  endPort: '',
  alias: '',
})

// 0.0.0.0 is a wildcard bind address, not a public join address.
const ADDRESS_HINT = 'Enter a name, subdomain, IPv4 or host:port (for example 0.0.0.0:19100). Use 0.0.0.0 only for a wildcard bind; for a public join address use the public IP or hostname.'

function supportedAddresses(node: any): string[] {
  const out: string[] = []
  if (node?.hostname) out.push(node.hostname)
  if (node?.bindAddress) out.push(node.bindAddress)
  if (node?.publicAddress) out.push(node.publicAddress)
  if (node?.privateAddress) out.push(node.privateAddress)
  if (!out.includes('0.0.0.0')) out.push('0.0.0.0')
  if (!out.includes('127.0.0.1')) out.push('127.0.0.1')
  return Array.from(new Set(out.filter(Boolean)))
}

export function NodeAllocationsPanel({ nodeId, returnTo, onPickAllocation }: { nodeId: string; returnTo?: string; onPickAllocation?: (allocationId: string) => void }) {
  const { data, refresh } = useData()
  const toast = useToast()
  const navigate = useNavigate()
  const node = data.nodes.find((item) => item.id === nodeId)

  const [allocations, setAllocations] = useState<AllocationRow[]>([])
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'assigned'>('all')
  const [addOpen, setAddOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<AllocationRow | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<AllocationRow | null>(null)
  const [saving, setSaving] = useState(false)
  const [addForm, setAddForm] = useState<AddFormState>(emptyAddForm(''))
  const [assignTarget, setAssignTarget] = useState<AllocationRow | null>(null)
  const [assignServerId, setAssignServerId] = useState('')
  const [assignSaving, setAssignSaving] = useState(false)

  const addresses = useMemo(() => (node ? supportedAddresses(node) : ['0.0.0.0']), [node])

  const serversOnNode = useMemo(() => (data.servers ?? []).filter((s: any) => s.nodeId === nodeId), [data.servers, nodeId])

  const loadAllocations = async () => {
    if (!nodeId) return
    setLoading(true)
    try {
      const raw = await api<any[]>(`/nodes/${nodeId}/allocations`)
      setAllocations((raw ?? []) as AllocationRow[])
    } catch (cause) {
      toast.error('Could not load allocations', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadAllocations()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeId, data.version])

  useEffect(() => {
    if (!addOpen) return
    setAddForm(emptyAddForm(''))
  }, [addOpen])

  useEffect(() => {
    if (!assignTarget) return
    setAssignServerId(serversOnNode[0]?.id ?? '')
  }, [assignTarget, serversOnNode])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allocations.filter((row) => {
      if (statusFilter === 'available' && row.assigned) return false
      if (statusFilter === 'assigned' && !row.assigned) return false
      if (!q) return true
      const server = data.servers.find((s) => s.id === row.serverId)
      return (
        row.ip.toLowerCase().includes(q) ||
        String(row.port).includes(q) ||
        (row.alias ?? '').toLowerCase().includes(q) ||
        (server?.name ?? '').toLowerCase().includes(q)
      )
    })
  }, [allocations, search, statusFilter, data.servers])

  const serverName = (id: string | null) => data.servers.find((s) => s.id === id)?.name ?? id ?? '—'

  const handleAdd = async () => {
    if (!nodeId || saving) return
    const parsedAddress = splitHostPort(addForm.ip)
    if (!parsedAddress) {
      toast.error('Invalid address', 'Enter a name, subdomain, IPv4 address, or host:port such as 0.0.0.0:19100.')
      return
    }
    const ip = parsedAddress.host
    if (addForm.mode === 'single') {
      const port = Number(addForm.port) || parsedAddress.port || 0
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        toast.error('Invalid port', 'Enter a port between 1 and 65535.')
        return
      }
      const duplicate = allocations.some((a) => a.ip === ip && a.port === port)
      if (duplicate) {
        toast.error('Duplicate allocation', 'An allocation with this address and port already exists.')
        return
      }
      setSaving(true)
      try {
        const created = await api<any>('/allocations', { method: 'POST', body: { nodeId, ip, port, alias: addForm.alias.trim() || null } })
        setAllocations((prev) => [created as AllocationRow, ...prev])
        toast.success('Allocation added', `${ip}:${port} is now available.`)
        setAddOpen(false)
        await refresh()
      } catch (cause) {
        toast.error('Could not add allocation', cause instanceof Error ? cause.message : 'Please try again.')
      } finally {
        setSaving(false)
      }
      return
    }
    const startPort = Number(addForm.startPort)
    const endPort = Number(addForm.endPort)
    if (!Number.isInteger(startPort) || startPort < 1 || startPort > 65535 || !Number.isInteger(endPort) || endPort < 1 || endPort > 65535) {
      toast.error('Invalid port range', 'Enter ports between 1 and 65535.')
      return
    }
    if (endPort < startPort) {
      toast.error('Invalid range', 'The end port must be greater than or equal to the start port.')
      return
    }
    if (endPort - startPort > 1000) {
      toast.error('Range too large', 'A range can create at most 1001 allocations.')
      return
    }
    const ports: number[] = []
    for (let p = startPort; p <= endPort; p++) ports.push(p)
    const duplicates = ports.filter((p) => allocations.some((a) => a.ip === ip && a.port === p))
    if (duplicates.length > 0) {
      toast.error('Duplicate ports', `Port(s) ${duplicates.slice(0, 10).join(', ')}${duplicates.length > 10 ? '…' : ''} already exist.`)
      return
    }
    setSaving(true)
    try {
      const created = await api<any[]>('/allocations/range', { method: 'POST', body: { nodeId, ip, startPort, endPort, alias: addForm.alias.trim() || null } })
      setAllocations((prev) => [...(created as AllocationRow[]), ...prev])
      toast.success('Allocations added', `${created.length} allocation(s) created.`)
      setAddOpen(false)
      await refresh()
    } catch (cause) {
      toast.error('Could not add allocations', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const handleEdit = async () => {
    if (!editTarget || saving) return
    setSaving(true)
    try {
      const updated = await api<any>(`/allocations/${editTarget.id}`, {
        method: 'PATCH',
        body: { alias: editTarget.alias?.trim() ? editTarget.alias.trim() : null },
      })
      setAllocations((prev) => prev.map((a) => (a.id === editTarget.id ? (updated as AllocationRow) : a)))
      toast.success('Allocation updated', 'The alias was saved.')
      setEditTarget(null)
      await refresh()
    } catch (cause) {
      toast.error('Could not update allocation', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await api(`/allocations/${deleteTarget.id}`, { method: 'DELETE' })
      setAllocations((prev) => prev.filter((a) => a.id !== deleteTarget.id))
      toast.success('Allocation deleted', `${deleteTarget.ip}:${deleteTarget.port} was removed.`)
      setDeleteTarget(null)
      await refresh()
    } catch (cause) {
      toast.error('Could not delete allocation', cause instanceof Error ? cause.message : 'Please try again.')
    }
  }

  const handleAssign = async () => {
    if (!assignTarget || !assignServerId || assignSaving) return
    setAssignSaving(true)
    try {
      await api(`/allocations/${assignTarget.id}/assign`, { method: 'PATCH', body: { serverId: assignServerId } })
      const server = serversOnNode.find((s: any) => s.id === assignServerId)
      toast.success('Allocation assigned', `${assignTarget.ip}:${assignTarget.port} is now used by ${server?.name ?? 'the server'}.`)
      setAssignTarget(null)
      setAssignServerId('')
      await loadAllocations()
      await refresh()
    } catch (cause) {
      toast.error('Could not assign allocation', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setAssignSaving(false)
    }
  }

  if (!node) {
    return <EmptyState icon={<Network />} title="Node not found" description="The selected node could not be loaded." />
  }

  const rangeCount = (() => {
    const s = Number(addForm.startPort)
    const e = Number(addForm.endPort)
    if (!Number.isInteger(s) || !Number.isInteger(e) || e < s) return 0
    return e - s + 1
  })()

  return (
    <div className="space-y-5">
      {returnTo ? (
        <div className="flex justify-end">
          <button type="button" onClick={() => navigate(returnTo)} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            Back to server wizard
          </button>
        </div>
      ) : null}

      <section className="panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
              <Network className="size-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="section-title">Allocations on {node.name}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Network allocations reserved for Minecraft servers on this node. Only unused allocations can be edited or deleted.
              </p>
            </div>
          </div>
          <Button variant="primary" size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="size-3.5" aria-hidden="true" />
            Add allocation
          </Button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <SearchInput value={search} onChange={setSearch} placeholder="Search address, port, alias or server" className="max-w-xs" />
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)} className="w-40">
            <option value="all">All statuses</option>
            <option value="available">Available</option>
            <option value="assigned">Assigned</option>
          </Select>
          <Button variant="secondary" size="sm" onClick={() => void loadAllocations()} loading={loading}>
            Refresh
          </Button>
        </div>

        {loading && allocations.length === 0 ? (
          <p className="mt-6 text-center text-xs text-muted-foreground">Loading allocations…</p>
        ) : filtered.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              icon={<SearchX />}
              title={allocations.length === 0 ? 'No allocations yet' : 'No matching allocations'}
              description={
                allocations.length === 0
                  ? 'Add an allocation (or a range) so servers can be deployed on this node.'
                  : 'Adjust the search or status filter.'
              }
            />
          </div>
        ) : (
          <div className="mt-4 panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="table-shell min-w-[760px]">
                <thead>
                  <tr>
                    <th>Address</th>
                    <th>Port</th>
                    <th>Alias</th>
                    <th>Status</th>
                    <th>Assigned server</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => {
                    const assignedServer = row.serverId ? data.servers.find((s) => s.id === row.serverId) : null
                    return (
                      <tr key={row.id}>
                        <td className="font-mono text-[12px]">{row.ip}</td>
                        <td className="font-mono text-[12px]">{row.port}</td>
                        <td className="text-[12.5px]">{row.alias || '—'}</td>
                        <td>
                          <StatusBadge status={row.assigned ? 'starting' : 'running'} className="h-5 text-[9.5px]" />
                          <span className="ml-2 text-[11px] text-muted-foreground">{row.assigned ? 'Assigned' : 'Available'}</span>
                        </td>
                        <td>
                          {row.serverId ? (
                            <Link to={`/admin/servers/${row.serverId}`} className="text-[12.5px] font-medium text-primary hover:underline">
                              {assignedServer?.name ?? row.serverId}
                            </Link>
                          ) : (
                            <span className="text-[12.5px] text-muted-foreground">—</span>
                          )}
                        </td>
                        <td>
                          <div className="flex items-center justify-end gap-1.5">
                            {!row.assigned ? (
                              <>
                                {onPickAllocation ? (
                                  <button
                                    type="button"
                                    onClick={() => onPickAllocation(row.id)}
                                    className={buttonClasses({ variant: 'ghost', size: 'sm' })}
                                    aria-label={`Use ${row.ip}:${row.port} for this server`}
                                    title="Use for this server"
                                  >
                                    <Check className="size-3.5" aria-hidden="true" />
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() => setAssignTarget(row)}
                                  className={buttonClasses({ variant: 'ghost', size: 'sm' })}
                                  aria-label={`Assign ${row.ip}:${row.port}`}
                                  title="Assign to a server"
                                >
                                  <Link2 className="size-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditTarget({ ...row })}
                                  className={buttonClasses({ variant: 'ghost', size: 'sm' })}
                                  aria-label={`Edit ${row.ip}:${row.port}`}
                                >
                                  <Pencil className="size-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(row)}
                                  className={buttonClasses({ variant: 'ghost', size: 'sm' })}
                                  aria-label={`Delete ${row.ip}:${row.port}`}
                                >
                                  <Trash2 className="size-3.5" aria-hidden="true" />
                                </button>
                              </>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">In use</span>
                            )}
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
      </section>

      <Modal open={addOpen} onClose={() => (!saving ? setAddOpen(false) : undefined)} title="Add allocation" description="Create one allocation or a range of ports on this node." size="lg">
        <div className="space-y-4">
          <Field label="Node" hint="The node this allocation belongs to.">
            <Select value={nodeId} disabled>
              <option value={nodeId}>{node.name}</option>
            </Select>
          </Field>
          <Field label="Address" hint={ADDRESS_HINT}>
            <Input value={addForm.ip} onChange={(e) => setAddForm((f) => ({ ...f, ip: e.target.value }))} placeholder="203.0.113.10, play.example.com or 0.0.0.0:19100" spellCheck={false} autoCapitalize="none" />
          </Field>
          {addresses.length > 0 ? (
            <p className="text-[11px] text-muted-foreground">
              Suggested: {addresses.join(', ')}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button variant={addForm.mode === 'single' ? 'primary' : 'secondary'} size="sm" onClick={() => setAddForm((f) => ({ ...f, mode: 'single' }))}>
              Single port
            </Button>
            <Button variant={addForm.mode === 'range' ? 'primary' : 'secondary'} size="sm" onClick={() => setAddForm((f) => ({ ...f, mode: 'range' }))}>
              Port range
            </Button>
          </div>
          {addForm.mode === 'single' ? (
            <Field label="Port" hint="A single port between 1 and 65535.">
              <Input type="number" min={1} max={65535} value={addForm.port} onChange={(e) => setAddForm((f) => ({ ...f, port: e.target.value }))} />
            </Field>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Start port" hint="First port in the range.">
                <Input type="number" min={1} max={65535} value={addForm.startPort} onChange={(e) => setAddForm((f) => ({ ...f, startPort: e.target.value }))} />
              </Field>
              <Field label="End port" hint="Last port in the range.">
                <Input type="number" min={1} max={65535} value={addForm.endPort} onChange={(e) => setAddForm((f) => ({ ...f, endPort: e.target.value }))} />
              </Field>
            </div>
          )}
          {addForm.mode === 'range' && rangeCount > 0 ? (
            <p className="text-xs text-muted-foreground">
              This will create <span className="font-medium text-foreground">{rangeCount}</span> allocation(s) from {addForm.startPort} to {addForm.endPort}.
            </p>
          ) : null}
          <Field label="Display alias (optional)" hint="A friendly name shown instead of the address.">
            <Input value={addForm.alias} onChange={(e) => setAddForm((f) => ({ ...f, alias: e.target.value }))} placeholder="mc-edge-1" />
          </Field>
          {addForm.mode === 'range' ? (
            <p className="text-[11px] text-muted-foreground">
              Duplicate ports are rejected and no conflicting records are created.
            </p>
          ) : null}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setAddOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" loading={saving} onClick={() => void handleAdd()}>
            {saving ? 'Saving…' : addForm.mode === 'range' ? `Create ${rangeCount || ''} allocation(s)` : 'Create allocation'}
          </Button>
        </div>
      </Modal>

      <Modal open={Boolean(editTarget)} onClose={() => (!saving ? setEditTarget(null) : undefined)} title="Edit allocation" description="Update the display alias for this unused allocation." size="md">
        {editTarget ? (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              {editTarget.ip}:{editTarget.port}
            </p>
            <Field label="Display alias" hint="Leave empty to clear the alias.">
              <Input
                value={editTarget.alias ?? ''}
                onChange={(e) => setEditTarget((t) => (t ? { ...t, alias: e.target.value } : t))}
              />
            </Field>
          </div>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setEditTarget(null)} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" loading={saving} onClick={() => void handleEdit()}>
            Save
          </Button>
        </div>
      </Modal>

      <Modal open={Boolean(assignTarget)} onClose={() => (!assignSaving ? setAssignTarget(null) : undefined)} title="Assign allocation" description="Assign this unused allocation to a server on the same node." size="md">
        {assignTarget ? (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              {assignTarget.ip}:{assignTarget.port}
            </p>
            <Field label="Server" hint="Only servers on this node can use this allocation.">
              <Select
                value={assignServerId}
                onChange={(e) => setAssignServerId(e.target.value)}
                disabled={assignSaving || serversOnNode.length === 0}
              >
                {serversOnNode.length === 0 ? (
                  <option value="">No servers on this node</option>
                ) : (
                  serversOnNode.map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))
                )}
              </Select>
            </Field>
            {serversOnNode.length === 0 ? (
              <p className="text-[11.5px] text-muted-foreground">
                Create a server on this node first, then assign the allocation to it.
              </p>
            ) : null}
          </div>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setAssignTarget(null)} disabled={assignSaving}>
            Cancel
          </Button>
          <Button variant="primary" loading={assignSaving} onClick={() => void handleAssign()} disabled={assignSaving || !assignServerId || serversOnNode.length === 0}>
            Assign
          </Button>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => handleDelete()}
        title="Delete allocation?"
        description={
          deleteTarget ? (
            <>
              Remove <span className="font-medium text-foreground">{deleteTarget.ip}:{deleteTarget.port}</span>? This cannot be undone.
            </>
          ) : null
        }
        confirmLabel="Delete"
        tone="danger"
      />

      {allocations.length > 0 && filtered.length === 0 && search ? <AlertCircle className="hidden" /> : null}
    </div>
  )
}
