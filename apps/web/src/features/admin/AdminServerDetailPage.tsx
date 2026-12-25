import { useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  CalendarDays,
  Cpu,
  ExternalLink,
  FolderOpen,
  Globe,
  HardDrive,
  MapPin,
  MemoryStick,
  Network,
  RotateCcw,
  Save,
  Server as ServerIcon,
  Trash2,
  Users,
} from 'lucide-react'
import { Button, buttonClasses } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Field, Input, Select } from '@/components/ui/input'
import { StatusBadge } from '@/components/ui/badges'
import { Avatar, CopyButton, EmptyState } from '@/components/ui/helpers'
import { Progress, usageTone } from '@/components/ui/progress'
import { ServerPowerControls } from '@/features/servers/PowerControls'
import { nodeAllocations } from '@/features/servers/server-utils'
import { useData } from '@/store/DataProvider'
import { useMinecraftVersions } from '@/hooks/useMinecraftVersions'
import { useToast } from '@/store/ToastProvider'
import {
  cn,
  formatDate,
  formatMemory,
  formatStorage,
  formatUptime,
  round,
  timeAgo,
} from '@/lib/utils'
import {
  CPU_OPTIONS,
  DISK_OPTIONS_GB,
  MEMORY_OPTIONS_MB,
  SOFTWARE_LIST,
  type Server,
  type ServerSoftware,
} from '@/types'

interface AdminServerForm {
  name: string
  joinAddress: string
  ownerId: string
  nodeId: string
  software: ServerSoftware
  version: string
  memoryMb: number
  cpuCores: number
  diskGb: number
}

function formFromServer(server: Server): AdminServerForm {
  return {
    name: server.name,
    joinAddress: server.joinAddress,
    ownerId: server.ownerId,
    nodeId: server.nodeId,
    software: server.software,
    version: server.version,
    memoryMb: server.memoryMb,
    cpuCores: server.cpuCores,
    diskGb: server.diskGb,
  }
}

export function AdminServerDetailPage() {
  const { serverId } = useParams<{ serverId: string }>()
  const { data, api } = useData()
  const toast = useToast()
  const navigate = useNavigate()

  const nameId = useId()
  const addressId = useId()
  const ownerId = useId()
  const nodeId = useId()
  const softwareId = useId()
  const versionId = useId()
  const memoryId = useId()
  const cpuId = useId()
  const diskId = useId()

  const server = data.servers.find((item) => item.id === serverId)

  const [form, setForm] = useState<AdminServerForm>(() => (server ? formFromServer(server) : ({} as AdminServerForm)))
  const [errors, setErrors] = useState<Partial<Record<keyof AdminServerForm, string>> & { form?: string }>({})
  const [saving, setSaving] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [softwareForVersions, setSoftwareForVersions] = useState<ServerSoftware>(server?.software ?? 'Paper')
  const { versions, loading: versionsLoading, error: versionsError, refresh: refreshVersions } = useMinecraftVersions(softwareForVersions, true)

  useEffect(() => {
    if (server) {
      setForm(formFromServer(server))
      setErrors({})
    }
    // Only reset when switching to another server record.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverId])

  if (!server) {
    return (
      <div className="panel p-6 sm:p-10">
        <EmptyState
          icon={<ServerIcon />}
          title="Server not found"
          description="This server may have been deleted. Return to the server list to pick another one."
          action={
            <Link to="/admin/servers" className={buttonClasses({ variant: 'primary' })}>
              Back to servers
            </Link>
          }
          className="border-0 bg-transparent py-6"
        />
      </div>
    )
  }

  const baseline = formFromServer(server)
  const dirty = JSON.stringify(form) !== JSON.stringify(baseline)

  const selectedNode = data.nodes.find((item) => item.id === form.nodeId)
  const selectedLocation = selectedNode
    ? data.locations.find((item) => item.id === selectedNode.locationId)
    : undefined
  const allocation = selectedNode ? nodeAllocations(selectedNode, data.servers, server.id) : null

  const validMemory = allocation ? MEMORY_OPTIONS_MB.filter((option) => option <= allocation.memoryFreeMb) : MEMORY_OPTIONS_MB
  const validCpu = allocation ? CPU_OPTIONS.filter((option) => option <= allocation.cpuFree) : CPU_OPTIONS
  const validDisk = allocation ? DISK_OPTIONS_GB.filter((option) => option <= allocation.diskFreeGb) : DISK_OPTIONS_GB

  const owner = data.users.find((item) => item.id === server.ownerId)
  const currentOwner = data.users.find((item) => item.id === form.ownerId)
  const currentLocation = data.nodes.find((item) => item.id === server.nodeId)
    ? data.locations.find(
        (item) => item.id === data.nodes.find((node) => node.id === server.nodeId)?.locationId,
      )
    : undefined
  const nodeChanged = form.nodeId !== server.nodeId

  const update = <K extends keyof AdminServerForm>(key: K, value: AdminServerForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined, form: undefined }))
  }

  useEffect(() => {
    if (versions.length > 0 && !versions.includes(form.version)) {
      setForm((current) => ({ ...current, version: versions[0] }))
    }
  }, [versions, form.version])

  useEffect(() => {
    setSoftwareForVersions(form.software)
  }, [form.software])

  const handleNodeChange = (nextNodeId: string) => {
    const nextNode = data.nodes.find((item) => item.id === nextNodeId)
    if (!nextNode) return
    const alloc = nodeAllocations(nextNode, data.servers, server.id)
    setForm((current) => {
      const nextMemoryOptions = MEMORY_OPTIONS_MB.filter((option) => option <= alloc.memoryFreeMb)
      const nextCpuOptions = CPU_OPTIONS.filter((option) => option <= alloc.cpuFree)
      const nextDiskOptions = DISK_OPTIONS_GB.filter((option) => option <= alloc.diskFreeGb)
      return {
        ...current,
        nodeId: nextNodeId,
        memoryMb: nextMemoryOptions.includes(current.memoryMb)
          ? current.memoryMb
          : (nextMemoryOptions[nextMemoryOptions.length - 1] ?? current.memoryMb),
        cpuCores: nextCpuOptions.includes(current.cpuCores)
          ? current.cpuCores
          : (nextCpuOptions[nextCpuOptions.length - 1] ?? current.cpuCores),
        diskGb: nextDiskOptions.includes(current.diskGb)
          ? current.diskGb
          : (nextDiskOptions[nextDiskOptions.length - 1] ?? current.diskGb),
      }
    })
    setErrors((current) => ({ ...current, nodeId: undefined, form: undefined }))
  }

  const handleSoftware = (next: ServerSoftware) => {
    setSoftwareForVersions(next)
    setForm((current) => ({ ...current, software: next, version: '' }))
    setErrors((current) => ({ ...current, software: undefined, version: undefined }))
  }

  const validate = () => {
    const next: Partial<Record<keyof AdminServerForm, string>> = {}
    const name = form.name.trim()
    if (name.length < 3 || name.length > 32) next.name = 'Server name must be 3–32 characters.'
    const address = form.joinAddress.trim().toLowerCase()
    if (!address) next.joinAddress = 'Enter a join address.'
    else if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(address)) {
      next.joinAddress = 'Use a valid address, for example yourserver.silentpanel.gg.'
    } else if (data.servers.some((item) => item.id !== server.id && item.joinAddress.toLowerCase() === address)) {
      next.joinAddress = 'That join address is already used by another server.'
    }
    if (!data.users.some((item) => item.id === form.ownerId)) next.ownerId = 'Choose a valid owner.'
    if (!selectedNode) next.nodeId = 'Choose a node.'
    else if (nodeChanged && selectedNode.status !== 'online') {
      next.nodeId = 'Servers can only be moved to an online node.'
    }
    if (!form.version || (versions.length > 0 && !versions.includes(form.version))) next.version = versionsError || 'Choose a supported version.'
    if (allocation) {
      if (form.memoryMb > allocation.memoryFreeMb) next.memoryMb = 'Not enough free memory on this node.'
      if (form.cpuCores > allocation.cpuFree) next.cpuCores = 'Not enough free CPU on this node.'
      if (form.diskGb > allocation.diskFreeGb) next.diskGb = 'Not enough free disk on this node.'
    }
    return next
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    const nextErrors = validate()
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    setSaving(true)
    try {
      const updated = await api.updateServer(server.id, {
        name: form.name.trim(),
        joinAddress: form.joinAddress.trim().toLowerCase(),
        ownerId: form.ownerId,
        nodeId: form.nodeId,
        software: form.software,
        version: form.version,
        memoryMb: form.memoryMb,
        cpuCores: form.cpuCores,
        diskGb: form.diskGb,
      })
      setForm(formFromServer(updated))
      setErrors({})
      toast.success('Server updated', `${updated.name} was saved.`)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The server could not be updated.'
      setErrors({ form: message })
      toast.error('Could not update server', message)
    } finally {
      setSaving(false)
    }
  }

  const handleCancel = () => {
    setForm(baseline)
    setErrors({})
    if (dirty) toast.info('Changes discarded', 'The form was reset to the saved server values.')
  }

  const handleDelete = async () => {
    await api.deleteServer(server.id)
    toast.success('Server deleted', `${server.name} was removed and its allocation released.`)
    setDeleteOpen(false)
    navigate('/admin/servers', { replace: true })
  }

  const filteredNodeOptions = data.nodes
  const fileCount = server.files.length

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4">
        <Link
          to="/admin/servers"
          className="inline-flex w-fit items-center gap-1.5 rounded-md text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          All servers
        </Link>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="truncate text-[1.65rem] font-semibold leading-tight tracking-[-0.035em] text-foreground sm:text-[2rem]">
                {server.name}
              </h1>
              <StatusBadge status={server.status} />
            </div>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <span>{server.software} {server.version}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-xs">{server.joinAddress}</span>
              <span aria-hidden="true">·</span>
              <span>Owned by {owner?.username ?? 'Unknown'}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/servers/${server.id}`}
              className={buttonClasses({ variant: 'secondary', size: 'md' })}
            >
              <ExternalLink className="size-4" aria-hidden="true" />
              Open console
            </Link>
            <ServerPowerControls server={server} size="md" showLabels />
            <Button variant="danger-ghost" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="size-4" aria-hidden="true" />
              Delete
            </Button>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]"
      >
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

          <section className="panel p-5 sm:p-6" aria-labelledby="identity-admin-heading">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
                <ServerIcon className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h2 id="identity-admin-heading" className="section-title">
                  Identity &amp; ownership
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  Rename the server, change its join address or transfer it to another user.
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Server name" htmlFor={nameId} error={errors.name} required>
                <Input
                  id={nameId}
                  value={form.name}
                  onChange={(event) => update('name', event.target.value)}
                  maxLength={32}
                  invalid={Boolean(errors.name)}
                  disabled={saving}
                />
              </Field>
              <Field label="Join address" htmlFor={addressId} error={errors.joinAddress} required>
                <Input
                  id={addressId}
                  value={form.joinAddress}
                  onChange={(event) => update('joinAddress', event.target.value)}
                  invalid={Boolean(errors.joinAddress)}
                  disabled={saving}
                  spellCheck={false}
                  autoCapitalize="none"
                  leadingIcon={<Globe />}
                />
              </Field>
              <Field
                label="Owner"
                htmlFor={ownerId}
                error={errors.ownerId}
                hint="Changing the owner moves this server to their dashboard."
                required
              >
                <Select
                  id={ownerId}
                  value={form.ownerId}
                  onChange={(event) => update('ownerId', event.target.value)}
                  invalid={Boolean(errors.ownerId)}
                  disabled={saving}
                >
                  {data.users.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.username} — {item.email} · {item.role === 'admin' ? 'Administrator' : 'Member'}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="flex flex-col justify-end">
                {currentOwner ? (
                  <div className="flex items-center gap-3 rounded-[var(--radius-control)] border border-border bg-secondary/30 px-3.5 py-2.5">
                    <Avatar
                      name={currentOwner.username}
                      tone={currentOwner.role === 'admin' ? 'warning' : 'primary'}
                      className="size-8 rounded-lg text-[11px]"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-foreground">{currentOwner.username}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {currentOwner.role === 'admin' ? 'Administrator' : 'Member'} · joined {formatDate(currentOwner.createdAt)}
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </section>

          <section className="panel p-5 sm:p-6" aria-labelledby="placement-admin-heading">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
                <Network className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h2 id="placement-admin-heading" className="section-title">
                  Node &amp; resources
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  Move the server between nodes and adjust its reserved memory, CPU and disk.
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field
                label="Hosting node"
                htmlFor={nodeId}
                error={errors.nodeId}
                hint={
                  selectedNode && selectedLocation
                    ? `${formatMemory(allocation?.memoryFreeMb ?? 0)} RAM free · ${allocation?.cpuFree ?? 0} vCPU free · ${formatStorage(allocation?.diskFreeGb ?? 0)} disk free after this server`
                    : undefined
                }
              >
                <Select
                  id={nodeId}
                  value={form.nodeId}
                  onChange={(event) => handleNodeChange(event.target.value)}
                  invalid={Boolean(errors.nodeId)}
                  disabled={saving}
                >
                  {filteredNodeOptions.map((item) => {
                    const loc = data.locations.find((location) => location.id === item.locationId)
                    const isCurrent = item.id === server.nodeId
                    return (
                      <option key={item.id} value={item.id} disabled={!isCurrent && item.status !== 'online'}>
                        {item.name} — {loc?.name ?? 'Unknown'}
                        {item.status !== 'online' ? ` (${item.status}${isCurrent ? ', current' : ''})` : ''}
                      </option>
                    )
                  })}
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Software" htmlFor={softwareId} error={errors.software}>
                  <Select
                    id={softwareId}
                    value={form.software}
                    onChange={(event) => handleSoftware(event.target.value as ServerSoftware)}
                    disabled={saving}
                  >
                    {SOFTWARE_LIST.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Version" htmlFor={versionId} error={errors.version} hint={versionsError ?? `${versions.length || '…'} versions from provider`}>
                  <div className="flex gap-1.5">
                    <Select
                      id={versionId}
                      value={form.version}
                      onChange={(event) => update('version', event.target.value)}
                      invalid={Boolean(errors.version)}
                      disabled={saving || versionsLoading || versions.length === 0}
                    >
                      {versionsLoading ? <option value="">Loading versions…</option> : null}
                      {!versionsLoading && versions.length === 0 ? <option value="">No versions available</option> : null}
                      {versions.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </Select>
                    <Button type="button" variant="secondary" size="sm" onClick={() => void refreshVersions()} loading={versionsLoading} aria-label="Refresh versions">Refresh</Button>
                  </div>
                </Field>
              </div>
            </div>

            {nodeChanged && selectedNode ? (
              <div className="mt-4 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-info/25 bg-info/8 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
                <span>
                  Moving this server from <span className="font-medium text-foreground">{currentLocation?.name ?? 'its current node'}</span> to{' '}
                  <span className="font-medium text-foreground">{selectedNode.name}</span>. Its allocation is
                  released on the old node and reserved on the new one when you save.
                </span>
              </div>
            ) : null}

            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <Field label="Memory" htmlFor={memoryId} error={errors.memoryMb}>
                <Select
                  id={memoryId}
                  value={String(form.memoryMb)}
                  onChange={(event) => update('memoryMb', Number(event.target.value))}
                  invalid={Boolean(errors.memoryMb)}
                  disabled={saving}
                >
                  {MEMORY_OPTIONS_MB.map((option) => (
                    <option key={option} value={option} disabled={!validMemory.includes(option)}>
                      {formatMemory(option)}{!validMemory.includes(option) ? ' — over capacity' : ''}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="CPU cores" htmlFor={cpuId} error={errors.cpuCores}>
                <Select
                  id={cpuId}
                  value={String(form.cpuCores)}
                  onChange={(event) => update('cpuCores', Number(event.target.value))}
                  invalid={Boolean(errors.cpuCores)}
                  disabled={saving}
                >
                  {CPU_OPTIONS.map((option) => (
                    <option key={option} value={option} disabled={!validCpu.includes(option)}>
                      {option} vCPU{!validCpu.includes(option) ? ' — over capacity' : ''}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Disk allocation" htmlFor={diskId} error={errors.diskGb}>
                <Select
                  id={diskId}
                  value={String(form.diskGb)}
                  onChange={(event) => update('diskGb', Number(event.target.value))}
                  invalid={Boolean(errors.diskGb)}
                  disabled={saving}
                >
                  {DISK_OPTIONS_GB.map((option) => (
                    <option key={option} value={option} disabled={!validDisk.includes(option)}>
                      {option} GB{!validDisk.includes(option) ? ' — over capacity' : ''}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            {selectedNode && allocation ? (
              <div className="mt-5 grid gap-3 border-t border-border pt-4 sm:grid-cols-3">
                {[
                  { label: 'Memory reserved', value: `${round(allocation.memoryPercent, 0)}%`, percent: allocation.memoryPercent, detail: `${formatMemory(allocation.memoryUsedMb)} of ${selectedNode.memoryGb} GB` },
                  { label: 'CPU reserved', value: `${round(allocation.cpuPercent, 0)}%`, percent: allocation.cpuPercent, detail: `${allocation.cpuUsed} of ${selectedNode.cpuCores} vCPU` },
                  { label: 'Disk reserved', value: `${round(allocation.diskPercent, 0)}%`, percent: allocation.diskPercent, detail: `${formatStorage(allocation.diskUsedGb)} of ${formatStorage(selectedNode.diskGb)}` },
                ].map((item) => (
                  <div key={item.label}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">{item.label}</p>
                      <p className="font-mono text-[11px] font-medium text-foreground">{item.value}</p>
                    </div>
                    <Progress value={item.percent} tone={usageTone(item.percent)} className="mt-1.5 h-1" label={item.label} />
                    <p className="mt-1.5 text-[11px] text-muted-foreground">{item.detail}</p>
                  </div>
                ))}
              </div>
            ) : null}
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
          <section className="panel overflow-hidden" aria-labelledby="server-summary-heading">
            <div className="relative h-32 overflow-hidden">
              {server.cover ? (
                <img src={server.cover} alt="" className="size-full object-cover" />
              ) : (
                <div className="flex size-full items-center justify-center bg-gradient-to-br from-primary/20 to-secondary text-primary">
                  <ServerIcon className="size-10" aria-hidden="true" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-card via-card/20 to-transparent" aria-hidden="true" />
            </div>
            <div className="p-5 pt-2">
              <h2 id="server-summary-heading" className="mono-label text-[10px]">
                At a glance
              </h2>
              <div className="mt-3 flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/35 py-1.5 pl-2.5 pr-1.5">
                <span className="min-w-0 truncate font-mono text-[11px] text-foreground/90">{server.joinAddress}</span>
                <CopyButton value={server.joinAddress} label="Copy join address" className="size-7 !h-7 !w-7" />
              </div>
              <dl className="mt-4 space-y-3">
                {[
                  { icon: <Network />, label: 'Node', value: selectedNode?.name ?? 'Unknown' },
                  { icon: <MapPin />, label: 'Location', value: selectedLocation ? `${selectedLocation.name}, ${selectedLocation.country}` : 'Unknown' },
                  { icon: <Users />, label: 'Players', value: server.status === 'running' ? `${server.players.online} / ${server.players.max}` : `0 / ${server.players.max}` },
                  { icon: <CalendarDays />, label: 'Created', value: `${formatDate(server.createdAt)} · ${timeAgo(server.createdAt)}` },
                  { icon: <MemoryStick />, label: 'Uptime', value: server.status === 'running' ? formatUptime(server.startedAt) : server.status === 'starting' ? 'Booting' : '—' },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-3 text-sm">
                    <dt className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="[&_svg]:size-3.5">{row.icon}</span>
                      {row.label}
                    </dt>
                    <dd className="min-w-0 truncate text-right text-[12.5px] font-medium text-foreground">{row.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          <section className="panel p-5" aria-labelledby="server-contents-heading">
            <h2 id="server-contents-heading" className="mono-label text-[10px]">
              Stored data
            </h2>
            <div className="mt-3 space-y-2">
              {[
                { icon: <Archive />, label: 'Backups', value: `${server.backups.length} snapshot${server.backups.length === 1 ? '' : 's'}` },
                { icon: <Users />, label: 'Subusers', value: `${server.subusers.length} with access` },
                { icon: <FolderOpen />, label: 'Root files', value: `${fileCount} item${fileCount === 1 ? '' : 's'}` },
                { icon: <HardDrive />, label: 'Disk allocation', value: `${server.diskGb} GB` },
                { icon: <Cpu />, label: 'Server ID', value: server.id },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/25 px-3 py-2 text-xs">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <span className="[&_svg]:size-3.5">{row.icon}</span>
                    {row.label}
                  </span>
                  <span className={cn('truncate font-mono text-[11px] text-foreground', row.label === 'Server ID' && 'max-w-[120px]')}>{row.value}</span>
                </div>
              ))}
            </div>
            <Link
              to={`/servers/${server.id}`}
              className={buttonClasses({ variant: 'outline', size: 'sm', className: 'mt-4 w-full' })}
            >
              <ExternalLink className="size-3.5" aria-hidden="true" />
              Open user console
            </Link>
            <p className="mt-2 text-center text-[10.5px] leading-relaxed text-muted-foreground">
              Admins can open any server’s console, files and backups.
            </p>
          </section>
        </aside>
      </form>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title={`Delete “${server.name}”?`}
        description={`This permanently removes the server from ${selectedNode?.name ?? 'its node'} and revokes access for its owner${owner ? ` (${owner.username})` : ''}.`}
        confirmLabel="Delete server"
        busyLabel="Deleting server…"
      >
        <div className="space-y-2.5">
          {server.status === 'running' || server.status === 'starting' ? (
            <p className="rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs leading-relaxed text-danger">
              <span className="font-semibold">This server is {server.status}.</span> Connected players would
              be disconnected immediately.
            </p>
          ) : null}
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/35 px-3.5 py-3 text-xs">
            <p className="font-medium text-foreground">What will be removed</p>
            <ul className="mt-1.5 list-inside list-disc space-y-1 text-muted-foreground">
              <li>Server files, world data and configuration</li>
              <li>{server.backups.length} backups and {server.subusers.length} subuser records</li>
              <li>The allocation of {formatMemory(server.memoryMb)} RAM, {server.cpuCores} vCPU and {server.diskGb} GB disk</li>
            </ul>
          </div>
          <p className="text-[11.5px] leading-relaxed text-muted-foreground">
            The owner’s account is not deleted. Deleting the server removes its record, files and container. This cannot be undone.
          </p>
        </div>
      </ConfirmDialog>
    </div>
  )
}
