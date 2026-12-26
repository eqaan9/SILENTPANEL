import { useState } from 'react'
import { AlertTriangle, Archive, Globe2, RefreshCw, RotateCcw, ShieldAlert, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/badges-reexport'
import { Modal } from '@/components/ui/modal'
import { useToast } from '@/store/ToastProvider'
import { OperationProgress } from '@/features/servers/OperationProgress'
import { cn } from '@/lib/utils'
import type { Server } from '@/types'

type Mode = 'software' | 'config' | 'world' | 'full'

const ACTIONS: {
  mode: Mode
  title: string
  subtitle: string
  tone: 'default' | 'warning' | 'danger'
  icon: typeof RotateCcw
  keeps: string[]
  deletes: string[]
  note: string
}[] = [
  {
    mode: 'software',
    title: 'Reinstall current software',
    subtitle: 'Refresh the server binaries without touching your world or setup.',
    tone: 'default',
    icon: RefreshCw,
    keeps: ['World folders', 'server.properties and configs', 'Plugins and mods', 'Backups'],
    deletes: ['Old server software binaries and libraries (reinstalled fresh)', 'Cached software files'],
    note: 'The server stops during reinstall. The same software, version and Java runtime are reinstalled on the node.',
  },
  {
    mode: 'config',
    title: 'Reset configuration',
    subtitle: 'Return server and plugin configuration to defaults.',
    tone: 'warning',
    icon: RotateCcw,
    keeps: ['World folders', 'Plugin and mod files', 'Backups'],
    deletes: ['server.properties, ops.json, whitelist.json, banned-*.json', 'bukkit.yml, spigot.yml, paper-global.yml, paper-world-defaults.yml', 'The /config folder and stored server properties (reset to defaults)'],
    note: 'Server properties such as MOTD, slots and online mode reset. The server stops during the reset.',
  },
  {
    mode: 'world',
    title: 'Reset world',
    subtitle: 'Delete all worlds so the server generates a fresh one.',
    tone: 'danger',
    icon: Globe2,
    keeps: ['Configuration and server.properties', 'Plugins and mods', 'Backups'],
    deletes: ['The world folder named in server.properties', 'The nether (world_nether) and end (world_the_end) folders'],
    note: 'All builds, terrain, inventories and player progress in the world are permanently deleted unless you keep a backup.',
  },
  {
    mode: 'full',
    title: 'Full reinstall',
    subtitle: 'Start from a clean server while keeping the server identity and backups.',
    tone: 'danger',
    icon: Trash2,
    keeps: ['Backups', 'Server identity, resources and primary allocation', 'Network, Playit tunnel and custom domain records'],
    deletes: ['World folders', 'All configuration (server.properties, /config, plugin configs)', 'All plugins and mods', 'Server software binaries'],
    note: 'This is destructive. A safety backup is strongly recommended before continuing.',
  },
]

export function ReinstallSection({ server, onUpdated }: { server: Server; onUpdated: () => Promise<void> | void }) {
  const toast = useToast()
  const [selected, setSelected] = useState<(typeof ACTIONS)[number] | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const [backup, setBackup] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [operationId, setOperationId] = useState<string | null>(null)

  const open = (action: (typeof ACTIONS)[number]) => {
    if (submitting) return
    setSelected(action)
    setAcknowledged(false)
    setBackup(true)
  }

  const apply = async () => {
    if (!selected || submitting || !acknowledged) return
    setSubmitting(true)
    try {
      const res: any = await api(`/servers/${server.id}/reinstall`, {
        method: 'POST',
        body: { mode: selected.mode, confirm: true, backup },
      })
      setSelected(null)
      setOperationId(res.operationId)
      toast.success('Reinstall started', `${selected.title} is running on the node. Follow the progress below.`)
    } catch (cause) {
      toast.error('Could not start reinstall', cause instanceof Error ? cause.message : 'Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-5">
      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="section-title">Reinstall &amp; reset</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
              Choose exactly what to reset. Every action explains what is kept and what is deleted, asks for explicit confirmation, and offers a backup before the node starts.
            </p>
          </div>
          <Chip tone="warning">Destructive actions require confirmation</Chip>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          {ACTIONS.map((action) => {
            const Icon = action.icon
            return (
              <article key={action.mode} className={cn('flex flex-col rounded-[var(--radius-card)] border bg-card/70 p-4', action.tone === 'danger' ? 'border-danger/25' : action.tone === 'warning' ? 'border-warning/25' : 'border-border')}>
                <div className="flex items-start gap-3">
                  <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] border', action.tone === 'danger' ? 'border-danger/25 bg-danger/10 text-danger' : action.tone === 'warning' ? 'border-warning/25 bg-warning/10 text-warning' : 'border-border bg-secondary/40 text-primary')}>
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-foreground">{action.title}</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">{action.subtitle}</p>
                  </div>
                </div>
                <div className="mt-3.5 grid gap-2 text-[11px] sm:grid-cols-2">
                  <div className="rounded-lg border border-success/20 bg-success/5 p-2.5">
                    <p className="mb-1 font-semibold text-success">Keeps</p>
                    <ul className="space-y-0.5 text-muted-foreground">
                      {action.keeps.map((item) => <li key={item}>• {item}</li>)}
                    </ul>
                  </div>
                  <div className="rounded-lg border border-danger/20 bg-danger/5 p-2.5">
                    <p className="mb-1 font-semibold text-danger">Deletes / replaces</p>
                    <ul className="space-y-0.5 text-muted-foreground">
                      {action.deletes.map((item) => <li key={item}>• {item}</li>)}
                    </ul>
                  </div>
                </div>
                <p className="mt-3 flex-1 text-[11px] leading-relaxed text-muted-foreground">{action.note}</p>
                <div className="mt-3 flex justify-end">
                  <Button variant={action.tone === 'danger' ? 'danger' : 'secondary'} size="sm" onClick={() => open(action)}>
                    {action.mode === 'software' ? 'Reinstall software' : action.title}
                  </Button>
                </div>
              </article>
            )
          })}
        </div>
      </section>

      {operationId ? (
        <OperationProgress
          serverId={server.id}
          operationId={operationId}
          title="Reinstall progress"
          onFinished={async (op) => {
            await onUpdated()
            if (op.status === 'succeeded') toast.success('Reinstall complete', 'The server files were rebuilt on the node. Start the server to load the fresh files.')
            else toast.error('Reinstall failed', op.error ?? 'Check the operation log.')
          }}
        />
      ) : null}

      <Modal
        open={Boolean(selected)}
        onClose={() => (!submitting ? setSelected(null) : undefined)}
        title={selected?.title}
        description="Confirm exactly what will happen on the node."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSelected(null)} disabled={submitting}>Cancel</Button>
            <Button variant={selected?.tone === 'danger' ? 'danger' : 'primary'} onClick={() => void apply()} disabled={!acknowledged || submitting} loading={submitting}>
              {selected?.mode === 'software' ? 'Reinstall software' : selected ? `Confirm ${selected.title.toLowerCase()}` : 'Confirm'}
            </Button>
          </>
        }
      >
        {selected ? (
          <div className="space-y-3 text-sm">
            <div className="flex items-start gap-2 rounded-lg border border-danger/25 bg-danger/10 p-3 text-xs text-danger">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{selected.note}</span>
            </div>
            <div className="grid gap-2 text-xs">
              <div className="rounded-lg border border-success/20 bg-success/5 p-3">
                <p className="font-semibold text-success">Kept</p>
                <ul className="mt-1 list-inside list-disc space-y-0.5 text-muted-foreground">{selected.keeps.map((item) => <li key={item}>{item}</li>)}</ul>
              </div>
              <div className="rounded-lg border border-danger/20 bg-danger/5 p-3">
                <p className="font-semibold text-danger">Deleted / replaced</p>
                <ul className="mt-1 list-inside list-disc space-y-0.5 text-muted-foreground">{selected.deletes.map((item) => <li key={item}>{item}</li>)}</ul>
              </div>
            </div>
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-secondary/25 p-3 text-xs">
              <input type="checkbox" checked={backup} onChange={(event) => setBackup(event.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" />
              <span className="flex items-start gap-1.5"><Archive className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" /> Create a safety backup before this operation. The operation stops if the backup fails.</span>
            </label>
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-secondary/25 p-3 text-xs">
              <input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" />
              <span className="flex items-start gap-1.5"><ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden="true" /> I understand what this action keeps and deletes, and I want to run it now.</span>
            </label>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
