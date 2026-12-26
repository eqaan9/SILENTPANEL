import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { AlertTriangle, CheckCircle2, Copy, ExternalLink, Globe, Info, RefreshCw, Trash2, Wifi } from 'lucide-react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/badges-reexport'
import { Field, Input, Select } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import { CopyButton } from '@/components/ui/helpers'
import { useToast } from '@/store/ToastProvider'
import { cn } from '@/lib/utils'
import type { Server } from '@/types'

function severityTone(severity: string): 'danger' | 'warning' | 'primary' {
  if (severity === 'error') return 'danger'
  if (severity === 'warning') return 'warning'
  return 'primary'
}

export function ConnectivityPlayitSection({ server, onUpdated }: { server: Server; onUpdated?: () => Promise<void> | void }) {
  const toast = useToast()
  const [net, setNet] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [method, setMethod] = useState<'direct' | 'playit'>('direct')
  const [hostname, setHostname] = useState('')
  const [publicPort, setPublicPort] = useState('')
  const [localPort, setLocalPort] = useState('')
  const [tunnelName, setTunnelName] = useState('')
  const [removeTarget, setRemoveTarget] = useState<any | null>(null)
  const [secretKey, setSecretKey] = useState('')
  const [showAgentForm, setShowAgentForm] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res: any = await api(`/servers/${server.id}/network`)
      setNet(res)
      setMethod(res.connectionMethod === 'playit' ? 'playit' : 'direct')
      setLocalPort(String(res.localPort ?? ''))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load connectivity status.')
    } finally {
      setLoading(false)
    }
  }, [server.id])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) void load() }, 15000)
    return () => window.clearInterval(timer)
  }, [load])

  const saveMethod = async () => {
    setBusy('method')
    try {
      await api(`/servers/${server.id}/network`, { method: 'PATCH', body: { connectionMethod: method } })
      toast.success('Connection method saved', method === 'playit' ? 'PlayIt.gg is now the preferred connection method.' : 'Direct connection is now the preferred method.')
      await load()
    } catch (cause) {
      toast.error('Could not change connection method', cause instanceof Error ? cause.message : 'Please try again.')
      await load()
    } finally {
      setBusy(null)
    }
  }

  const installAgent = async () => {
    if (!secretKey.trim()) {
      toast.error('Secret key required', 'Open the Playit dashboard, create an agent, then paste its secret key here.')
      return
    }
    setBusy('agent')
    try {
      await api(`/servers/${server.id}/playit/agent/install`, { method: 'POST', body: { secretKey: secretKey.trim() } })
      toast.success('Playit agent added', 'The agent is installed on the node. Wait a few seconds, then refresh status.')
      setSecretKey('')
      setShowAgentForm(false)
      await load()
    } catch (cause) {
      toast.error('Could not add Playit agent', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setBusy(null)
    }
  }

  const checkAddress = async (event: FormEvent) => {
    event.preventDefault()
    const port = Number(publicPort)
    const lp = Number(localPort)
    if (!hostname.trim() || !Number.isInteger(port) || port < 1 || port > 65535) {
      toast.error('Missing tunnel details', 'Enter the public hostname and public port from your Playit tunnel.')
      return
    }
    setBusy('check')
    try {
      const res: any = await api(`/servers/${server.id}/tunnels/check`, {
        method: 'POST',
        body: { hostname: hostname.trim(), port, localPort: Number.isInteger(lp) ? lp : undefined, protocol: 'tcp', edition: 'java' },
      })
      const live = res?.live
      if (res?.tunnel?.verified || live?.verified) toast.success('Tunnel verified', 'Playit reports the tunnel is online and reachable.')
      else toast.info('Tunnel not verified yet', res?.diagnostics?.find((d: any) => d.severity === 'error')?.message ?? 'Check the diagnostics below and try again.')
      await load()
    } catch (cause) {
      toast.error('Tunnel check failed', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setBusy(null)
    }
  }

  const associate = async (event: FormEvent) => {
    event.preventDefault()
    const port = Number(publicPort)
    const lp = Number(localPort)
    if (!hostname.trim() || !Number.isInteger(port) || port < 1 || port > 65535) {
      toast.error('Missing tunnel details', 'Enter the public hostname and public port from your Playit tunnel.')
      return
    }
    setBusy('associate')
    try {
      await api(`/servers/${server.id}/tunnels`, {
        method: 'POST',
        body: { hostname: hostname.trim(), port, localPort: Number.isInteger(lp) && lp > 0 ? lp : undefined, name: tunnelName.trim() || undefined, protocol: 'tcp', edition: 'java' },
      })
      toast.success('Tunnel saved', 'The Playit tunnel is now associated with this server and re-checked.')
      setHostname('')
      setPublicPort('')
      setTunnelName('')
      await load()
    } catch (cause) {
      toast.error('Could not save tunnel', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setBusy(null)
    }
  }

  const refreshTunnel = async (tunnel: any) => {
    setBusy(`check-${tunnel.id}`)
    try {
      await api(`/servers/${server.id}/tunnels/check`, {
        method: 'POST',
        body: { hostname: tunnel.hostname, port: tunnel.port, localPort: tunnel.localPort, protocol: tunnel.protocol || 'tcp', edition: tunnel.edition || 'java' },
      })
      await load()
    } catch (cause) {
      toast.error('Tunnel check failed', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setBusy(null)
    }
  }

  const removeTunnel = async () => {
    if (!removeTarget) return
    setBusy('remove')
    try {
      await api(`/tunnels/${removeTarget.id}?confirm=true`, { method: 'DELETE' })
      toast.success('Tunnel removed', 'The public address is no longer associated with this server. The Playit agent was not changed.')
      setRemoveTarget(null)
      await load()
      await onUpdated?.()
    } catch (cause) {
      toast.error('Could not remove tunnel', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setBusy(null)
    }
  }

  if (loading && !net) return <section className="panel p-5 text-sm text-muted-foreground">Loading connectivity and Playit status…</section>
  if (error && !net) {
    return (
      <section className="panel p-5">
        <p className="text-sm text-danger">{error}</p>
        <Button className="mt-3" variant="secondary" size="sm" onClick={() => void load()}>Retry</Button>
      </section>
    )
  }
  if (!net) return null

  const publicAddress = net.publicAddress
  const joinable = Boolean(publicAddress?.verified && publicAddress?.tunnelOnline && publicAddress?.serverReachable && net.serverState === 'running')
  const tunnels: any[] = net.tunnels ?? []
  const diagnostics: any[] = net.diagnostics ?? []
  const localEndpoint = net.localAddress ?? 'Not assigned'
  const localHostEndpoint = net.hostLocalAddress ?? localEndpoint

  return (
    <div className="space-y-5">
      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="section-title">Connectivity &amp; Playit</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
              Choose how players reach this server. A running container alone does not make a server publicly joinable: the public address must be verified and the connection must be reachable.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void load()} loading={loading}>
            {!loading ? <RefreshCw className="size-3.5" aria-hidden="true" /> : null} Refresh status
          </Button>
        </div>

        <div className="mt-5 grid gap-3 lg:grid-cols-3">
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3.5">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Local server endpoint</p>
            <p className="mt-1 flex items-center gap-1.5 break-all font-mono text-xs font-semibold text-foreground">
              <Wifi className="size-3.5 shrink-0 text-primary" aria-hidden="true" /> {localEndpoint}
            </p>
            <p className="mt-1.5 text-[11px] text-muted-foreground">On node network: <span className="font-mono">{localHostEndpoint}</span></p>
          </div>
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3.5">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Node</p>
            <p className="mt-1 text-sm font-semibold text-foreground">{net.node?.name}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">{net.node?.status} · {net.node?.location?.name ?? net.node?.publicAddress ?? 'No location'}</p>
          </div>
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3.5">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">Server state</p>
            <p className="mt-1 text-sm font-semibold capitalize text-foreground">{net.serverState}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Playit agent: {net.agent?.statusLabel ?? 'unknown'}</p>
          </div>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/20 p-4">
            <h3 className="text-sm font-semibold text-foreground">Connection method</h3>
            <p className="mt-1 text-[11px] text-muted-foreground">Select the method players should use. PlayIt requires at least one associated tunnel.</p>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <Field label="Method" className="min-w-[180px] flex-1">
                <Select value={method} onChange={(event) => setMethod(event.target.value === 'playit' ? 'playit' : 'direct')}>
                  <option value="direct">Direct (public IP / port)</option>
                  <option value="playit">PlayIt.gg tunnel</option>
                </Select>
              </Field>
              <Button variant="secondary" onClick={() => void saveMethod()} loading={busy === 'method'} disabled={busy !== null}>Save method</Button>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Current method: <span className="font-medium text-foreground">{net.connectionMethod === 'playit' ? 'PlayIt.gg' : 'Direct'}</span>
            </p>
          </div>

          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/20 p-4">
            <h3 className="text-sm font-semibold text-foreground">Public join address</h3>
            {publicAddress?.address ? (
              <>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-[var(--radius-control)] border border-border bg-card px-3 py-2 font-mono text-xs text-foreground">{publicAddress.address}</code>
                  <CopyButton value={publicAddress.address} label="Copy Join Address" showLabel variant="secondary" className="h-9" />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Chip tone={joinable ? 'success' : 'warning'}>{joinable ? 'Publicly joinable (verified)' : 'Not publicly joinable yet'}</Chip>
                  <Chip tone={publicAddress.verified ? 'success' : 'default'}>DNS/tunnel {publicAddress.verified ? 'verified' : 'not verified'}</Chip>
                  <Chip tone={publicAddress.tunnelOnline ? 'success' : 'default'}>Tunnel {publicAddress.tunnelOnline ? 'online' : 'offline'}</Chip>
                  <Chip tone={publicAddress.serverReachable ? 'success' : 'default'}>Server {publicAddress.serverReachable ? 'reachable' : 'not reachable'}</Chip>
                </div>
                {!joinable ? (
                  <p className="mt-2 flex items-start gap-1.5 text-[11px] text-warning">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    {publicAddress.lastError || (net.serverState !== 'running' ? 'Start the server after the tunnel is online.' : 'Wait for the Playit check to verify the tunnel and reachability.')}
                  </p>
                ) : null}
              </>
            ) : (
              <>
                <p className="mt-3 rounded-[var(--radius-control)] border border-dashed border-border bg-card/40 px-3 py-3 text-xs text-muted-foreground">
                  No public Playit address is configured for this server. Create or associate a Playit tunnel below before sharing a public address.
                </p>
                <Button variant="secondary" size="sm" className="mt-3" disabled title="No verified public address to copy">
                  <Copy className="size-3.5" aria-hidden="true" /> Copy Join Address
                </Button>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="section-title">Playit connection setup</h2>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted-foreground">
              Add the Playit agent once for this node, then create a Minecraft Java tunnel in Playit and paste its public address below. Playit does not publish an API for automatic tunnel creation, so the dashboard opens for you to create it.
            </p>
          </div>
          <Chip tone={net.agent?.status === 'online' ? 'success' : net.agent?.status === 'connecting' ? 'warning' : 'danger'}>
            Agent: {net.agent?.statusLabel ?? net.agent?.status ?? 'unknown'}
          </Chip>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => {
              if (net.setupUrl) window.open(net.setupUrl, '_blank', 'noopener,noreferrer')
              setShowAgentForm(true)
            }}
          >
            <ExternalLink className="size-3.5" aria-hidden="true" /> Add agent in Playit
          </Button>
          {net.tunnelsUrl ? (
            <Button type="button" variant="secondary" size="sm" onClick={() => window.open(net.tunnelsUrl, '_blank', 'noopener,noreferrer')}>
              <Globe className="size-3.5" aria-hidden="true" /> Create tunnel in Playit
            </Button>
          ) : null}
        </div>

        {!net.agent || !['online', 'connecting'].includes(net.agent.status) ? (
          <div className="mt-4 flex flex-col gap-3 rounded-[var(--radius-control)] border border-warning/30 bg-warning/10 p-4 text-xs text-warning sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {net.agent?.lastError || 'The Playit agent on this node is not connected yet. Click Add agent in Playit, create an agent, then paste its secret key below.'}
            </p>
            </div>
        ) : null}

        {showAgentForm || !net.agent || !['online', 'connecting'].includes(net.agent.status) ? (
          <div className="mt-4 grid gap-3 rounded-[var(--radius-control)] border border-border bg-secondary/20 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <Field label="Playit agent secret key" hint="In the Playit dashboard, create a Docker agent and copy its secret key here. The key is stored encrypted and never shown again.">
              <Input
                type="password"
                value={secretKey}
                onChange={(event) => setSecretKey(event.target.value)}
                placeholder="Paste agent secret key"
                autoComplete="off"
                spellCheck={false}
                disabled={busy !== null}
              />
            </Field>
            <Button type="button" variant="primary" onClick={() => void installAgent()} loading={busy === 'agent'} disabled={busy !== null || !secretKey.trim()}>
              Add agent
            </Button>
          </div>
        ) : null}

        <ol className="mt-4 grid gap-3 text-xs md:grid-cols-3">
          {[
            { n: 1, title: 'Add the agent', text: 'Click Add agent in Playit, sign in, create a Docker agent and paste its secret key in the field above.' },
            { n: 2, title: 'Create a Java tunnel', text: `Click Create tunnel in Playit. Choose Minecraft Java (TCP), local target 127.0.0.1 and local port ${net.localPort ?? 'shown above'}.` },
            { n: 3, title: 'Paste the public address', text: 'Copy the public hostname and port from the tunnel page, paste them below, save and run Check status.' },
          ].map((step) => (
            <li key={step.n} className="rounded-[var(--radius-control)] border border-border bg-secondary/20 p-3.5">
              <span className="flex size-6 items-center justify-center rounded-full bg-primary/15 text-[11px] font-semibold text-primary">{step.n}</span>
              <p className="mt-2 font-semibold text-foreground">{step.title}</p>
              <p className="mt-1 leading-relaxed text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>

        <div className="mt-4 flex flex-wrap gap-2">
          {net.setupUrl ? (
            <a href={net.setupUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-control)] border border-border bg-secondary/40 px-3 text-xs font-medium text-foreground hover:bg-secondary">
              Playit setup guide <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          ) : null}
          {net.tunnelsUrl ? (
            <a href={net.tunnelsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-control)] border border-border bg-secondary/40 px-3 text-xs font-medium text-foreground hover:bg-secondary">
              Open Playit dashboard <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          ) : null}
        </div>

        <form className="mt-5 grid gap-3 rounded-[var(--radius-control)] border border-border bg-secondary/20 p-4 lg:grid-cols-5 lg:items-end" onSubmit={associate}>
          <Field label="Tunnel name (optional)" className="lg:col-span-1">
            <Input value={tunnelName} onChange={(event) => setTunnelName(event.target.value)} placeholder="My server tunnel" disabled={busy !== null} />
          </Field>
          <Field label="Public hostname" className="lg:col-span-2">
            <Input value={hostname} onChange={(event) => setHostname(event.target.value)} placeholder="something.playit.gg" disabled={busy !== null} />
          </Field>
          <Field label="Public port">
            <Input value={publicPort} onChange={(event) => setPublicPort(event.target.value)} inputMode="numeric" placeholder="25565" disabled={busy !== null} />
          </Field>
          <Field label="Local port">
            <Input value={localPort} onChange={(event) => setLocalPort(event.target.value)} inputMode="numeric" placeholder={String(net.localPort ?? 25565)} disabled={busy !== null} />
          </Field>
          <div className="flex flex-wrap gap-2 lg:col-span-5">
            <Button type="submit" variant="primary" loading={busy === 'associate'} disabled={busy !== null}>
              <CheckCircle2 className="size-4" aria-hidden="true" /> Save tunnel association
            </Button>
            <Button type="button" variant="secondary" onClick={(event) => void checkAddress(event as unknown as FormEvent)} loading={busy === 'check'} disabled={busy !== null}>
              Check status before saving
            </Button>
          </div>
        </form>

        {tunnels.length > 0 ? (
          <div className="mt-4 space-y-2.5">
            <h3 className="text-xs font-semibold text-foreground">Associated tunnels</h3>
            {tunnels.map((tunnel) => (
              <article key={tunnel.id} className="flex flex-col gap-3 rounded-[var(--radius-control)] border border-border bg-card/60 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="break-all font-mono text-xs font-semibold text-foreground">{tunnel.hostname}:{tunnel.port}</p>
                    <Chip tone={tunnel.verified ? 'success' : tunnel.status === 'error' ? 'danger' : 'warning'}>{tunnel.statusLabel ?? tunnel.status}</Chip>
                    {tunnel.serverReachable ? <Chip tone="success">Server reachable</Chip> : null}
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {tunnel.name ? `${tunnel.name} · ` : ''}Forwards to local port {tunnel.localPort} · {tunnel.protocol}/{tunnel.edition}
                    {tunnel.lastCheckAt ? ` · checked ${new Date(tunnel.lastCheckAt).toLocaleString()}` : ''}
                  </p>
                  {tunnel.lastError ? <p className="mt-1 text-[11px] text-warning">{tunnel.lastError}</p> : null}
                </div>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  <Button variant="secondary" size="sm" onClick={() => void refreshTunnel(tunnel)} loading={busy === `check-${tunnel.id}`} disabled={busy !== null}>Check status</Button>
                  <Button variant="ghost" size="sm" onClick={() => setRemoveTarget(tunnel)} disabled={busy !== null}>
                    <Trash2 className="size-3.5" aria-hidden="true" /> Remove
                  </Button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="mt-4 flex items-center gap-2 rounded-[var(--radius-control)] border border-dashed border-border bg-card/40 px-3 py-2.5 text-xs text-muted-foreground">
            <Info className="size-3.5 shrink-0" aria-hidden="true" /> No Playit tunnels are associated with this server yet.
          </p>
        )}
      </section>

      {diagnostics.length > 0 ? (
        <section className="panel p-5 sm:p-6">
          <h2 className="section-title flex items-center gap-2"><Globe className="size-4 text-primary" aria-hidden="true" /> Connectivity diagnostics</h2>
          <div className="mt-4 space-y-2.5">
            {diagnostics.map((diag: any, index: number) => (
              <div key={diag.code ?? index} className={cn('rounded-[var(--radius-control)] border p-3.5', diag.severity === 'error' ? 'border-danger/30 bg-danger/5' : diag.severity === 'warning' ? 'border-warning/30 bg-warning/5' : 'border-border bg-secondary/20')}>
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone={severityTone(diag.severity)}>{diag.severity}</Chip>
                  <p className="text-xs font-semibold text-foreground">{diag.title}</p>
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">{diag.message}</p>
                {diag.action ? <p className="mt-1 text-[11px] text-muted-foreground"><span className="font-medium text-foreground">What to do:</span> {diag.action}</p> : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <Modal
        open={Boolean(removeTarget)}
        onClose={() => (!busy ? setRemoveTarget(null) : undefined)}
        title="Remove Playit tunnel association"
        description="This removes the tunnel from this server only. It does not uninstall the Playit agent or change other servers."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRemoveTarget(null)} disabled={busy === 'remove'}>Cancel</Button>
            <Button variant="danger" onClick={() => void removeTunnel()} loading={busy === 'remove'}>Remove tunnel</Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          {removeTarget ? <>Remove <span className="font-mono text-foreground">{removeTarget.hostname}:{removeTarget.port}</span> from this server? Players using that address will no longer be verified for this server.</> : null}
        </p>
      </Modal>
    </div>
  )
}
