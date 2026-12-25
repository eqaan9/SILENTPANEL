import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Globe,
  HardDrive,
  Loader2,
  MapPin,
  MemoryStick,
  Network,
  Rocket,
  Server as ServerIcon,
  UserRound,
} from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Button } from '@/components/ui/button'
import { Field, Input, Select } from '@/components/ui/input'
import { Segmented } from '@/components/ui/helpers'
import { StatusBadge } from '@/components/ui/badges'
import { Progress, usageTone } from '@/components/ui/progress'
import { Chip } from '@/components/ui/badges-reexport'
import { nodeAllocations } from '@/features/servers/server-utils'
import { useMinecraftVersions } from '@/hooks/useMinecraftVersions'
import { useAuth } from '@/store/AuthProvider'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import {
  cn,
  formatGb,
  formatMemory,
  formatStorage,
  round,
  slugify,
} from '@/lib/utils'
import {
  CPU_OPTIONS,
  DISK_OPTIONS_GB,
  MEMORY_OPTIONS_MB,
  SOFTWARE_LIST,
  SOFTWARE_META,
  type Server,
  type ServerSoftware,
} from '@/types'
import { compatibleJavaVersions, recommendedJavaVersion } from '@/lib/java'
import { api } from '@/lib/api'
import { NodeAllocationsPanel } from '@/features/nodes/NodeAllocationsPanel'

const STEPS = [
  { id: 1, label: 'Name & owner', hint: 'Give the server a name and choose who owns it.' },
  { id: 2, label: 'Node & location', hint: 'Pick the machine and region that will host this world.' },
  { id: 3, label: 'Software & version', hint: 'Choose the server software and Minecraft version.' },
  { id: 4, label: 'Resources', hint: 'Reserve memory, CPU and disk on the selected node.' },
  { id: 5, label: 'Review & create', hint: 'Check everything, then provision the server.' },
]

export function ServerWizard({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, api: dataApi, refresh } = useData()
  const { user, isAdmin } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const nameId = useId()
  const ownerId = useId()
  const versionFieldId = useId()
  const memoryId = useId()
  const cpuId = useId()
  const diskId = useId()

  const [step, setStep] = useState(0)
  const [phase, setPhase] = useState<'form' | 'creating' | 'result'>('form')
  const [name, setName] = useState('')
  const [owner, setOwner] = useState('')
  const [nodeId, setNodeId] = useState('')
  const [software, setSoftware] = useState<ServerSoftware>('Paper')
  const [version, setVersion] = useState('')
  const [memoryMb, setMemoryMb] = useState(4096)
  const [cpuCores, setCpuCores] = useState(2)
  const [diskGb, setDiskGb] = useState(25)
  const [javaVersion, setJavaVersion] = useState('21')
  const [allocationMode, setAllocationMode] = useState<'automatic' | 'manual'>('automatic')
  const [availableAllocations, setAvailableAllocations] = useState<any[]>([])
  const [allocationsLoading, setAllocationsLoading] = useState(false)
  const [selectedAllocationId, setSelectedAllocationId] = useState('')
  const [allocManagerOpen, setAllocManagerOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<Server | null>(null)
  const { versions, loading: versionsLoading, error: versionsError, refresh: refreshVersions } = useMinecraftVersions(software, open)

  const headingRef = useRef<HTMLHeadingElement>(null)
  const stepRef = useRef(0)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (!open) {
      setPhase('form')
      return
    }
    const firstOnline = data.nodes.find((node) => node.status === 'online')
    setStep(0)
    stepRef.current = 0
    setPhase('form')
    setName('')
    setOwner(user?.id ?? data.users[0]?.id ?? '')
    setNodeId(firstOnline?.id ?? '')
    setSoftware('Paper')
    setVersion('')
    setMemoryMb(4096)
    setCpuCores(2)
    setDiskGb(25)
    setJavaVersion('21')
    setAllocationMode('automatic')
    setAvailableAllocations([])
    setSelectedAllocationId('')
    setAllocManagerOpen(false)
    setError(null)
    setCreated(null)
    // Reset whenever the wizard is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (!open || phase !== 'form') return
    if (stepRef.current !== step) {
      stepRef.current = step
      headingRef.current?.focus({ preventScroll: true })
    }
  }, [step, open, phase])

  const selectedNode = data.nodes.find((node) => node.id === nodeId)
  const allocation = selectedNode ? nodeAllocations(selectedNode, data.servers) : null
  const location = selectedNode ? data.locations.find((item) => item.id === selectedNode.locationId) : undefined

  const loadAvailableAllocations = async (targetNodeId: string) => {
    if (!targetNodeId) {
      setAvailableAllocations([])
      setSelectedAllocationId('')
      return
    }
    setAllocationsLoading(true)
    try {
      const raw = await api<any[]>(`/nodes/${targetNodeId}/allocations`)
      const available = (raw ?? []).filter((item: any) => !item.assigned)
      setAvailableAllocations(available)
      setSelectedAllocationId((prev) => {
        if (available.length === 0) return ''
        if (available.some((item: any) => item.id === prev)) return prev
        return available[0].id
      })
    } catch {
      setAvailableAllocations([])
      setSelectedAllocationId('')
    } finally {
      setAllocationsLoading(false)
    }
  }

  useEffect(() => {
    if (!open) return
    void loadAvailableAllocations(nodeId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, nodeId])

  useEffect(() => {
    if (allocationMode === 'automatic' && availableAllocations.length > 0) {
      setSelectedAllocationId(availableAllocations[0].id)
    }
  }, [allocationMode, availableAllocations])

  const validMemory = allocation ? MEMORY_OPTIONS_MB.filter((option) => option <= allocation.memoryFreeMb) : MEMORY_OPTIONS_MB
  const validCpu = allocation ? CPU_OPTIONS.filter((option) => option <= allocation.cpuFree) : CPU_OPTIONS
  const validDisk = allocation ? DISK_OPTIONS_GB.filter((option) => option <= allocation.diskFreeGb) : DISK_OPTIONS_GB

  useEffect(() => {
    if (versions.length > 0 && !versions.includes(version)) setVersion(versions[0])
  }, [versions, version])

  useEffect(() => {
    if (!open || phase !== 'form' || step !== 3 || !allocation) return
    if (validMemory.length > 0 && !validMemory.includes(memoryMb)) setMemoryMb(validMemory[validMemory.length - 1])
    if (validCpu.length > 0 && !validCpu.includes(cpuCores)) setCpuCores(validCpu[validCpu.length - 1])
    if (validDisk.length > 0 && !validDisk.includes(diskGb)) setDiskGb(validDisk[validDisk.length - 1])
    // Clamp choices when entering the resources step or switching nodes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, nodeId, open, phase])

  const joinPreview = 'Assigned automatically from available node allocations'

  const compatibleJava = useMemo(() => compatibleJavaVersions(software, version), [software, version])
  const recommendedJava = useMemo(() => recommendedJavaVersion(software, version), [software, version])

  useEffect(() => {
    if (compatibleJava.length === 0) return
    if (!compatibleJava.includes(javaVersion)) setJavaVersion(compatibleJava[0])
  }, [compatibleJava, javaVersion])

  if (!user) return null

  const validateStep = (index: number): string | null => {
    if (index === 0) {
      const trimmed = name.trim()
      if (trimmed.length < 3 || trimmed.length > 32) return 'Server name must be 3–32 characters long.'
      if (!data.users.some((item) => item.id === owner)) return 'Choose an owner for this server.'
      return null
    }
    if (index === 1) {
      if (!selectedNode) return 'Choose a node to host this server.'
      if (selectedNode.status !== 'online') return 'That node is not online. Pick a node with an Online status.'
      if (!location) return 'The selected node has no valid location.'
      return null
    }
    if (index === 2) {
      if (!versionsLoading && versions.length === 0) return versionsError || 'No Minecraft versions are available for this software right now.'
      if (!version || !versions.includes(version)) return 'Choose a supported version for this software.'
      if (!javaVersion || !compatibleJava.includes(javaVersion)) return 'Choose a compatible Java runtime for this Minecraft version.'
      return null
    }
    if (index === 3) {
      if (!allocation) return 'Choose a node before setting resources.'
      if (memoryMb > allocation.memoryFreeMb) {
        return `Only ${formatMemory(allocation.memoryFreeMb)} of memory is free on ${selectedNode?.name}. Lower the memory allocation.`
      }
      if (cpuCores > allocation.cpuFree) {
        return `Only ${allocation.cpuFree} vCPU is free on ${selectedNode?.name}. Lower the CPU allocation.`
      }
      if (diskGb > allocation.diskFreeGb) {
        return `Only ${formatStorage(allocation.diskFreeGb)} of disk is free on ${selectedNode?.name}. Lower the disk allocation.`
      }
      return null
    }
    for (let index2 = 0; index2 <= 3; index2 += 1) {
      const message = validateStep(index2)
      if (message) return message
    }
    return null
  }

  const goNext = () => {
    const message = validateStep(step)
    if (message) {
      setError(message)
      return
    }
    setError(null)
    if (step < 4) {
      setStep((current) => current + 1)
    } else {
      void handleCreate()
    }
  }

  const goBack = () => {
    if (phase !== 'form' || step === 0) return
    setError(null)
    setStep((current) => current - 1)
  }

  useEffect(() => {
    if (!allocManagerOpen && open && nodeId) {
      void loadAvailableAllocations(nodeId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allocManagerOpen])

  const handleCreate = async () => {
    if (phase === 'creating') return
    if (availableAllocations.length === 0 || !selectedAllocationId) {
      setError('This node has no available allocations. Add allocations before creating a server.')
      return
    }
    setPhase('creating')
    setError(null)
    try {
      const server = await dataApi.createServer({
        name: name.trim(),
        ownerId: owner,
        nodeId,
        software,
        version,
        javaVersion,
        memoryMb,
        cpuCores,
        diskGb,
        allocationId: selectedAllocationId,
      })
      if (!mountedRef.current) return
      await refresh?.()
      setCreated(server)
      setPhase('result')
      toast.success('Server created', `${server.name} was created on ${selectedNode?.name}. It starts in the state reported by the node.`)
    } catch (cause) {
      if (!mountedRef.current) return
      const message = cause instanceof Error ? cause.message : 'The server could not be created.'
      setPhase('form')
      setStep(4)
      setError(message)
      toast.error('Server could not be created', message)
    }
  }

  const requestClose = () => {
    if (phase === 'creating') return
    onClose()
  }

  const createAnother = () => {
    const firstOnline = data.nodes.find((node) => node.status === 'online')
    setStep(0)
    stepRef.current = 0
    setPhase('form')
    setName('')
    setOwner(user.id)
    setNodeId(firstOnline?.id ?? '')
    setSoftware('Paper')
    setVersion('')
    setMemoryMb(4096)
    setCpuCores(2)
    setDiskGb(25)
    setJavaVersion('21')
    setAllocationMode('automatic')
    setAvailableAllocations([])
    setSelectedAllocationId('')
    setAllocManagerOpen(false)
    setError(null)
    setCreated(null)
  }

  const handleSoftware = (next: ServerSoftware) => {
    setSoftware(next)
    setVersion('')
    setError(null)
  }

  const ownerUser = data.users.find((item) => item.id === owner)

  const footer =
    phase === 'creating' ? undefined : phase === 'result' ? (
      <>
        <Button variant="secondary" onClick={createAnother}>
          Create another
        </Button>
        <Button
          variant="primary"
          onClick={() => {
            if (!created) return
            onClose()
            navigate(`/admin/servers/${created.id}`)
          }}
        >
          View server
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </>
    ) : (
      <>
        <Button variant="secondary" onClick={requestClose}>
          Cancel
        </Button>
        {step > 0 ? (
          <Button variant="secondary" onClick={goBack}>
            <ChevronLeft className="size-4" aria-hidden="true" />
            Back
          </Button>
        ) : null}
        <Button variant="primary" onClick={goNext} disabled={step === 4 && (availableAllocations.length === 0 || !selectedAllocationId)}>
          {step === 4 ? (
            <>
              <Rocket className="size-4" aria-hidden="true" />
              Create server
            </>
          ) : (
            <>
              Continue
              <ChevronRight className="size-4" aria-hidden="true" />
            </>
          )}
        </Button>
      </>
    )

  return (
    <>
    <Modal
      open={open}
      onClose={requestClose}
      title={phase === 'form' ? 'Create a server' : phase === 'creating' ? 'Provisioning server' : undefined}
      description={
        phase === 'form'
          ? 'A guided setup for a new Minecraft server. The node agent creates the server container from this configuration.'
          : undefined
      }
      size="xl"
      showClose={phase !== 'creating'}
      footer={footer}
      bodyClassName={phase === 'result' ? 'px-5 py-8 sm:px-8 sm:py-10' : 'px-5 py-5 sm:px-6'}
    >
      {phase === 'creating' ? (
        <div className="py-6 text-center" aria-live="polite">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
            <Loader2 className="size-6 animate-spin" aria-hidden="true" />
          </span>
          <p className="mt-4 text-sm font-semibold text-foreground">Provisioning {name.trim() || 'server'}…</p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
            Asking {selectedNode?.name ?? 'the node'} to reserve an allocation and create the server container for {software} {version}.
            The panel waits for the node response before reporting the result.
          </p>
          <div className="mx-auto mt-5 max-w-md rounded-[var(--radius-control)] border border-border bg-secondary/30 px-3.5 py-3 text-left text-xs leading-relaxed text-muted-foreground">
            If the node is offline or cannot create the container, the request fails with the node error and no server or allocation is left behind.
          </div>
        </div>
      ) : phase === 'result' && created ? (
        <div className="text-center">
          <span className="mx-auto flex size-16 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary shadow-[0_24px_60px_-24px_var(--primary)]">
            <CheckCircle2 className="size-8" aria-hidden="true" />
          </span>
          <p className="eyebrow mt-5">Server created</p>
          <h2 className="mt-2 text-balance text-2xl font-semibold tracking-[-0.035em] text-foreground">
            {created.name} was created.
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
            The server was created on {selectedNode?.name} for {ownerUser?.username ?? 'its owner'}. Its current confirmed state is shown below.
          </p>

          <div className="mx-auto mt-6 max-w-lg rounded-[var(--radius-card)] border border-border bg-secondary/30 p-4 text-left">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-mono text-[11px] text-foreground">
                <Globe className="size-3.5 text-muted-foreground" aria-hidden="true" />
                {created.joinAddress}
              </span>
              <StatusBadge status={created.status} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-border pt-3 text-xs sm:grid-cols-4">
              <div>
                <dt className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Software</dt>
                <dd className="mt-0.5 font-medium text-foreground">{created.software} {created.version}</dd>
              </div>
              <div>
                <dt className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Memory</dt>
                <dd className="mt-0.5 font-medium text-foreground">{formatMemory(created.memoryMb)}</dd>
              </div>
              <div>
                <dt className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">CPU</dt>
                <dd className="mt-0.5 font-medium text-foreground">{created.cpuCores} vCPU</dd>
              </div>
              <div>
                <dt className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Disk</dt>
                <dd className="mt-0.5 font-medium text-foreground">{created.diskGb} GB</dd>
              </div>
            </dl>
          </div>
          <p className="mx-auto mt-4 max-w-md text-[11.5px] leading-relaxed text-muted-foreground">
            The server record, allocation and container were requested from the real node agent. Start the server from the workspace when you are ready.
          </p>
        </div>
      ) : (
        <>
          <ol className="flex items-center gap-1.5" aria-label="Provisioning steps">
            {STEPS.map((item, index) => {
              const done = index < step
              const active = index === step
              return (
                <li key={item.id} className={cn('flex min-w-0 items-center gap-1.5', index < STEPS.length - 1 ? 'flex-1' : 'flex-none')}>
                  <span
                    aria-current={active ? 'step' : undefined}
                    className={cn(
                      'flex size-7 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-medium transition-colors',
                      done
                        ? 'border-primary/40 bg-primary/12 text-primary'
                        : active
                          ? 'border-primary bg-primary text-primary-foreground shadow-[0_0_16px_-4px_var(--primary)]'
                          : 'border-border bg-secondary/40 text-muted-foreground',
                    )}
                  >
                    {done ? <Check className="size-3.5" strokeWidth={3} aria-hidden="true" /> : item.id}
                  </span>
                  <span
                    className={cn(
                      'hidden truncate text-[11.5px] xl:block',
                      active ? 'font-medium text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {item.label}
                  </span>
                  {index < STEPS.length - 1 ? (
                    <span className={cn('mx-1 h-px min-w-2 flex-1', done ? 'bg-primary/40' : 'bg-border')} aria-hidden="true" />
                  ) : null}
                </li>
              )
            })}
          </ol>
          <p className="mt-3 text-xs text-muted-foreground xl:hidden">
            <span className="font-mono uppercase tracking-[0.1em]">Step {step + 1} of {STEPS.length}</span>
            <span className="mx-2 text-border-strong">·</span>
            <span className="font-medium text-foreground">{STEPS[step].label}</span>
          </p>

          <div className="mt-5 border-t border-border pt-5">
            <h3
              ref={headingRef}
              tabIndex={-1}
              className="text-[15px] font-semibold tracking-tight text-foreground outline-none"
            >
              {STEPS[step].label}
            </h3>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{STEPS[step].hint}</p>

            {error ? (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3.5 py-3 text-[13px] leading-relaxed text-danger"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="mt-4">
              {step === 0 ? (
                <div className="space-y-4">
                  <Field
                    label="Server name"
                    htmlFor={nameId}
                    hint="Players will see this name in their server list. You can change it later."
                    required
                  >
                    <Input
                      id={nameId}
                      value={name}
                      onChange={(event) => {
                        setName(event.target.value)
                        setError(null)
                      }}
                      placeholder="e.g. Lantern Vale"
                      maxLength={32}
                      autoFocus
                      disabled={phase !== 'form'}
                      leadingIcon={<ServerIcon />}
                    />
                  </Field>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/30 px-3.5 py-2.5">
                    <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                      <Globe className="size-3.5 shrink-0" aria-hidden="true" />
                      Join address preview
                    </span>
                    <span className="truncate font-mono text-[11.5px] text-foreground">{joinPreview}</span>
                  </div>

                  <Field label="Owner" htmlFor={ownerId} hint="The owner can sign in and manage this server from their user dashboard." required>
                    <Select
                      id={ownerId}
                      value={owner}
                      onChange={(event) => {
                        setOwner(event.target.value)
                        setError(null)
                      }}
                    >
                      {data.users.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.username} — {item.email}
                          {item.id === user.id ? ' (you)' : ''} · {item.role === 'admin' ? 'Administrator' : 'Member'}
                        </option>
                      ))}
                    </Select>
                  </Field>

                  {ownerUser ? (
                    <div className="flex items-center gap-3 rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3.5 py-3">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                        <UserRound className="size-3.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-foreground">{ownerUser.username}</p>
                        <p className="truncate text-[11.5px] text-muted-foreground">{ownerUser.email}</p>
                      </div>
                      <Chip tone={ownerUser.role === 'admin' ? 'warm' : 'default'} className="h-5 shrink-0">
                        {ownerUser.role === 'admin' ? 'Administrator' : 'Member'}
                      </Chip>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {step === 1 ? (
                <div>
                  {data.nodes.filter((node) => node.status === 'online').length === 0 ? (
                    <div className="mb-3 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-warning/30 bg-warning/10 px-3.5 py-3 text-xs leading-relaxed text-warning">
                      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      No node is online right now. Bring a node online from the Nodes page before creating a server.
                    </div>
                  ) : null}
                  <div className="grid max-h-[330px] gap-2.5 overflow-y-auto pr-0.5 sm:grid-cols-2" role="radiogroup" aria-label="Hosting node">
                    {data.nodes.map((node) => {
                      const nodeLocation = data.locations.find((item) => item.id === node.locationId)
                      const alloc = nodeAllocations(node, data.servers)
                      const memoryPercent = alloc.memoryPercent
                      const cpuPercent = alloc.cpuPercent
                      const diskPercent = alloc.diskPercent
                      const selected = node.id === nodeId
                      const disabled = node.status !== 'online'
                      return (
                        <button
                          key={node.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={disabled}
                          onClick={() => {
                            setNodeId(node.id)
                            setError(null)
                          }}
                          className={cn(
                            'rounded-[var(--radius-card)] border p-3.5 text-left transition-all',
                            selected
                              ? 'border-primary bg-primary/6 shadow-[0_0_0_1px_var(--primary)]'
                              : 'border-border bg-secondary/20 hover:border-border-strong hover:bg-secondary/40',
                            disabled && 'cursor-not-allowed opacity-55 hover:border-border hover:bg-secondary/20',
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-[13px] font-semibold text-foreground">{node.name}</p>
                              <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                                <MapPin className="size-3" aria-hidden="true" />
                                {nodeLocation ? `${nodeLocation.name}, ${nodeLocation.country}` : 'Unknown location'}
                              </p>
                            </div>
                            <span
                              className={cn(
                                'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border',
                                selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong',
                              )}
                              aria-hidden="true"
                            >
                              {selected ? <Check className="size-2.5" strokeWidth={3} /> : null}
                            </span>
                          </div>

                          <div className="mt-2.5 flex items-center justify-between gap-2">
                            <StatusBadge status={node.status} className="h-5 text-[9.5px]" />
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {alloc.serverCount} server{alloc.serverCount === 1 ? '' : 's'} · {node.connectionMode === 'outbound' ? 'Outbound' : 'Direct'}
                            </span>
                          </div>

                          <div className="mt-3 space-y-2">
                            <div>
                              <div className="flex justify-between gap-2 text-[10.5px]">
                                <span className="text-muted-foreground">Memory free</span>
                                <span className="font-mono text-foreground/90">
                                  {formatGb(alloc.memoryFreeMb / 1024, 1)} / {node.memoryGb} GB
                                </span>
                              </div>
                              <Progress value={memoryPercent} tone={usageTone(memoryPercent)} className="mt-1 h-1" label={`${node.name} allocated memory`} />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <div className="flex justify-between gap-2 text-[10.5px]">
                                  <span className="text-muted-foreground">CPU</span>
                                  <span className="font-mono text-foreground/90">{alloc.cpuFree} free</span>
                                </div>
                                <Progress value={cpuPercent} tone={usageTone(cpuPercent)} className="mt-1 h-1" label={`${node.name} allocated CPU`} />
                              </div>
                              <div>
                                <div className="flex justify-between gap-2 text-[10.5px]">
                                  <span className="text-muted-foreground">Disk</span>
                                  <span className="font-mono text-foreground/90">{formatStorage(alloc.diskFreeGb)} free</span>
                                </div>
                                <Progress value={diskPercent} tone={usageTone(diskPercent)} className="mt-1 h-1" label={`${node.name} allocated disk`} />
                              </div>
                            </div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                  {selectedNode ? (
                    <div className="mt-4 rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[12px] font-medium text-foreground">Allocation for this server</p>
                        {isAdmin ? (
                          <button
                            type="button"
                            onClick={() => setAllocManagerOpen(true)}
                            className="text-[11.5px] font-medium text-primary hover:underline"
                          >
                            Manage allocations
                          </button>
                        ) : null}
                      </div>
                      {allocationsLoading ? (
                        <p className="mt-2 text-[11.5px] text-muted-foreground">Loading allocations…</p>
                      ) : availableAllocations.length === 0 ? (
                        <div className="mt-2 space-y-2">
                          <p className="text-[11.5px] text-warning">This node has no available allocations.</p>
                          {isAdmin ? (
                            <Button variant="secondary" size="sm" onClick={() => setAllocManagerOpen(true)}>
                              Add allocations
                            </Button>
                          ) : (
                            <p className="text-[11.5px] text-muted-foreground">An administrator must make capacity available before a server can be created.</p>
                          )}
                        </div>
                      ) : (
                        <div className="mt-3 space-y-3">
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setAllocationMode('automatic')}
                              className={cn(
                                'rounded-lg border px-3 py-1.5 text-[11.5px] font-medium transition-colors',
                                allocationMode === 'automatic' ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-secondary',
                              )}
                            >
                              Automatic
                            </button>
                            <button
                              type="button"
                              onClick={() => setAllocationMode('manual')}
                              className={cn(
                                'rounded-lg border px-3 py-1.5 text-[11.5px] font-medium transition-colors',
                                allocationMode === 'manual' ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-secondary',
                              )}
                            >
                              Manual
                            </button>
                          </div>
                          {allocationMode === 'automatic' ? (
                            <p className="text-[11.5px] text-muted-foreground">
                              An available allocation ({availableAllocations[0]?.ip}:{availableAllocations[0]?.port}) will be assigned automatically.
                            </p>
                          ) : (
                            <Field label="Available allocation" hint="Only unused allocations on this node can be selected.">
                              <Select value={selectedAllocationId} onChange={(e) => setSelectedAllocationId(e.target.value)}>
                                {availableAllocations.map((alloc: any) => (
                                  <option key={alloc.id} value={alloc.id}>
                                    {alloc.ip}:{alloc.port}{alloc.alias ? ` — ${alloc.alias}` : ''}
                                  </option>
                                ))}
                              </Select>
                            </Field>
                          )}
                        </div>
                      )}
                    </div>
                  ) : null}
                  {selectedNode && location ? (
                    <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                      <MapPin className="size-3.5" aria-hidden="true" />
                      The server will be created in {location.name}, {location.country} on {selectedNode.name}.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {step === 2 ? (
                <div className="space-y-4">
                  <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Server software">
                    {SOFTWARE_LIST.map((item) => {
                      const meta = SOFTWARE_META[item]
                      const selected = software === item
                      return (
                        <button
                          key={item}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => handleSoftware(item)}
                          className={cn(
                            'flex items-start gap-3 rounded-[var(--radius-card)] border p-3.5 text-left transition-all',
                            selected
                              ? 'border-primary bg-primary/6 shadow-[0_0_0_1px_var(--primary)]'
                              : 'border-border bg-secondary/20 hover:border-border-strong hover:bg-secondary/40',
                          )}
                        >
                          <span
                            className={cn(
                              'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border font-mono text-[11px] font-semibold',
                              selected ? 'border-primary/30 bg-primary/15 text-primary' : 'border-border bg-card text-muted-foreground',
                            )}
                            aria-hidden="true"
                          >
                            {item.slice(0, 2)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="text-[13px] font-semibold text-foreground">{item}</span>
                              {meta.recommended ? <Chip tone="primary" className="h-4 px-1.5 text-[8px]">Recommended</Chip> : null}
                            </span>
                            <span className="mt-1 block text-[11.5px] leading-relaxed text-muted-foreground">{meta.tagline}</span>
                          </span>
                          <span
                            className={cn(
                              'mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border',
                              selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong',
                            )}
                            aria-hidden="true"
                          >
                            {selected ? <Check className="size-2.5" strokeWidth={3} /> : null}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor={versionFieldId} className="field-label">Minecraft version</label>
                      <Button type="button" variant="ghost" size="sm" onClick={() => void refreshVersions()} loading={versionsLoading}>
                        Refresh versions
                      </Button>
                    </div>
                    <Select
                      id={versionFieldId}
                      value={version}
                      onChange={(event) => { setVersion(event.target.value); setError(null) }}
                      disabled={versionsLoading || versions.length === 0}
                      className="mt-1.5"
                    >
                      {versionsLoading ? <option value="">Loading versions from provider…</option> : null}
                      {!versionsLoading && versions.length === 0 ? <option value="">No versions available</option> : null}
                      {versions.map((item) => <option key={item} value={item}>{item}</option>)}
                    </Select>
                    {versionsError ? <p className="field-hint text-danger">{versionsError}</p> : <p className="field-hint">{versions.length} versions loaded from the {software} provider. {software} {version || '—'} will be installed to a fresh server directory when the server is provisioned.</p>}
                  </div>

                  <div>
                    <label htmlFor="java-version-field" className="field-label">Java runtime</label>
                    <Select
                      id="java-version-field"
                      value={javaVersion}
                      onChange={(event) => { setJavaVersion(event.target.value); setError(null) }}
                      disabled={versionsLoading || versions.length === 0 || compatibleJava.length === 0}
                      className="mt-1.5"
                    >
                      {compatibleJava.length === 0 ? <option value="">No compatible runtime</option> : null}
                      {compatibleJava.map((item) => (
                        <option key={item} value={item}>
                          Java {item}{item === recommendedJava ? ' (recommended)' : ''}
                        </option>
                      ))}
                    </Select>
                    <p className="field-hint">
                      {version
                        ? `Recommended: Java ${recommendedJava}. Compatible runtimes: ${compatibleJava.map((item) => `Java ${item}`).join(', ')}.`
                        : 'Choose a Minecraft version first.'}
                    </p>
                  </div>
                </div>
              ) : null}

              {step === 3 ? (
                <div className="space-y-4">
                  {selectedNode && allocation ? (
                    <div className="grid gap-3 rounded-[var(--radius-control)] border border-border bg-secondary/30 p-3.5 sm:grid-cols-3">
                      {[
                        { icon: <MemoryStick />, label: 'Memory free', value: formatMemory(allocation.memoryFreeMb), percent: allocation.memoryPercent },
                        { icon: <Cpu />, label: 'CPU free', value: `${allocation.cpuFree} vCPU`, percent: allocation.cpuPercent },
                        { icon: <HardDrive />, label: 'Disk free', value: formatStorage(allocation.diskFreeGb), percent: allocation.diskPercent },
                      ].map((item) => (
                        <div key={item.label}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
                              <span className="[&_svg]:size-3">{item.icon}</span>
                              {item.label}
                            </span>
                            <span className="font-mono text-[11px] font-medium text-foreground">{item.value}</span>
                          </div>
                          <Progress value={item.percent} tone={usageTone(item.percent)} className="mt-1.5 h-1" label={item.label} />
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Memory" htmlFor={memoryId} hint={validMemory.length === 0 ? 'Not enough free memory on this node.' : 'Reserved exclusively for this server.'}>
                      <Select
                        id={memoryId}
                        value={String(memoryMb)}
                        onChange={(event) => {
                          setMemoryMb(Number(event.target.value))
                          setError(null)
                        }}
                      >
                        {MEMORY_OPTIONS_MB.map((option) => (
                          <option key={option} value={option} disabled={!validMemory.includes(option)}>
                            {formatMemory(option)}{!validMemory.includes(option) ? ' — over capacity' : ''}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="CPU cores" htmlFor={cpuId} hint={validCpu.length === 0 ? 'Not enough free CPU on this node.' : 'Virtual cores dedicated to the server.'}>
                      <Select
                        id={cpuId}
                        value={String(cpuCores)}
                        onChange={(event) => {
                          setCpuCores(Number(event.target.value))
                          setError(null)
                        }}
                      >
                        {CPU_OPTIONS.map((option) => (
                          <option key={option} value={option} disabled={!validCpu.includes(option)}>
                            {option} vCPU{!validCpu.includes(option) ? ' — over capacity' : ''}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Disk allocation" htmlFor={diskId} hint={validDisk.length === 0 ? 'Not enough free disk on this node.' : 'World files, plugins and backups.'}>
                      <Select
                        id={diskId}
                        value={String(diskGb)}
                        onChange={(event) => {
                          setDiskGb(Number(event.target.value))
                          setError(null)
                        }}
                      >
                        {DISK_OPTIONS_GB.map((option) => (
                          <option key={option} value={option} disabled={!validDisk.includes(option)}>
                            {option} GB{!validDisk.includes(option) ? ' — over capacity' : ''}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-primary/20 bg-primary/6 px-3.5 py-3">
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      <ServerIcon className="size-3.5 text-primary" aria-hidden="true" />
                      Allocation preview
                    </span>
                    <span className="font-mono text-[11.5px] text-foreground">
                      {formatMemory(memoryMb)} RAM · {cpuCores} vCPU · {diskGb} GB disk
                    </span>
                  </div>
                  <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                    Reserved on {selectedNode?.name ?? 'the node'} as soon as the server is created. In this
                  </p>
                </div>
              ) : null}

              {step === 4 ? (
                <div className="space-y-3">
                  {[
                    {
                      title: 'Identity',
                      icon: <ServerIcon />,
                      stepIndex: 0,
                      rows: [
                        ['Server name', name.trim()],
                        ['Owner', ownerUser ? `${ownerUser.username} · ${ownerUser.email}` : '—'],
                        ['Join address', joinPreview],
                      ] as [string, string][],
                    },
                    {
                      title: 'Placement',
                      icon: <Network />,
                      stepIndex: 1,
                      rows: [
                        ['Node', selectedNode?.name ?? '—'],
                        ['Location', location ? `${location.name}, ${location.country} (${location.code})` : '—'],
                        ['Connection', selectedNode?.connectionMode === 'direct' ? 'Direct connection' : 'Outbound-only agent'],
                      ] as [string, string][],
                    },
                    {
                      title: 'Software',
                      icon: <Rocket />,
                      stepIndex: 2,
                      rows: [
                        ['Software', `${software} ${version}`],
                        ['Java runtime', `Java ${javaVersion}`],
                        ['Description', SOFTWARE_META[software].tagline],
                      ] as [string, string][],
                    },
                    {
                      title: 'Resources',
                      icon: <MemoryStick />,
                      stepIndex: 3,
                      rows: [
                        ['Memory', formatMemory(memoryMb)],
                        ['CPU', `${cpuCores} vCPU`],
                        ['Disk', `${diskGb} GB`],
                      ] as [string, string][],
                    },
                  ].map((section) => (
                    <section key={section.title} className="rounded-[var(--radius-card)] border border-border bg-secondary/20 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="flex size-7 items-center justify-center rounded-lg border border-border bg-card text-primary [&_svg]:size-3.5">
                            {section.icon}
                          </span>
                          <h4 className="text-[13px] font-semibold text-foreground">{section.title}</h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setError(null)
                            setStep(section.stepIndex)
                          }}
                          className="rounded-md px-2 py-1 text-[11.5px] font-medium text-primary transition-colors hover:bg-primary/10"
                        >
                          Edit
                        </button>
                      </div>
                      <dl className="mt-3 grid gap-x-5 gap-y-2 sm:grid-cols-2">
                        {section.rows.map(([label, value]) => (
                          <div key={label} className="flex items-baseline justify-between gap-3 text-xs">
                            <dt className="shrink-0 text-muted-foreground">{label}</dt>
                            <dd className="min-w-0 truncate text-right font-medium text-foreground" title={value}>
                              {value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  ))}
                  <p className="flex items-start gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
                    <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    Ready to provision. The node agent creates the container and allocation. If the node fails, no server record is kept.
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        </>
      )}
    </Modal>
    <Modal open={allocManagerOpen} onClose={() => setAllocManagerOpen(false)} title={selectedNode ? `Allocations · ${selectedNode.name}` : 'Allocations'} size="xl">
      {selectedNode ? (
        <NodeAllocationsPanel
          nodeId={selectedNode.id}
          onPickAllocation={(id) => {
            setSelectedAllocationId(id)
            setAllocationMode('manual')
            setAllocManagerOpen(false)
            void loadAvailableAllocations(selectedNode.id)
          }}
        />
      ) : null}
    </Modal>
    </>
  )
}
