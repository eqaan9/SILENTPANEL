import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Ban, Crown, RefreshCw, Search, ShieldOff, UserMinus, UserPlus, Users, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Chip } from '@/components/ui/badges-reexport'
import { EmptyState } from '@/components/ui/helpers'
import { api } from '@/lib/api'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import type { Server } from '@/types'

interface Overview {
  state: string
  online: number
  max: number
  players: string[]
  whitelist: string[]
  bans: { name: string; reason?: string; created?: string }[]
  ops: string[]
}

const EMPTY_OVERVIEW: Overview = { state: 'offline', online: 0, max: 0, players: [], whitelist: [], bans: [], ops: [] }

interface PendingAction {
  action: string
  player: string
  title: string
  description: string
}

export function PlayersTab({ server }: { server: Server }) {
  const { refresh } = useData()
  const toast = useToast()
  const [overview, setOverview] = useState<Overview>(EMPTY_OVERVIEW)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState('')
  const [whitelistName, setWhitelistName] = useState('')
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [banName, setBanName] = useState('')

  const running = server.status === 'running'
  const offlineMode = server.properties?.onlineMode === false

  const load = useCallback(async () => {
    try {
      const res = await api<Overview>(`/servers/${server.id}/players/overview`)
      setOverview({
        state: res?.state ?? 'offline',
        online: Number(res?.online) || 0,
        max: Number(res?.max) || 0,
        players: res?.players ?? [],
        whitelist: res?.whitelist ?? [],
        bans: res?.bans ?? [],
        ops: res?.ops ?? [],
      })
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not read player data from the server.')
    } finally {
      setLoading(false)
    }
  }, [server.id])

  useEffect(() => {
    void load()
    if (!running) return
    const timer = window.setInterval(() => {
      if (!document.hidden) void load()
    }, 10000)
    return () => window.clearInterval(timer)
  }, [load, running])

  const needle = filter.trim().toLowerCase()

  const onlinePlayers = useMemo(() => overview.players.filter((name) => name.toLowerCase().includes(needle)), [overview.players, needle])
  const whitelist = useMemo(() => overview.whitelist.filter((name) => name.toLowerCase().includes(needle)), [overview.whitelist, needle])
  const bans = useMemo(() => overview.bans.filter((ban) => ban.name.toLowerCase().includes(needle)), [overview.bans, needle])
  const ops = useMemo(() => overview.ops.filter((name) => name.toLowerCase().includes(needle)), [overview.ops, needle])

  const runAction = async (action: string, player: string) => {
    if (busyAction) return
    setBusyAction(`${action}:${player}`)
    try {
      const res: any = await api(`/servers/${server.id}/players/action`, { method: 'POST', body: { action, player } })
      toast.success('Command sent', res?.output ? String(res.output).slice(0, 180) : `${action.replace('_', ' ')} was sent for ${player}.`)
      setPending(null)
      await load()
      await refresh()
    } catch (cause) {
      toast.error('Action failed', cause instanceof Error ? cause.message : 'The server did not accept the command.')
    } finally {
      setBusyAction(null)
    }
  }

  const request = (action: string, player: string, title: string, description: string) => {
    setPending({ action, player, title, description })
  }

  const handleWhitelistAdd = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = whitelistName.trim()
    if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) {
      toast.error('Invalid player name', 'Minecraft names contain 1–16 letters, numbers or underscores.')
      return
    }
    setPending({ action: 'whitelist_add', player: name, title: `Add ${name} to the whitelist?`, description: 'This player will be allowed to join when the whitelist is enabled.' })
  }

  const handleBanAdd = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = banName.trim()
    if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) {
      toast.error('Invalid player name', 'Minecraft names contain 1–16 letters, numbers or underscores.')
      return
    }
    setPending({ action: 'ban', player: name, title: `Ban ${name}?`, description: 'The player is removed from the server and cannot reconnect until unbanned.' })
  }

  return (
    <div className="space-y-4" role="tabpanel" id="panel-players" aria-labelledby="tab-players">
      {offlineMode ? (
        <div role="alert" className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-danger/35 bg-danger/10 px-4 py-3 text-xs leading-relaxed text-danger">
          <ShieldOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            <span className="font-semibold">Offline mode is enabled on this server.</span> Mojang session verification is off, so player names and UUIDs are not verified. Anyone can use any name, including staff names. Enable online-mode in Settings or add a proper authentication plugin/proxy. Player identities below are not verified.
          </span>
        </div>
      ) : null}

      {!running ? (
        <div className="panel flex flex-col items-center gap-2 p-8 text-center">
          <WifiOff className="size-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">Player manager needs a running server</p>
          <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
            Start the server to see online players and run kick, ban, whitelist or operator commands. Whitelist, ban and operator files are read from the server directory.
          </p>
          {error ? <p className="mt-2 text-xs text-danger">{error}</p> : null}
        </div>
      ) : (
        <>
          <section className="panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex size-9 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary"><Users className="size-4" aria-hidden="true" /></span>
                <div>
                  <h2 className="section-title">Online players</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {overview.online} of {overview.max || server.players.max} players online · read from the live server process
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Chip tone={overview.online > 0 ? 'success' : 'default'} className="h-6">{overview.online} online</Chip>
                <Button variant="secondary" size="sm" onClick={() => void load()} loading={loading}>
                  {!loading ? <RefreshCw className="size-3.5" aria-hidden="true" /> : null} Refresh
                </Button>
              </div>
            </div>

            <div className="relative mt-4 max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter players…" aria-label="Filter players" className="pl-8" />
            </div>

            {error ? <p className="mt-3 text-xs text-danger">{error}</p> : null}

            {onlinePlayers.length === 0 ? (
              <p className="mt-4 rounded-[var(--radius-control)] border border-border bg-secondary/25 px-3.5 py-3 text-xs text-muted-foreground">
                {overview.players.length === 0 ? 'No players are online right now.' : 'No online players match the filter.'}
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-border rounded-[var(--radius-control)] border border-border">
                {onlinePlayers.map((name) => {
                  const isOp = overview.ops.includes(name)
                  return (
                    <li key={name} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                      <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                        {isOp ? <Crown className="size-3.5 text-warning" aria-hidden="true" /> : null}
                        {name}
                        {isOp ? <Chip tone="warning" className="h-5">Operator</Chip> : null}
                      </span>
                      <span className="flex flex-wrap gap-1.5">
                        <Button variant="secondary" size="sm" onClick={() => request('kick', name, `Kick ${name}?`, 'The player is disconnected now but can reconnect.')} loading={busyAction === `kick:${name}`}>
                          <UserMinus className="size-3.5" aria-hidden="true" /> Kick
                        </Button>
                        <Button variant="danger-ghost" size="sm" onClick={() => request('ban', name, `Ban ${name}?`, 'The player cannot reconnect until you unban them.')} loading={busyAction === `ban:${name}`}>
                          <Ban className="size-3.5" aria-hidden="true" /> Ban
                        </Button>
                        {isOp ? (
                          <Button variant="ghost" size="sm" onClick={() => request('deop', name, `Remove operator from ${name}?`, 'They lose operator commands immediately.')}>De-op</Button>
                        ) : (
                          <Button variant="ghost" size="sm" onClick={() => request('op', name, `Make ${name} an operator?`, 'Operators can run server commands and change the world. Only do this for people you trust.')}>Make op</Button>
                        )}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="panel p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="section-title">Whitelist</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">{overview.whitelist.length} player{overview.whitelist.length === 1 ? '' : 's'} allowed when the whitelist is on.</p>
                </div>
                <Chip tone={server.properties?.whitelist ? 'success' : 'default'} className="h-6">{server.properties?.whitelist ? 'Whitelist on' : 'Whitelist off'}</Chip>
              </div>
              <form onSubmit={handleWhitelistAdd} className="mt-3 flex gap-2">
                <Input value={whitelistName} onChange={(event) => setWhitelistName(event.target.value)} placeholder="Player name" aria-label="Whitelist player name" />
                <Button type="submit" variant="secondary" size="sm"><UserPlus className="size-3.5" aria-hidden="true" /> Add</Button>
              </form>
              {whitelist.length === 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">{overview.whitelist.length === 0 ? 'The whitelist is empty.' : 'No whitelist entries match the filter.'}</p>
              ) : (
                <ul className="mt-3 max-h-56 space-y-1 overflow-y-auto">
                  {whitelist.map((name) => (
                    <li key={name} className="flex items-center justify-between gap-2 rounded-lg border border-border px-2.5 py-1.5 text-xs">
                      <span className="truncate font-medium text-foreground">{name}</span>
                      <Button variant="ghost" size="sm" onClick={() => request('whitelist_remove', name, `Remove ${name} from whitelist?`, 'They can no longer join when the whitelist is enabled.')}>Remove</Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="panel p-5">
              <h2 className="section-title">Banned players</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">{overview.bans.length} active ban{overview.bans.length === 1 ? '' : 's'}.</p>
              <form onSubmit={handleBanAdd} className="mt-3 flex gap-2">
                <Input value={banName} onChange={(event) => setBanName(event.target.value)} placeholder="Player name to ban" aria-label="Ban player name" />
                <Button type="submit" variant="danger-ghost" size="sm"><Ban className="size-3.5" aria-hidden="true" /> Ban</Button>
              </form>
              {bans.length === 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">{overview.bans.length === 0 ? 'No banned players.' : 'No bans match the filter.'}</p>
              ) : (
                <ul className="mt-3 max-h-56 space-y-1 overflow-y-auto">
                  {bans.map((ban) => (
                    <li key={ban.name} className="flex items-center justify-between gap-2 rounded-lg border border-border px-2.5 py-1.5 text-xs">
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-foreground">{ban.name}</span>
                        {ban.reason ? <span className="block truncate text-[11px] text-muted-foreground">{ban.reason}</span> : null}
                      </span>
                      <Button variant="secondary" size="sm" onClick={() => request('unban', ban.name, `Unban ${ban.name}?`, 'They can connect to the server again.')} loading={busyAction === `unban:${ban.name}`}>Unban</Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="panel p-5">
            <div className="flex items-start gap-3">
              <span className="flex size-9 items-center justify-center rounded-xl border border-border bg-secondary/50 text-warning"><Crown className="size-4" aria-hidden="true" /></span>
              <div>
                <h2 className="section-title">Operators</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">Players from ops.json. Operators have full command access; grant it carefully.</p>
              </div>
            </div>
            {ops.length === 0 ? (
              <p className="mt-3 text-xs text-muted-foreground">{overview.ops.length === 0 ? 'No operators are configured.' : 'No operators match the filter.'}</p>
            ) : (
              <ul className="mt-3 flex flex-wrap gap-2">
                {ops.map((name) => (
                  <li key={name} className="flex items-center gap-2 rounded-lg border border-border bg-secondary/25 px-2.5 py-1.5 text-xs">
                    <Crown className="size-3 text-warning" aria-hidden="true" />
                    <span className="font-medium text-foreground">{name}</span>
                    <button type="button" className="text-muted-foreground hover:text-danger" onClick={() => request('deop', name, `Remove operator from ${name}?`, 'They lose operator commands immediately.')}>Remove</button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {!running && !loading && !error ? (
        <EmptyState icon={<Users />} title="No live player data" description="Player lists are read from the running server process. Start the server to use the player manager." className="hidden" />
      ) : null}

      <ConfirmDialog
        open={Boolean(pending)}
        onClose={() => (!busyAction ? setPending(null) : undefined)}
        onConfirm={() => (pending ? runAction(pending.action, pending.player) : Promise.resolve())}
        title={pending?.title ?? 'Confirm action'}
        description={pending?.description}
        confirmLabel={pending ? (busyAction ? 'Sending…' : 'Confirm') : 'Confirm'}
        tone={pending?.action === 'ban' || pending?.action === 'kick' ? 'danger' : 'primary'}
      />
    </div>
  )
}
