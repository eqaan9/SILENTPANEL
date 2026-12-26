import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  HardDrive,
  Info,
  Loader2,
  MapPin,
  MemoryStick,
  Network,
  RefreshCw,
  Server as ServerIcon,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Button } from '@/components/ui/button'
import { Field, Input, Select } from '@/components/ui/input'
import { Chip } from '@/components/ui/badges-reexport'
import { CopyButton } from '@/components/ui/helpers'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { cn, formatGb, formatMemory, formatStorage } from '@/lib/utils'
import type { Node } from '@/types'

const STEPS = [
  { id: 1, label: 'Name & location', hint: 'Give the node a friendly name and tell us where it lives.' },
  { id: 2, label: 'Resources', hint: 'How much CPU, memory and disk can this machine offer?' },
  { id: 3, label: 'Connection', hint: 'Choose how the node talks to the panel. The default works almost everywhere.' },
  { id: 4, label: 'Review', hint: 'Check the details before creating the node record.' },
  { id: 5, label: 'Enrollment', hint: 'Install the node agent so the node can come online.' },
]

type Phase = 'form' | 'enroll' | 'success' | 'failed'

export function AddNodeWizard({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, api, refresh } = useData()
  const toast = useToast()
  const navigate = useNavigate()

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

  const [step, setStep] = useState(0)
  const [phase, setPhase] = useState<Phase>('form')
  const [name, setName] = useState('')
  const [location, setLocation] = useState('')
  const [description, setDescription] = useState('')
  const [cpuCores, setCpuCores] = useState('16')
  const [memoryGb, setMemoryGb] = useState('64')
  const [diskGb, setDiskGb] = useState('1000')
  const [diskType, setDiskType] = useState<'nvme' | 'ssd'>('nvme')
  const [connectionMode, setConnectionMode] = useState<'outbound' | 'direct'>('outbound')
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [hostname, setHostname] = useState('')
  const [bindAddress, setBindAddress] = useState('')
  const [port, setPort] = useState('8443')
  const [sftpAddress, setSftpAddress] = useState('')
  const [sftpPort, setSftpPort] = useState('2022')

  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [createdNode, setCreatedNode] = useState<Node | null>(null)
  const [enrollment, setEnrollment] = useState<{ command: string; token: string; expiresAt: string; alreadyEnrolled?: boolean } | null>(null)
  const [enrollBusy, setEnrollBusy] = useState<'retry' | null>(null)
  const [enrollLoading, setEnrollLoading] = useState(false)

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
    setStep(0)
    stepRef.current = 0
    setPhase('form')
    setName('')
    setLocation(data.locations[0]?.id ?? '')
    setDescription('')
    setCpuCores('16')
    setMemoryGb('64')
    setDiskGb('1000')
    setDiskType('nvme')
    setConnectionMode(data.settings.defaultConnectionMode)
    setAdvancedOpen(false)
    setHostname('')
    setBindAddress('')
    setPort('8443')
    setSftpAddress('')
    setSftpPort('2022')
    setError(null)
    setCreating(false)
    setCreatedNode(null)
    setEnrollBusy(null)
    setEnrollment(null)
    setEnrollLoading(false)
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

  const selectedLocation = data.locations.find((item) => item.id === location)
  const isOutbound = connectionMode === 'outbound'
  const trimmedName = name.trim().toLowerCase()

  const parsedCpu = Number(cpuCores)
  const parsedMemory = Number(memoryGb)
  const parsedDisk = Number(diskGb)

  const validateStep = (index: number): string | null => {
    if (index === 0) {
      if (trimmedName.length < 3 || trimmedName.length > 32) {
        return 'Node name must be 3–32 characters, for example “forge-fra-03”.'
      }
      if (!/^[a-z0-9][a-z0-9-]*$/.test(trimmedName)) {
        return 'Use lowercase letters, numbers and dashes only for the node name.'
      }
      if (data.nodes.some((node) => node.name === trimmedName)) {
        return 'A node with that name already exists. Pick a different name.'
      }
      if (!selectedLocation) return 'Choose a location for this node.'
      return null
    }
    if (index === 1) {
      if (!Number.isInteger(parsedCpu) || parsedCpu < 1 || parsedCpu > 256) {
        return 'CPU capacity must be a whole number between 1 and 256 cores.'
      }
      if (!Number.isInteger(parsedMemory) || parsedMemory < 1 || parsedMemory > 4096) {
        return 'Memory capacity must be a whole number between 1 and 4096 GB.'
      }
      if (!Number.isInteger(parsedDisk) || parsedDisk < 10 || parsedDisk > 200000) {
        return 'Disk capacity must be a whole number between 10 and 200,000 GB.'
      }
      return null
    }
    if (index === 2) {
      if (connectionMode === 'direct' && !hostname.trim()) {
        return 'Direct connection needs a node hostname or FQDN. Switch to outbound-only if the node has no public address.'
      }
      if (hostname.trim()) {
        const host = hostname.trim().toLowerCase()
        const isIPv4 = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) && host.split('.').every((part) => Number(part) <= 255)
        const isFqdn = /^(?=.{1,255}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(host)
        if (!isIPv4 && !isFqdn) return 'Enter a valid IP address or FQDN, for example node-03.example.com.'
      }
      if (port.trim()) {
        const parsedPort = Number(port)
        if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
          return 'Service port must be between 1 and 65535.'
        }
      }
      if (sftpPort.trim()) {
        const parsedSftpPort = Number(sftpPort)
        if (!Number.isInteger(parsedSftpPort) || parsedSftpPort < 1 || parsedSftpPort > 65535) {
          return 'SFTP port must be between 1 and 65535.'
        }
      }
      return null
    }
    for (let previous = 0; previous <= 2; previous += 1) {
      const message = validateStep(previous)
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
    if (step < 3) {
      setStep((current) => current + 1)
    } else {
      void handleCreate()
    }
  }

  const goBack = () => {
    if (creating) return
    if (step === 0) return
    setError(null)
    setStep((current) => current - 1)
  }

  const handleCreate = async () => {
    if (creating) return
    setCreating(true)
    setError(null)
    try {
      const node = await api.createNode({
        name: trimmedName,
        locationId: location,
        description: description.trim(),
        cpuCores: parsedCpu,
        memoryGb: parsedMemory,
        diskGb: parsedDisk,
        diskType,
        connectionMode,
        hostname: hostname.trim() || undefined,
        bindAddress: bindAddress.trim() || undefined,
        port: port.trim() ? Number(port) : undefined,
        sftpAddress: sftpAddress.trim() || undefined,
        sftpPort: sftpPort.trim() ? Number(sftpPort) : undefined,
      })
      if (!mountedRef.current) return
      setCreatedNode(node)
      toast.success('Node record created', `${node.name} is now waiting for its agent to enroll.`)
      onClose()
      navigate(`/admin/nodes/${node.id}/install`)
    } catch (cause) {
      if (!mountedRef.current) return
      const message = cause instanceof Error ? cause.message : 'The node could not be created.'
      setError(message)
      toast.error('Node could not be created', message)
    } finally {
      if (mountedRef.current) setCreating(false)
    }
  }

  const loadEnrollment = async (nodeId: string, nodeName: string) => {
    if (!mountedRef.current) return
    setEnrollLoading(true)
    try {
      const res = await api.createEnrollmentToken(nodeId)
      if (!mountedRef.current) return
      if (res?.alreadyEnrolled) {
        setPhase('success')
        await refresh()
        return
      }
      if (!res?.command || !res?.token) throw new Error('The panel did not return a ready-to-run enrollment command.')
      setEnrollment(res)
      setPhase('enroll')
    } catch (cause) {
      if (!mountedRef.current) return
      const message = cause instanceof Error ? cause.message : 'Could not create an enrollment command.'
      setPhase('failed')
      toast.error('Enrollment command failed', message)
    } finally {
      if (mountedRef.current) setEnrollLoading(false)
    }
  }

  const retryEnrollment = async () => {
    if (!createdNode || enrollBusy) return
    setEnrollBusy('retry')
    try {
      await loadEnrollment(createdNode.id, createdNode.name)
    } finally {
      if (mountedRef.current) setEnrollBusy(null)
    }
  }

  useEffect(() => {
    if (!open || !createdNode || phase !== 'enroll') return
    const live = data.nodes.find((item) => item.id === createdNode.id)
    if (live && live.status === 'online' && live.enrollment === 'enrolled') {
      setCreatedNode(live)
      setPhase('success')
      setEnrollment(null)
      toast.success(`${live.name} is online`, 'The agent enrolled and sent its first heartbeat.')
      return
    }
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh()
    }, 5000)
    return () => window.clearInterval(timer)
  }, [open, createdNode, phase, data.nodes, refresh, toast])

  const requestClose = () => {
    if (creating || enrollBusy) return
    onClose()
  }

  const openNode = () => {
    if (!createdNode) return
    const id = createdNode.id
    onClose()
    navigate(`/admin/nodes/${id}/install`)
  }

  const installCommand = enrollment?.command ?? ''

  const footer =
    phase === 'enroll' ? (
      <>
        <Button variant="secondary" onClick={requestClose} disabled={creating}>
          Close for now
        </Button>
        <Button variant="primary" onClick={() => void retryEnrollment()} loading={enrollBusy === 'retry' || enrollLoading} disabled={enrollLoading && !enrollment ? false : enrollBusy === 'retry'}>
          <RefreshCw className="size-4" aria-hidden="true" />
          Regenerate command
        </Button>
      </>
    ) : phase === 'success' || phase === 'failed' ? (
      <>
        <Button variant="secondary" onClick={requestClose}>
          Done
        </Button>
        {phase === 'success' ? (
          <Button variant="primary" onClick={openNode}>
            Open node
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        ) : (
          <Button variant="primary" onClick={() => void retryEnrollment()} loading={enrollBusy === 'retry'}>
            <RefreshCw className="size-4" aria-hidden="true" />
            {enrollBusy === 'retry' ? 'Generating…' : 'Retry enrollment'}
          </Button>
        )}
      </>
    ) : (
      <>
        <Button variant="secondary" onClick={requestClose} disabled={creating}>
          Cancel
        </Button>
        {step > 0 ? (
          <Button variant="secondary" onClick={goBack} disabled={creating || enrollLoading}>
            <ChevronLeft className="size-4" aria-hidden="true" />
            Back
          </Button>
        ) : null}
        <Button variant="primary" onClick={goNext} loading={creating || enrollLoading}>
          {!creating && !enrollLoading ? (
            step === 3 ? (
              <Check className="size-4" aria-hidden="true" />
            ) : (
              <ChevronRight className="size-4" aria-hidden="true" />
            )
          ) : null}
          {creating ? 'Creating…' : enrollLoading ? 'Preparing command…' : step === 3 ? 'Create node' : 'Continue'}
        </Button>
      </>
    )

  const modalTitle =
    phase === 'enroll'
      ? 'Enroll your node'
      : phase === 'success'
        ? 'Node enrolled'
        : phase === 'failed'
          ? 'Enrollment failed'
          : 'Add a node'

  const modalDescription =
    phase === 'form'
      ? 'A guided setup with plain-language options. You can change any of this later.'
      : phase === 'enroll'
        ? 'One last step: the node needs its agent before it can come online.'
        : undefined

  return (
    <Modal
      open={open}
      onClose={requestClose}
      title={modalTitle}
      description={modalDescription}
      size="xl"
      showClose={!creating && !enrollLoading && !enrollBusy}
      footer={footer}
    >
      {phase === 'form' ? (
        <>
          <ol className="flex items-center gap-1.5" aria-label="Add node steps">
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
                  <span className={cn('hidden truncate text-[11.5px] xl:block', active ? 'font-medium text-foreground' : 'text-muted-foreground')}>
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
            <h3 ref={headingRef} tabIndex={-1} className="text-[15px] font-semibold tracking-tight text-foreground outline-none">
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
                    label="Node name"
                    htmlFor={nameId}
                    hint="A short, friendly name you will recognise in lists. Lowercase letters, numbers and dashes work best."
                    required
                  >
                    <Input
                      id={nameId}
                      value={name}
                      onChange={(event) => {
                        setName(event.target.value)
                        setError(null)
                      }}
                      placeholder="e.g. forge-fra-03"
                      maxLength={32}
                      autoFocus
                      leadingIcon={<ServerIcon />}
                      spellCheck={false}
                      autoCapitalize="none"
                    />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Location" htmlFor={locationId} hint="Where the physical machine sits." required>
                      <Select
                        id={locationId}
                        value={location}
                        onChange={(event) => {
                          setLocation(event.target.value)
                          setError(null)
                        }}
                      >
                        {data.locations.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}, {item.country} ({item.code})
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Description" htmlFor={descriptionId} hint="Optional — a note for other administrators.">
                      <Input
                        id={descriptionId}
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        placeholder="e.g. Spare capacity for EU survival worlds"
                        maxLength={140}
                      />
                    </Field>
                  </div>
                </div>
              ) : null}

              {step === 1 ? (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="CPU capacity" htmlFor={cpuId} hint="Total cores the machine has." required>
                      <Input
                        id={cpuId}
                        type="number"
                        min={1}
                        max={256}
                        step={1}
                        value={cpuCores}
                        onChange={(event) => {
                          setCpuCores(event.target.value)
                          setError(null)
                        }}
                        leadingIcon={<Cpu />}
                        trailing={<span className="pr-1 text-[11px] text-muted-foreground">cores</span>}
                        className="pr-14"
                        autoFocus
                      />
                    </Field>
                    <Field label="RAM capacity" htmlFor={memoryId} hint="Total memory installed." required>
                      <Input
                        id={memoryId}
                        type="number"
                        min={1}
                        max={4096}
                        step={1}
                        value={memoryGb}
                        onChange={(event) => {
                          setMemoryGb(event.target.value)
                          setError(null)
                        }}
                        leadingIcon={<MemoryStick />}
                        trailing={<span className="pr-1 text-[11px] text-muted-foreground">GB</span>}
                        className="pr-10"
                      />
                    </Field>
                    <Field label="Disk capacity" htmlFor={diskId} hint="Usable storage for worlds and backups." required>
                      <Input
                        id={diskId}
                        type="number"
                        min={10}
                        max={200000}
                        step={10}
                        value={diskGb}
                        onChange={(event) => {
                          setDiskGb(event.target.value)
                          setError(null)
                        }}
                        leadingIcon={<HardDrive />}
                        trailing={<span className="pr-1 text-[11px] text-muted-foreground">GB</span>}
                        className="pr-10"
                      />
                    </Field>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Disk type" htmlFor={diskTypeId}>
                      <Select id={diskTypeId} value={diskType} onChange={(event) => setDiskType(event.target.value as 'nvme' | 'ssd')}>
                        <option value="nvme">NVMe — fastest, best for busy servers</option>
                        <option value="ssd">SSD — balanced speed and cost</option>
                      </Select>
                    </Field>
                    <div className="flex items-end">
                      <div className="w-full rounded-[var(--radius-control)] border border-border bg-secondary/30 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                        <span className="font-medium text-foreground">Example:</span> a mid-size node might
                        have 16 cores, 64 GB RAM and 1,000 GB NVMe. Server placement checks these limits before a server is created.
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {step === 2 ? (
                <div className="space-y-4">
                  <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Connection mode">
                    {(
                      [
                        {
                          id: 'outbound' as const,
                          title: 'Outbound-only',
                          badge: 'Recommended',
                          description:
                            'The node’s agent calls out to the panel. No public address or open inbound ports are needed — it works behind home routers, NAT and firewalls.',
                        },
                        {
                          id: 'direct' as const,
                          title: 'Direct connection',
                          badge: 'Advanced',
                          description:
                            'The panel connects to the node at a reachable hostname or IP. Use this when the node has a stable public address and you want the panel to initiate contact.',
                        },
                      ]
                    ).map((option) => {
                      const selected = connectionMode === option.id
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => {
                            setConnectionMode(option.id)
                            setError(null)
                          }}
                          className={cn(
                            'rounded-[var(--radius-card)] border p-3.5 text-left transition-all',
                            selected
                              ? 'border-primary bg-primary/6 shadow-[0_0_0_1px_var(--primary)]'
                              : 'border-border bg-secondary/20 hover:border-border-strong hover:bg-secondary/40',
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className={cn('flex size-8 items-center justify-center rounded-lg border', selected ? 'border-primary/30 bg-primary/15 text-primary' : 'border-border bg-card text-muted-foreground')}>
                                <Network className="size-4" aria-hidden="true" />
                              </span>
                              <span className="text-[13px] font-semibold text-foreground">{option.title}</span>
                            </div>
                            <span className={cn('flex size-4 shrink-0 items-center justify-center rounded-full border', selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border-strong')} aria-hidden="true">
                              {selected ? <Check className="size-2.5" strokeWidth={3} /> : null}
                            </span>
                          </div>
                          <div className="mt-2.5">
                            <Chip tone={option.id === 'outbound' ? 'primary' : 'default'} className="h-4 px-1.5 text-[8px]">
                              {option.badge}
                            </Chip>
                          </div>
                          <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">{option.description}</p>
                        </button>
                      )
                    })}
                  </div>

                  <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-border bg-secondary/30 px-3.5 py-3 text-[11.5px] leading-relaxed text-muted-foreground">
                    <Info className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span>
                      {isOutbound
                        ? 'Outbound-only nodes do not need a public IPv4 address. Nothing on this screen is required beyond the name, location and resources.'
                        : 'Direct connection needs at least a hostname or FQDN. The other advanced fields are optional and can be filled in later.'}{' '}
                      These addresses are for the control plane only — a player join address such as{' '}
                      <span className="font-mono text-foreground/85">play.example.gg</span> is configured per
                      server and never provides node management or SFTP access.
                    </span>
                  </div>

                  <div className="rounded-[var(--radius-card)] border border-border bg-secondary/15">
                    <button
                      type="button"
                      onClick={() => setAdvancedOpen((value) => !value)}
                      aria-expanded={advancedOpen}
                      aria-controls="node-advanced-settings"
                      className="flex w-full items-center justify-between gap-3 rounded-[var(--radius-card)] px-3.5 py-3 text-left"
                    >
                      <span className="flex items-center gap-2.5">
                        <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
                        <span>
                          <span className="block text-[13px] font-medium text-foreground">Advanced settings</span>
                          <span className="mt-0.5 block text-[11px] text-muted-foreground">
                            Hostname, local listen address, service port, SFTP and TLS — all optional for outbound-only.
                          </span>
                        </span>
                      </span>
                      <ChevronRight className={cn('size-4 shrink-0 text-muted-foreground transition-transform', advancedOpen && 'rotate-90')} aria-hidden="true" />
                    </button>

                    {advancedOpen ? (
                      <div id="node-advanced-settings" className="space-y-4 border-t border-border px-3.5 pb-4 pt-4">
                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field
                            label="Node hostname / FQDN"
                            htmlFor={hostnameId}
                            hint={
                              isOutbound
                                ? 'Optional. A valid IP address or FQDN. If the node has no inbound port, the panel uses the outbound channel.'
                                : 'Required for direct mode. A valid IP address or FQDN, for example node-03.example.com'
                            }
                          >
                            <Input
                              id={hostnameId}
                              value={hostname}
                              onChange={(event) => {
                                setHostname(event.target.value)
                                setError(null)
                              }}
                              placeholder="node-03.example.com"
                              spellCheck={false}
                              autoCapitalize="none"
                            />
                          </Field>
                          <Field
                            label="Service bind address"
                            htmlFor={bindId}
                            hint="Optional. The private address the agent should listen on, e.g. 10.24.0.20. Leave blank to let the agent decide."
                          >
                            <Input
                              id={bindId}
                              value={bindAddress}
                              onChange={(event) => setBindAddress(event.target.value)}
                              placeholder="10.24.0.20"
                              spellCheck={false}
                            />
                          </Field>
                          <Field label="Service port" htmlFor={portId} hint="Default 8443. The port the node agent uses for the control plane.">
                            <Input
                              id={portId}
                              type="number"
                              min={1}
                              max={65535}
                              value={port}
                              onChange={(event) => {
                                setPort(event.target.value)
                                setError(null)
                              }}
                            />
                          </Field>
                          <Field label="TLS verification" htmlFor={`${portId}-tls`} hint="Certificates are verified automatically when the agent enrolls.">
                            <div id={`${portId}-tls`} className="flex h-[42px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-secondary/35 px-3">
                              <span className="text-xs text-muted-foreground">Status</span>
                              <Chip tone="warning" className="h-5">Pending enrollment</Chip>
                            </div>
                          </Field>
                          <Field
                            label="SFTP address"
                            htmlFor={sftpAddressId}
                            hint="Optional. Used only for file transfer. Example: sftp.fra.example.com. Leave blank while enrolling."
                          >
                            <Input
                              id={sftpAddressId}
                              value={sftpAddress}
                              onChange={(event) => setSftpAddress(event.target.value)}
                              placeholder="sftp.fra.example.com"
                              spellCheck={false}
                              autoCapitalize="none"
                            />
                          </Field>
                          <Field label="SFTP port" htmlFor={sftpPortId} hint="Default 2022. File-transfer port, separate from the service port above.">
                            <Input
                              id={sftpPortId}
                              type="number"
                              min={1}
                              max={65535}
                              value={sftpPort}
                              onChange={(event) => {
                                setSftpPort(event.target.value)
                                setError(null)
                              }}
                            />
                          </Field>
                        </div>
                        <div className="rounded-[var(--radius-control)] border border-border bg-card/60 px-3.5 py-3 text-[11.5px] leading-relaxed text-muted-foreground">
                          <span className="font-medium text-foreground">They sound similar, but they do different jobs:</span>{' '}
                          the <span className="text-foreground/85">hostname</span> is the machine’s public DNS name;
                          the <span className="text-foreground/85">bind address</span> is the private local address the
                          agent listens on; the <span className="text-foreground/85">player join address</span> is what
                          players type in Minecraft; and the <span className="text-foreground/85">SFTP address</span> is
                          for transferring files. A player tunnel never provides node management or SFTP connectivity.
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {step === 3 ? (
                <div className="space-y-3">
                  {[
                    {
                      title: 'Identity',
                      icon: <ServerIcon />,
                      rows: [
                        ['Node name', trimmedName],
                        ['Location', selectedLocation ? `${selectedLocation.name}, ${selectedLocation.country} (${selectedLocation.code})` : '—'],
                        ['Description', description.trim() || 'No description'],
                      ] as [string, string][],
                    },
                    {
                      title: 'Resources',
                      icon: <Cpu />,
                      rows: [
                        ['CPU', `${parsedCpu} cores`],
                        ['Memory', formatMemory(parsedMemory * 1024)],
                        ['Disk', `${diskType === 'nvme' ? 'NVMe' : 'SSD'} · ${formatStorage(parsedDisk)}`],
                      ] as [string, string][],
                    },
                    {
                      title: 'Connection',
                      icon: <Network />,
                      rows: [
                        ['Mode', isOutbound ? 'Outbound-only (agent initiates connection)' : 'Direct connection (panel initiates)'],
                        ['Hostname / FQDN', hostname.trim() || 'Not set — assigned at enrollment'],
                        ['Service bind', bindAddress.trim() ? `${bindAddress.trim()}:${port || '8443'}` : `Automatic · port ${port || '8443'}`],
                        ['SFTP', sftpAddress.trim() ? `${sftpAddress.trim()}:${sftpPort || '2022'}` : 'Not configured yet'],
                        ['TLS verification', 'Pending enrollment'],
                      ] as [string, string][],
                    },
                  ].map((section) => (
                    <section key={section.title} className="rounded-[var(--radius-card)] border border-border bg-secondary/20 p-3.5">
                      <div className="flex items-center gap-2.5">
                        <span className="flex size-7 items-center justify-center rounded-lg border border-border bg-card text-primary [&_svg]:size-3.5">
                          {section.icon}
                        </span>
                        <h4 className="text-[13px] font-semibold text-foreground">{section.title}</h4>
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
                  <p className="flex items-start gap-2 rounded-[var(--radius-control)] border border-primary/20 bg-primary/6 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
                    <Info className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    Creating the node only adds a <span className="font-medium text-foreground">pending</span> record.
                    Nothing is installed or provisioned until an agent enrolls on the next step.
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        </>
      ) : null}

      {phase !== 'form' && createdNode ? (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-border bg-secondary/30 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-primary">
                <ServerIcon className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{createdNode.name}</p>
                <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                  <MapPin className="size-3" aria-hidden="true" />
                  {selectedLocation ? `${selectedLocation.name}, ${selectedLocation.country}` : 'Location not set'} ·{' '}
                  {formatGb(createdNode.memoryGb, 0)} RAM · {createdNode.cpuCores} cores
                </p>
              </div>
            </div>
            {phase === 'enroll' ? (
              <Chip tone="warning" className="h-6 gap-1.5">
                <span className="status-dot bg-warning" data-live="true" aria-hidden="true" />
                Pending enrollment
              </Chip>
            ) : phase === 'success' ? (
              <Chip tone="success" className="h-6 gap-1.5">
                <span className="status-dot bg-success" data-live="true" aria-hidden="true" />
                Online
              </Chip>
            ) : (
              <Chip tone="danger" className="h-6 gap-1.5">
                <XCircle className="size-3" aria-hidden="true" />
                Enrollment not ready
              </Chip>
            )}
          </div>

          {phase === 'enroll' ? (
            <div className="mt-5 space-y-5">
              <ol className="grid gap-2 sm:grid-cols-3" aria-label="Enrollment progress">
                {[
                  { label: 'Node record created', state: 'done' as const },
                  { label: 'Run the agent installer', state: 'active' as const },
                  { label: 'Node comes online', state: 'todo' as const },
                ].map((item) => (
                  <li
                    key={item.label}
                    className={cn(
                      'flex items-center gap-2.5 rounded-[var(--radius-control)] border px-3 py-2.5 text-xs',
                      item.state === 'done' && 'border-primary/25 bg-primary/6 text-foreground',
                      item.state === 'active' && 'border-warning/30 bg-warning/8 text-foreground',
                      item.state === 'todo' && 'border-border text-muted-foreground',
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-5 shrink-0 items-center justify-center rounded-full border',
                        item.state === 'done' && 'border-primary/40 bg-primary/15 text-primary',
                        item.state === 'active' && 'border-warning/40 text-warning',
                        item.state === 'todo' && 'border-border text-muted-foreground',
                      )}
                      aria-hidden="true"
                    >
                      {item.state === 'done' ? (
                        <Check className="size-3" strokeWidth={3} />
                      ) : item.state === 'active' ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <span className="size-1.5 rounded-full bg-current" />
                      )}
                    </span>
                    {item.label}
                  </li>
                ))}
              </ol>

              <div className="rounded-[var(--radius-card)] border border-border bg-secondary/20 p-4">
                <div className="flex items-start gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-primary">
                    <Terminal className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-foreground">Install the node agent on your machine</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      Copy this command and run it on the machine that will host {createdNode.name}. The enrollment token is
                      short-lived and can be used one time. The node becomes online when its first heartbeat arrives.
                    </p>
                  </div>
                </div>

                {enrollment ? (
                  <>
                    <div className="mt-3.5 overflow-hidden rounded-[var(--radius-control)] border border-border bg-[#05090c]">
                      <div className="flex items-center justify-between gap-2 border-b border-white/8 px-3.5 py-2">
                        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/45">
                          Installation command · expires {new Date(enrollment.expiresAt).toLocaleTimeString()}
                        </span>
                        <CopyButton
                          value={installCommand}
                          label="Copy install command"
                          showLabel
                          toastTitle="Install command copied"
                          variant="ghost"
                          className="text-white/70 hover:bg-white/10 hover:text-white"
                        />
                      </div>
                      <pre className="overflow-x-auto px-3.5 py-3.5 font-mono text-[11.5px] leading-relaxed text-[#b9cbd3]">
                        {installCommand}
                      </pre>
                    </div>
                    <p className="mt-2.5 flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
                      <Info className="mt-0.5 size-3 shrink-0 text-primary" aria-hidden="true" />
                      {createdNode.connectionMode === 'outbound'
                        ? 'Outbound-only mode needs no public IPv4 address. The agent connects out to the panel; node management and SFTP are separate from Minecraft player ports.'
                        : 'Direct mode uses the configured hostname and service port. Keep that port reachable from the panel, and keep SFTP and Minecraft ports separate.'}
                    </p>
                  </>
                ) : (
                  <div className="mt-3.5 flex items-center gap-2 rounded-[var(--radius-control)] border border-border bg-card px-3.5 py-3 text-xs text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Creating the enrollment command…
                  </div>
                )}
              </div>

              <p className="flex items-start gap-2 text-[11.5px] leading-relaxed text-muted-foreground">
                <Info className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                This panel is waiting for the agent. The status above changes when the backend receives the first heartbeat.
              </p>
            </div>
          ) : phase === 'success' ? (
            <div className="py-4 text-center">
              <span className="mx-auto flex size-16 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary shadow-[0_24px_60px_-24px_var(--primary)]">
                <CheckCircle2 className="size-8" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-xl font-semibold tracking-[-0.03em] text-foreground">
                {createdNode.name} is online
              </h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                The agent completed enrollment and sent its first heartbeat. The node is now ready to host servers.
              </p>
              <div className="mx-auto mt-5 grid max-w-lg gap-2 rounded-[var(--radius-card)] border border-border bg-secondary/25 p-3.5 text-left text-xs sm:grid-cols-2">
                <div className="flex justify-between gap-3 sm:block">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Hostname</p>
                  <p className="mt-0.5 truncate font-medium text-foreground">{createdNode.hostname || 'Reported by agent'}</p>
                </div>
                <div className="flex justify-between gap-3 sm:block">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Service</p>
                  <p className="mt-0.5 truncate font-medium text-foreground">{createdNode.bindAddress || createdNode.hostname}:{createdNode.port}</p>
                </div>
                <div className="flex justify-between gap-3 sm:block">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">SFTP</p>
                  <p className="mt-0.5 truncate font-medium text-foreground">{createdNode.sftpAddress ? `${createdNode.sftpAddress}:${createdNode.sftpPort}` : 'Not configured'}</p>
                </div>
                <div className="flex justify-between gap-3 sm:block">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Agent</p>
                  <p className="mt-0.5 truncate font-medium text-foreground">{createdNode.agentVersion || 'Reported on next heartbeat'}</p>
                </div>
              </div>
              <p className="mx-auto mt-4 max-w-md text-[11.5px] leading-relaxed text-muted-foreground">
                Next: open the node to view its telemetry or create a server on it from the admin workspace.
              </p>
            </div>
          ) : (
            <div className="py-4 text-center">
              <span className="mx-auto flex size-16 items-center justify-center rounded-2xl border border-danger/30 bg-danger/10 text-danger">
                <XCircle className="size-8" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-xl font-semibold tracking-[-0.03em] text-foreground">Enrollment is not ready</h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                The panel could not generate an enrollment command for this node. The node record still exists and can receive a new
                token later.
              </p>
              <div className="mx-auto mt-5 max-w-md rounded-[var(--radius-card)] border border-border bg-secondary/25 p-3.5 text-left text-xs leading-relaxed text-muted-foreground">
                <p className="font-medium text-foreground">Suggested next steps</p>
                <ul className="mt-1.5 list-inside list-disc space-y-1">
                  <li>Check the panel API URL and that the backend is reachable.</li>
                  <li>Check the server logs for the enrollment token endpoint.</li>
                  <li>Retry enrollment to generate a fresh short-lived token.</li>
                </ul>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  )
}
