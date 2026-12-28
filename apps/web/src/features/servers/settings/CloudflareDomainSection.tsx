import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { AlertTriangle, CheckCircle2, Cloud, ExternalLink, Info, Link2, RefreshCw, Save, ShieldCheck, Trash2, Unlink } from 'lucide-react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/badges-reexport'
import { Field, Input, Select } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import { CopyButton } from '@/components/ui/helpers'
import { useToast } from '@/store/ToastProvider'
import { cn } from '@/lib/utils'
import type { Server } from '@/types'

export function CloudflareDomainSection({ server, onUpdated }: { server: Server; onUpdated?: () => Promise<void> | void }) {
  const toast = useToast()
  const [status, setStatus] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [token, setToken] = useState('')
  const [hostname, setHostname] = useState('')
  const [verifiedZone, setVerifiedZone] = useState<any>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmAction, setConfirmAction] = useState<'disconnect' | 'remove' | null>(null)
  const [targetChoice, setTargetChoice] = useState('auto')
  const [customTarget, setCustomTarget] = useState('')
  const [targetPort, setTargetPort] = useState('')
  const initializedFor = useRef<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res: any = await api(`/servers/${server.id}/custom-domain`)
      setStatus(res)
      if (res.domain?.hostname) setHostname((current) => current || res.domain.hostname)
      if (initializedFor.current !== server.id) {
        initializedFor.current = server.id
        const savedTarget = res.domain?.recordContent ? String(res.domain.recordContent).toLowerCase() : ''
        // A short VPS name such as "papaya" is not a valid DNS target. Keep the
        // form on Automatic so the old record can be repaired with one click.
        const validTarget = /^(\d{1,3}(\.\d{1,3}){3})$/.test(savedTarget)
          || (savedTarget.includes(':') && /^[0-9a-f:]+$/.test(savedTarget))
          || (savedTarget.includes('.') && /^[a-z0-9.-]+$/.test(savedTarget))
        if (savedTarget && validTarget) setTargetChoice(savedTarget)
        else setTargetChoice('auto')
        const join = String(res.domain?.joinAddress ?? '')
        const portMatch = join.match(/:(\d{2,5})$/)
        if (portMatch) setTargetPort(portMatch[1])
        else if (res.savedPort) setTargetPort(String(res.savedPort))
        else if (res.connection?.port) setTargetPort(String(res.connection.port))
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load custom domain status.')
    } finally {
      setLoading(false)
    }
  }, [server.id])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) void load() }, 30000)
    return () => window.clearInterval(timer)
  }, [load])

  const saveToken = async (event: FormEvent) => {
    event.preventDefault()
    if (!token.trim()) {
      toast.error('Token required', 'Paste a scoped Cloudflare API token first.')
      return
    }
    setBusy('token')
    try {
      const res: any = await api(`/servers/${server.id}/custom-domain/token`, { method: 'POST', body: { apiToken: token.trim() } })
      setToken('')
      toast.success('Cloudflare connected', res?.message ?? 'Token verified and saved encrypted.')
      await load()
    } catch (cause) {
      toast.error('Cloudflare connection failed', cause instanceof Error ? cause.message : 'Check the token and permissions.')
    } finally {
      setBusy(null)
    }
  }

  const verifyZone = async () => {
    if (!hostname.trim()) {
      toast.error('Hostname required', 'Enter the domain or subdomain you want to use, for example play.example.com.')
      return
    }
    setBusy('zone')
    try {
      const res: any = await api(`/servers/${server.id}/custom-domain/verify-zone`, { method: 'POST', body: { hostname: hostname.trim() } })
      setVerifiedZone(res)
      toast.success('Zone access verified', `${res.zoneName} is accessible with your saved Cloudflare token.`)
    } catch (cause) {
      setVerifiedZone(null)
      toast.error('Zone verification failed', cause instanceof Error ? cause.message : 'Check the domain and token permissions.')
    } finally {
      setBusy(null)
    }
  }

  const connectDomain = async () => {
    if (!hostname.trim()) return
    if (targetChoice === '__custom' && !customTarget.trim()) {
      toast.error('Target required', 'Enter the IP address or hostname you want the DNS record to point to.')
      return
    }
    const body: any = { hostname: hostname.trim(), proxied: false }
    if (targetChoice === '__custom') body.target = customTarget.trim()
    else if (targetChoice !== 'auto') body.target = targetChoice
    if (targetPort.trim()) {
      const portNum = Number(targetPort.trim())
      if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
        toast.error('Invalid port', 'Port must be a number between 1 and 65535.')
        return
      }
      body.port = portNum
    }
    setBusy('connect')
    try {
      const res: any = await api(`/servers/${server.id}/custom-domain/connect`, {
        method: 'POST',
        body,
      })
      toast.success(res?.domain ? 'DNS records saved' : 'Domain configured', res?.message ?? 'Cloudflare DNS records were created or updated.')
      await load()
      await onUpdated?.()
    } catch (cause) {
      toast.error('Could not create DNS records', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setBusy(null)
    }
  }

  // One-click repair for an old record (for example a record that points to
  // the VPS name "papaya"). Uses the currently selected target and port.
  const repairDomain = async () => {
    const target = status?.domain?.hostname
    if (!target) return
    const body: any = { hostname: target, proxied: false }
    if (targetChoice === '__custom') {
      if (!customTarget.trim()) {
        toast.error('Target required', 'Enter the IP address or hostname you want the DNS record to point to.')
        return
      }
      body.target = customTarget.trim()
    } else if (targetChoice !== 'auto') {
      body.target = targetChoice
    }
    const portText = targetPort.trim() || (status?.savedPort ? String(status.savedPort) : '')
    if (portText) {
      const portNum = Number(portText)
      if (Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535) body.port = portNum
    }
    setBusy('repair')
    try {
      const res: any = await api(`/servers/${server.id}/custom-domain/connect`, { method: 'POST', body })
      toast.success('DNS record updated', res?.message ?? 'The old DNS record was replaced.')
      await load()
      await onUpdated?.()
    } catch (cause) {
      toast.error('Could not update DNS record', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setBusy(null)
    }
  }

  const verifyDns = async () => {
    setBusy('verify')
    try {
      const res: any = await api(`/servers/${server.id}/custom-domain/verify-dns`, { method: 'POST' })
      if (res?.joinable) toast.success('DNS verified', res?.message ?? 'The custom domain is verified and joinable.')
      else toast.info('DNS checked', res?.message ?? 'The record exists, but the connection is not ready yet.')
      await load()
      await onUpdated?.()
    } catch (cause) {
      toast.error('DNS verification failed', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setBusy(null)
    }
  }

  const disconnectToken = async () => {
    setBusy('disconnect')
    try {
      const res: any = await api(`/servers/${server.id}/custom-domain/token`, { method: 'DELETE' })
      toast.success('Cloudflare disconnected', res?.message ?? 'Token removed. Existing DNS records were not deleted.')
      setConfirmAction(null)
      setVerifiedZone(null)
      await load()
    } catch (cause) {
      toast.error('Could not disconnect Cloudflare', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setBusy(null)
    }
  }

  const removeDomain = async () => {
    setBusy('remove')
    try {
      const res: any = await api(`/servers/${server.id}/custom-domain`, { method: 'DELETE' })
      toast.success('Custom domain removed', res?.message ?? 'The custom domain configuration was removed.')
      setConfirmAction(null)
      setVerifiedZone(null)
      setHostname('')
      await load()
      await onUpdated?.()
    } catch (cause) {
      toast.error('Could not remove domain', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setBusy(null)
    }
  }

  if (loading && !status) return <section className="panel p-5 text-sm text-muted-foreground">Loading Cloudflare custom domain settings…</section>
  if (error && !status) {
    return (
      <section className="panel p-5">
        <p className="text-sm text-danger">{error}</p>
        <Button className="mt-3" variant="secondary" size="sm" onClick={() => void load()}>Retry</Button>
      </section>
    )
  }
  if (!status) return null

  const domain = status.domain
  const connection = status.connection ?? {}
  const zones: any[] = status.zones ?? []
  const targets: any[] = status.targets ?? []
  const knownTargets = new Set(targets.map((item: any) => item.value))
  const joinable = Boolean(status.joinable)
  const joinAddress: string | null = status.joinAddress ?? null
  const srvRequired = Boolean(status.srvRequired)

  const handleTargetChange = (value: string) => {
    setTargetChoice(value)
    if (value === 'auto') {
      setTargetPort(connection.port ? String(connection.port) : '')
    } else if (value !== '__custom') {
      const found = targets.find((item: any) => item.value === value)
      if (found) setTargetPort(String(found.port))
    }
  }
  const targetMissing = targetChoice === '__custom' && !customTarget.trim()

  return (
    <div className="space-y-5">
      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="section-title">Cloudflare custom domain</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
              Connect your own Cloudflare account with a scoped API token, choose a subdomain, and let the panel manage the DNS record for this server. Credentials are stored encrypted per user and are never returned by the API.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone={status.connected ? 'success' : 'default'}>{status.connected ? 'Cloudflare connected' : 'Cloudflare not connected'}</Chip>
            <Button variant="secondary" size="sm" onClick={() => void load()} loading={loading}>
              {!loading ? <RefreshCw className="size-3.5" aria-hidden="true" /> : null} Refresh
            </Button>
          </div>
        </div>

        <div className="mt-5 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-info/25 bg-info/8 p-3.5 text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
          <span>{status.setupNote}</span>
        </div>

        {status.cloudflareError ? (
          <p className="mt-3 flex items-start gap-2 rounded-[var(--radius-control)] border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {status.cloudflareError}
          </p>
        ) : null}
      </section>

      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="section-title flex items-center gap-2"><Cloud className="size-4 text-primary" aria-hidden="true" /> Cloudflare account</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Create a scoped API token in Cloudflare with <span className="font-medium text-foreground">{status.tokenPermissions?.join(' and ') ?? 'Zone:Read and DNS:Edit'}</span> for the domain you want to manage.
            </p>
          </div>
          {status.connected ? (
            <Button variant="ghost" size="sm" onClick={() => setConfirmAction('disconnect')} disabled={busy !== null}>
              <Unlink className="size-3.5" aria-hidden="true" /> Disconnect account
            </Button>
          ) : null}
        </div>

        {status.connected ? (
          <div className="mt-4 space-y-3">
            <p className="flex items-center gap-2 text-xs text-success"><CheckCircle2 className="size-4" aria-hidden="true" /> API token is verified and stored encrypted. The saved token is never shown in the browser.</p>
            {zones.length > 0 ? (
              <div>
                <p className="text-xs font-semibold text-foreground">Accessible zones</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {zones.map((zone) => (
                    <button
                      key={zone.id}
                      type="button"
                      onClick={() => { setHostname(`play.${zone.name}`); setVerifiedZone(null) }}
                      className="rounded-full border border-border bg-secondary/40 px-3 py-1 text-xs text-foreground hover:border-primary/40"
                      title={`Use play.${zone.name}`}
                    >
                      {zone.name} <span className="text-muted-foreground">({zone.status ?? 'zone'})</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No accessible zones were returned for this token. Check the token zone scope.</p>
            )}
            <form onSubmit={saveToken} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <Field label="Replace API token" hint="Leave blank unless you want to rotate the saved token.">
                <Input type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} placeholder="Paste a new scoped token" disabled={busy !== null} />
              </Field>
              <Button type="submit" variant="secondary" loading={busy === 'token'} disabled={busy !== null || !token.trim()}>Update token</Button>
            </form>
          </div>
        ) : (
          <form onSubmit={saveToken} className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <Field label="Scoped Cloudflare API token" hint="Minimum permissions: Zone:Read and DNS:Edit. The token is verified before it is saved.">
              <Input type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} placeholder="Cloudflare API token" disabled={busy !== null} />
            </Field>
            <Button type="submit" variant="primary" loading={busy === 'token'} disabled={busy !== null || !token.trim()}>
              <ShieldCheck className="size-4" aria-hidden="true" /> Verify &amp; connect
            </Button>
          </form>
        )}
        <p className="mt-2 text-[11px] text-muted-foreground">
          Need a token? Open Cloudflare dashboard → My Profile → API Tokens → Create Token → Edit zone DNS, limited to the zone you want to use.{' '}
          <a href="https://dash.cloudflare.com/profile/api-tokens" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
            Open Cloudflare API tokens <ExternalLink className="size-3" aria-hidden="true" />
          </a>
        </p>
      </section>

      <section className="panel p-5 sm:p-6">
        <h2 className="section-title">Domain &amp; DNS records</h2>
        <p className="mt-1 text-xs text-muted-foreground">Verify access to the DNS zone, then create or update the record for a subdomain such as play.example.com. You choose the target IP or hostname and the port. Proxying is disabled because Minecraft uses a non-HTTP protocol.</p>

        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
          <Field label="Subdomain / full hostname" hint={zones.length ? 'Pick a zone above or type the full hostname, for example play.example.com.' : 'Enter the hostname, for example play.example.com.'}>
            <Input
              value={hostname}
              onChange={(event) => { setHostname(event.target.value); setVerifiedZone(null) }}
              placeholder="play.example.com"
              disabled={busy !== null || !status.connected}
            />
          </Field>
          <Button variant="secondary" onClick={() => void verifyZone()} loading={busy === 'zone'} disabled={busy !== null || !status.connected || !hostname.trim()}>
            Verify zone access
          </Button>
          <Button variant="primary" onClick={() => void connectDomain()} loading={busy === 'connect'} disabled={busy !== null || !status.connected || !hostname.trim() || !verifiedZone || targetMissing}>
            <Link2 className="size-4" aria-hidden="true" /> {domain ? 'Update DNS records' : 'Create DNS record'}
          </Button>
        </div>

        {status.needsRepair && domain ? (
          <div className="mt-4 rounded-[var(--radius-control)] border border-warning/30 bg-warning/10 p-3.5 text-xs text-warning">
            <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4" aria-hidden="true" /> Old DNS record needs repair</p>
            <p className="mt-1 leading-relaxed">
              The saved record for <span className="font-mono">{domain.hostname}</span> points to <span className="font-mono">{domain.recordContent}</span>, which is not a valid DNS target. Replace it with the current target <span className="font-mono">{targetChoice === '__custom' ? (customTarget.trim() || 'not set') : targetChoice === 'auto' ? (connection.content ?? 'not set') : targetChoice}</span> and port <span className="font-mono">{targetPort.trim() || String(status.savedPort ?? connection.port ?? 25565)}</span>.
            </p>
            <Button className="mt-2" variant="primary" size="sm" onClick={() => void repairDomain()} loading={busy === 'repair'} disabled={busy !== null || !status.connected}>
              <Save className="size-3.5" aria-hidden="true" /> Update old record
            </Button>
          </div>
        ) : null}

        <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_150px]">
          <Field label="DNS target (IP or hostname)" hint="Pick the server IP, a Playit tunnel, or any other IP or hostname. The automatic target is always an IP; the VPS name is never used automatically.">
            <Select value={targetChoice} onChange={(event) => handleTargetChange(event.target.value)} disabled={busy !== null || !status.connected}>
              <option value="auto">Automatic (use the connection method)</option>
              {targets.map((item: any) => (
                <option key={`${item.source}-${item.value}-${item.port}`} value={item.value}>
                  {item.label}: {item.value}{item.port !== 25565 ? `:${item.port}` : ''}
                </option>
              ))}
              {domain?.recordContent && !knownTargets.has(String(domain.recordContent).toLowerCase()) ? (
                <option value={String(domain.recordContent).toLowerCase()}>Current target: {domain.recordContent}</option>
              ) : null}
              <option value="__custom">Custom IP or hostname…</option>
            </Select>
          </Field>
          <Field label="Port" hint="Default is 25565. Use the Playit or server port if different.">
            <Input
              value={targetPort}
              onChange={(event) => setTargetPort(event.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
              placeholder="25565"
              inputMode="numeric"
              disabled={busy !== null || !status.connected}
            />
          </Field>
        </div>

        {targetChoice === '__custom' ? (
          <div className="mt-3 max-w-md">
            <Field label="Custom target" hint="Enter a public IPv4 or IPv6 address, or a full hostname such as mc.example.com.">
              <Input
                value={customTarget}
                onChange={(event) => setCustomTarget(event.target.value)}
                placeholder="203.0.113.10 or mc.example.com"
                disabled={busy !== null || !status.connected}
                autoCapitalize="none"
                spellCheck={false}
              />
            </Field>
          </div>
        ) : null}

        {(() => {
          const previewTarget = targetChoice === 'auto'
            ? String(connection.content ?? 'not set')
            : targetChoice === '__custom'
              ? (customTarget.trim() || 'not set')
              : targetChoice
          const previewType = targetChoice === 'auto'
            ? String(connection.recordType ?? 'A / CNAME')
            : /^\d{1,3}(\.\d{1,3}){3}$/.test(previewTarget)
              ? 'A'
              : previewTarget.includes(':')
                ? 'AAAA'
                : 'CNAME'
          const previewPort = targetPort.trim() || String(connection.port ?? 25565)
          return (
            <p className="mt-2 text-[11px] text-muted-foreground">
              Record preview: <span className="font-mono text-foreground">{hostname.trim() || 'play.example.com'}</span> → type <span className="font-mono text-foreground">{previewType}</span>, target <span className="font-mono text-foreground">{previewTarget}</span>, port <span className="font-mono text-foreground">{previewPort}</span>
            </p>
          )
        })()}

        {verifiedZone ? (
          <p className="mt-3 flex items-center gap-2 rounded-[var(--radius-control)] border border-success/25 bg-success/8 px-3 py-2 text-xs text-success">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            Zone access verified: <span className="font-medium">{verifiedZone.zoneName}</span> ({verifiedZone.zoneStatus ?? 'active'}). Hostname: <span className="font-mono">{verifiedZone.hostname}</span>
          </p>
        ) : (
          <p className="mt-2 text-[11px] text-muted-foreground">Verify access to the zone before creating DNS records for the hostname.</p>
        )}

        {connection && !connection.ready ? (
          <div className="mt-4 rounded-[var(--radius-control)] border border-warning/30 bg-warning/10 p-3.5 text-xs text-warning">
            <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4" aria-hidden="true" /> Connection method is not ready</p>
            <p className="mt-1 leading-relaxed">{connection.reason || 'Configure a working direct public address or verified Playit tunnel before players can connect through this domain.'}</p>
            {connection.warnings?.length ? <ul className="mt-2 list-inside list-disc space-y-0.5">{connection.warnings.map((w: string, i: number) => <li key={i}>{w}</li>)}</ul> : null}
            <a href="?tab=settings&section=connectivity" className="mt-2 inline-flex items-center gap-1 font-medium underline underline-offset-2">Open Connectivity &amp; Playit settings →</a>
          </div>
        ) : null}

        {domain ? (
          <div className="mt-5 rounded-[var(--radius-card)] border border-border bg-secondary/20 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="break-all font-mono text-sm font-semibold text-foreground">{domain.hostname}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Zone {domain.zoneName ?? domain.zoneId} · Type {domain.recordType} · Target <span className="break-all font-mono">{domain.recordContent ?? '—'}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Chip tone={domain.status === 'active' ? 'success' : domain.status === 'error' ? 'danger' : 'warning'}>{domain.status ?? 'pending'}</Chip>
                <Chip tone={joinable ? 'success' : 'warning'}>{joinable ? 'Joinable (connection ready)' : 'DNS configured — not joinable yet'}</Chip>
              </div>
            </div>

            <div className="mt-3 grid gap-2 text-[11px] text-muted-foreground sm:grid-cols-2">
              <p>Record ID: <span className="break-all font-mono text-foreground/80">{domain.recordId ?? 'pending'}</span></p>
              <p>SRV record: <span className="text-foreground/80">{domain.srvRecordId ? `managed (${domain.srvRecordId})` : srvRequired ? 'required for non-default port' : 'not required on default port'}</span></p>
              <p>Proxied: <span className="text-foreground/80">No (DNS only — required for Minecraft)</span></p>
              <p>Last checked: <span className="text-foreground/80">{domain.lastCheckedAt ? new Date(domain.lastCheckedAt).toLocaleString() : 'not checked yet'}</span></p>
            </div>

            {domain.lastError ? <p className="mt-3 flex items-start gap-1.5 text-xs text-warning"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> {domain.lastError}</p> : null}

            {joinAddress ? (
              <div className="mt-4">
                <p className="mb-1.5 text-xs font-semibold text-foreground">Custom join address</p>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-[var(--radius-control)] border border-border bg-card px-3 py-2 font-mono text-xs text-foreground">{joinAddress}</code>
                  <CopyButton value={joinAddress} label="Copy custom join address" showLabel variant="secondary" className="h-9" />
                </div>
                {!joinable ? <p className="mt-1.5 text-[11px] text-warning">Do not share this as a working join address yet: the underlying direct or Playit connection is not verified and running.</p> : null}
              </div>
            ) : null}

            {srvRequired ? (
              <p className="mt-3 text-[11px] text-muted-foreground">
                This server uses a non-default port, so an SRV record (<span className="font-mono">_minecraft._tcp.{domain.hostname}</span>) is managed when a hostname destination is available. Some clients still need the port included in the address.
              </p>
            ) : null}

            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => void verifyDns()} loading={busy === 'verify'} disabled={busy !== null || !status.connected}>Verify DNS</Button>
              <Button variant="secondary" size="sm" onClick={() => void connectDomain()} loading={busy === 'connect'} disabled={busy !== null || !status.connected || !verifiedZone || targetMissing}>
                <Save className="size-3.5" aria-hidden="true" /> Update DNS records
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmAction('remove')} disabled={busy !== null}>
                <Trash2 className="size-3.5" aria-hidden="true" /> Remove custom domain
              </Button>
            </div>
          </div>
        ) : (
          <p className="mt-5 flex items-center gap-2 rounded-[var(--radius-control)] border border-dashed border-border bg-card/40 px-3 py-3 text-xs text-muted-foreground">
            <Info className="size-3.5 shrink-0" aria-hidden="true" /> No custom domain is configured for this server yet.
          </p>
        )}

        {status.warnings?.length ? (
          <div className="mt-4 space-y-1.5">
            {status.warnings.map((warning: string, index: number) => (
              <p key={index} className={cn('flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px]', index === 0 && !status.connected ? 'border-warning/30 bg-warning/8 text-warning' : 'border-border bg-secondary/20 text-muted-foreground')}>
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> {warning}
              </p>
            ))}
          </div>
        ) : null}
      </section>

      <Modal
        open={Boolean(confirmAction)}
        onClose={() => (!busy ? setConfirmAction(null) : undefined)}
        title={confirmAction === 'remove' ? 'Remove custom domain' : 'Disconnect Cloudflare account'}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmAction(null)} disabled={busy !== null}>Cancel</Button>
            <Button variant="danger" onClick={() => void (confirmAction === 'remove' ? removeDomain() : disconnectToken())} loading={busy === 'remove' || busy === 'disconnect'}>
              {confirmAction === 'remove' ? 'Remove domain' : 'Disconnect account'}
            </Button>
          </>
        }
      >
        {confirmAction === 'remove' ? (
          <p className="text-sm text-muted-foreground">
            Remove the custom domain configuration for this server? If Cloudflare is connected, the panel deletes the DNS and SRV records it created. If Cloudflare is disconnected, records already in Cloudflare must be removed manually. The server itself, its backups and its connection settings are not deleted.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Disconnect your Cloudflare account from this server? The encrypted token is deleted for your account. DNS records already created in Cloudflare are not deleted, and the custom domain becomes unverified until you reconnect a token.
          </p>
        )}
      </Modal>
    </div>
  )
}
