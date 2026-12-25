import { useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertCircle, Cpu, HardDrive, Info, MapPin, MemoryStick, RefreshCw } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Button } from '@/components/ui/button'
import { Field, Input, Select } from '@/components/ui/input'
import { useAuth } from '@/store/AuthProvider'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { useMinecraftVersions } from '@/hooks/useMinecraftVersions'
import { nodeAllocations } from '@/features/servers/server-utils'
import { api } from '@/lib/api'
import { formatMemory, formatStorage } from '@/lib/utils'
import { CPU_OPTIONS, DISK_OPTIONS_GB, MEMORY_OPTIONS_MB, SOFTWARE_LIST, type ServerSoftware } from '@/types'
import { compatibleJavaVersions, recommendedJavaVersion } from '@/lib/java'

export function CreateServerDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth()
  const { data, api: dataApi } = useData()
  const toast = useToast()
  const navigate = useNavigate()
  const formId = useId()
  const nameId = useId()
  const softwareId = useId()
  const versionId = useId()
  const nodeIdField = useId()
  const memoryId = useId()
  const cpuId = useId()
  const diskId = useId()
  const javaId = useId()

  const onlineNodes = useMemo(() => data.nodes.filter((node) => node.status === 'online'), [data.nodes])
  const [name, setName] = useState('')
  const [software, setSoftware] = useState<ServerSoftware>('Paper')
  const [version, setVersion] = useState('')
  const [nodeId, setNodeId] = useState('')
  const [memoryMb, setMemoryMb] = useState(2048)
  const [cpuCores, setCpuCores] = useState(1)
  const [diskGb, setDiskGb] = useState(15)
  const [javaVersion, setJavaVersion] = useState('21')
  const [availableAllocations, setAvailableAllocations] = useState<any[]>([])
  const [allocationsLoading, setAllocationsLoading] = useState(false)
  const [eula, setEula] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const { versions, loading: versionsLoading, error: versionsError, refresh: refreshVersions } = useMinecraftVersions(software, open)

  useEffect(() => {
    if (!open) return
    setName('')
    setSoftware('Paper')
    setVersion('')
    setNodeId(data.nodes.find((node) => node.status === 'online')?.id ?? '')
    setMemoryMb(2048)
    setCpuCores(1)
    setDiskGb(15)
    setJavaVersion('21')
    setEula(false)
    setError(null)
    setSubmitting(false)
    setAvailableAllocations([])
  }, [open, data.nodes])

  useEffect(() => {
    if (!open || !nodeId) {
      setAvailableAllocations([])
      return
    }
    let cancelled = false
    setAllocationsLoading(true)
    void (async () => {
      try {
        const raw = await api<any[]>(`/nodes/${nodeId}/allocations`)
        if (cancelled) return
        setAvailableAllocations((raw ?? []).filter((item: any) => !item.assigned))
      } catch {
        if (!cancelled) setAvailableAllocations([])
      } finally {
        if (!cancelled) setAllocationsLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [open, nodeId])

  useEffect(() => {
    if (versions.length > 0 && !versions.includes(version)) setVersion(versions[0])
  }, [versions, version])

  const compatibleJava = useMemo(() => compatibleJavaVersions(software, version), [software, version])
  const recommendedJava = useMemo(() => recommendedJavaVersion(software, version), [software, version])

  useEffect(() => {
    if (compatibleJava.length === 0) return
    if (!compatibleJava.includes(javaVersion)) setJavaVersion(compatibleJava[0])
  }, [compatibleJava, javaVersion])

  const selectedNode = data.nodes.find((node) => node.id === nodeId)
  const allocation = selectedNode ? nodeAllocations(selectedNode, data.servers) : null
  const location = selectedNode ? data.locations.find((item) => item.id === selectedNode.locationId) : undefined
  const memoryChoices = MEMORY_OPTIONS_MB.filter((option) => !allocation || option <= allocation.memoryFreeMb)
  const cpuChoices = CPU_OPTIONS.filter((option) => !allocation || option <= allocation.cpuFree)
  const diskChoices = DISK_OPTIONS_GB.filter((option) => !allocation || option <= allocation.diskFreeGb)

  useEffect(() => {
    if (!allocation) return
    if (memoryChoices.length && !memoryChoices.includes(memoryMb)) setMemoryMb(memoryChoices[0])
    if (cpuChoices.length && !cpuChoices.includes(cpuCores)) setCpuCores(cpuChoices[0])
    if (diskChoices.length && !diskChoices.includes(diskGb)) setDiskGb(diskChoices[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeId, allocation?.memoryFreeMb, allocation?.cpuFree, allocation?.diskFreeGb])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting || !user) return
    setError(null)
    const trimmed = name.trim()
    if (trimmed.length < 3 || trimmed.length > 32) return setError('Server name must be 3–32 characters long.')
    if (!nodeId) return setError('Choose an online node to host your server.')
    if (!version) return setError(versionsLoading ? 'Wait for Minecraft versions to finish loading.' : 'Choose a Minecraft version.')
    if (!javaVersion || !compatibleJava.includes(javaVersion)) return setError('Choose a compatible Java runtime for this Minecraft version.')
    if (allocationsLoading) return setError('Wait for allocations to finish loading.')
    if (availableAllocations.length === 0) return setError('This node has no available allocations. An administrator must add capacity.')
    if (!eula) return setError('Accept the Minecraft EULA before deploying a server.')
    setSubmitting(true)
    try {
      const server = await dataApi.createServer({
        name: trimmed,
        ownerId: user.id,
        nodeId,
        software,
        version,
        javaVersion,
        memoryMb,
        cpuCores,
        diskGb,
        allocationId: availableAllocations[0]?.id,
      })
      toast.success('Server created', `${server.name} was requested from ${selectedNode?.name}. It starts when you press Start.`)
      onClose()
      navigate(`/servers/${server.id}`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The server could not be created. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => (!submitting ? onClose() : undefined)}
      title="Deploy a new server"
      description="The panel reserves an allocation on the node and asks the agent to create the server container. You decide when to start it."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>Cancel</Button>
          <Button variant="primary" type="submit" form={formId} loading={submitting} disabled={onlineNodes.length === 0 || versionsLoading || !version || allocationsLoading || availableAllocations.length === 0}>
            {submitting ? 'Creating…' : 'Create server'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        {error ? (
          <div role="alert" className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 px-3.5 py-3 text-[13px] leading-relaxed text-danger">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        {onlineNodes.length === 0 ? (
          <div className="rounded-[var(--radius-control)] border border-warning/30 bg-warning/10 px-3.5 py-3 text-[13px] text-warning">
            No node is online right now. Ask an administrator to bring a node online before deploying a server.
          </div>
        ) : null}

        <Field label="Server name" htmlFor={nameId} required>
          <Input id={nameId} value={name} onChange={(event) => { setName(event.target.value); setError(null) }} placeholder="My survival world" maxLength={32} disabled={submitting} autoFocus />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Software" htmlFor={softwareId}>
            <Select id={softwareId} value={software} onChange={(event) => { setSoftware(event.target.value as ServerSoftware); setVersion(''); setError(null) }} disabled={submitting}>
              {SOFTWARE_LIST.map((item) => <option key={item} value={item}>{item}</option>)}
            </Select>
          </Field>
          <Field label="Minecraft version" htmlFor={versionId} hint={versionsError ?? `${versions.length || '…'} versions from the provider`}>
            <div className="flex gap-1.5">
              <Select id={versionId} value={version} onChange={(event) => { setVersion(event.target.value); setError(null) }} disabled={versionsLoading || versions.length === 0 || submitting}>
                {versionsLoading ? <option value="">Loading versions…</option> : null}
                {!versionsLoading && versions.length === 0 ? <option value="">No versions available</option> : null}
                {versions.map((item) => <option key={item} value={item}>{item}</option>)}
              </Select>
              <Button type="button" variant="secondary" size="sm" onClick={() => void refreshVersions()} loading={versionsLoading} aria-label="Refresh versions">
                {!versionsLoading ? <RefreshCw className="size-3.5" aria-hidden="true" /> : null}
              </Button>
            </div>
          </Field>
        </div>

        <Field label="Java runtime" htmlFor={javaId} hint={version ? `Recommended: Java ${recommendedJava}. Compatible runtimes: ${compatibleJava.map((item) => `Java ${item}`).join(', ')}.` : 'Choose a Minecraft version first.'}>
          <Select id={javaId} value={javaVersion} onChange={(event) => { setJavaVersion(event.target.value); setError(null) }} disabled={submitting || compatibleJava.length === 0}>
            {compatibleJava.length === 0 ? <option value="">No compatible runtime</option> : null}
            {compatibleJava.map((item) => <option key={item} value={item}>Java {item}{item === recommendedJava ? ' (recommended)' : ''}</option>)}
          </Select>
        </Field>

        <Field label="Node" htmlFor={nodeIdField} hint={selectedNode && location ? `${selectedNode.name} · ${location.name}, ${location.country}` : 'Only online nodes can receive new servers.'}>
          <Select id={nodeIdField} value={nodeId} onChange={(event) => { setNodeId(event.target.value); setError(null) }} disabled={submitting || onlineNodes.length === 0}>
            <option value="">Choose a node</option>
            {onlineNodes.map((node) => <option key={node.id} value={node.id}>{node.name} — {formatMemory(node.memoryGb * 1024)} · {node.cpuCores} vCPU</option>)}
          </Select>
        </Field>

        {allocation ? (
          <div className="grid gap-3 rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3.5 sm:grid-cols-3">
            <div className="flex items-center gap-2 text-xs">
              <MemoryStick className="size-3.5 text-primary" aria-hidden="true" />
              <span><span className="block text-[10px] uppercase tracking-[0.08em] text-muted-foreground">Free memory</span><span className="font-medium text-foreground">{formatMemory(allocation.memoryFreeMb)}</span></span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <Cpu className="size-3.5 text-primary" aria-hidden="true" />
              <span><span className="block text-[10px] uppercase tracking-[0.08em] text-muted-foreground">Free CPU</span><span className="font-medium text-foreground">{allocation.cpuFree} vCPU</span></span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <HardDrive className="size-3.5 text-primary" aria-hidden="true" />
              <span><span className="block text-[10px] uppercase tracking-[0.08em] text-muted-foreground">Free disk</span><span className="font-medium text-foreground">{formatStorage(allocation.diskFreeGb)}</span></span>
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Memory" htmlFor={memoryId}>
            <Select id={memoryId} value={String(memoryMb)} onChange={(event) => setMemoryMb(Number(event.target.value))} disabled={submitting || memoryChoices.length === 0}>
              {memoryChoices.length === 0 ? <option value={String(memoryMb)}>Not enough free memory</option> : null}
              {memoryChoices.map((option) => <option key={option} value={option}>{formatMemory(option)}</option>)}
            </Select>
          </Field>
          <Field label="CPU cores" htmlFor={cpuId}>
            <Select id={cpuId} value={String(cpuCores)} onChange={(event) => setCpuCores(Number(event.target.value))} disabled={submitting || cpuChoices.length === 0}>
              {cpuChoices.length === 0 ? <option value={String(cpuCores)}>Not enough free CPU</option> : null}
              {cpuChoices.map((option) => <option key={option} value={option}>{option} vCPU</option>)}
            </Select>
          </Field>
          <Field label="Disk" htmlFor={diskId}>
            <Select id={diskId} value={String(diskGb)} onChange={(event) => setDiskGb(Number(event.target.value))} disabled={submitting || diskChoices.length === 0}>
              {diskChoices.length === 0 ? <option value={String(diskGb)}>Not enough free disk</option> : null}
              {diskChoices.map((option) => <option key={option} value={option}>{option} GB</option>)}
            </Select>
          </Field>
        </div>

        <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3.5 text-xs leading-relaxed text-muted-foreground">
          <p className="flex items-start gap-2">
            <Info className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span>
              An available allocation on {selectedNode?.name ?? 'the node'} is chosen automatically. The join address is shown after creation. The server stays stopped until its process is confirmed by the node.
            </span>
          </p>
          {location ? (
            <p className="mt-2 flex items-center gap-1.5 text-[11px]">
              <MapPin className="size-3" aria-hidden="true" /> {location.name}, {location.country}
            </p>
          ) : null}
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-control)] border border-border bg-secondary/20 p-3.5 text-xs leading-relaxed">
          <input type="checkbox" checked={eula} onChange={(event) => { setEula(event.target.checked); setError(null) }} disabled={submitting} className="mt-0.5 size-4 accent-[var(--primary)]" />
          <span>
            <span className="block font-medium text-foreground">I accept the Minecraft End User License Agreement (EULA)</span>
            <span className="mt-0.5 block text-muted-foreground">Minecraft server software requires eula=true in eula.txt. By accepting, you agree to Mojang’s EULA at https://aka.ms/MinecraftEULA.</span>
          </span>
        </label>
      </form>
    </Modal>
  )
}
