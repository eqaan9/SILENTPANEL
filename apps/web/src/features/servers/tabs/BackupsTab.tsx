import { useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import {
  Archive,
  Clock,
  Download,
  HardDrive,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  WifiOff,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Field, Input } from '@/components/ui/input'
import { EmptyState } from '@/components/ui/helpers'
import { Chip } from '@/components/ui/badges-reexport'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { formatDateTime, formatSizeMb, timeAgo } from '@/lib/utils'
import type { Backup, Server } from '@/types'

const STATUS_TONE: Record<Backup['status'], 'success' | 'warning' | 'danger'> = {
  completed: 'success',
  creating: 'warning',
  failed: 'danger',
}

const STATUS_LABEL: Record<Backup['status'], string> = {
  completed: 'Completed',
  creating: 'Creating',
  failed: 'Failed',
}

export function BackupsTab({ server }: { server: Server }) {
  const { api, refreshServer } = useData()
  const toast = useToast()
  const nameId = useId()
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [nameError, setNameError] = useState<string | undefined>()
  const [creating, setCreating] = useState(false)
  const [restoreTarget, setRestoreTarget] = useState<Backup | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Backup | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)

  const backups = useMemo(
    () => [...server.backups].sort((a, b) => b.createdAt - a.createdAt),
    [server.backups],
  )
  const totalMb = backups.filter((b) => b.status === 'completed').reduce((sum, b) => sum + b.sizeMb, 0)
  const hasCreating = backups.some((b) => b.status === 'creating')

  useEffect(() => {
    if (!hasCreating) return
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshServer(server.id)
    }, 3000)
    return () => window.clearInterval(timer)
  }, [hasCreating, refreshServer, server.id])

  const openCreate = () => {
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '')
    setName(`${server.name} ${stamp}`)
    setNameError(undefined)
    setCreateOpen(true)
  }

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (creating) return
    const trimmed = name.trim()
    if (trimmed.length < 2 || trimmed.length > 80) {
      setNameError('Use a name between 2 and 80 characters.')
      return
    }
    setCreating(true)
    try {
      await api.createBackup(server.id, trimmed)
      toast.success('Backup started', 'The node agent is archiving the server files.')
      setCreateOpen(false)
      await refreshServer(server.id)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The backup could not be created.'
      setNameError(message)
      toast.error('Backup failed', message)
    } finally {
      setCreating(false)
    }
  }

  const handleRestore = async () => {
    if (!restoreTarget || busyId) return
    const target = restoreTarget
    setBusyId(target.id)
    try {
      await api.restoreBackup(server.id, target.id)
      toast.success('Backup restored', `${target.name} was extracted into the server files.`)
      setRestoreTarget(null)
      await refreshServer(server.id)
    } catch (cause) {
      toast.error('Restore failed', cause instanceof Error ? cause.message : 'The backup could not be restored.')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget || busyId) return
    const target = deleteTarget
    setBusyId(target.id)
    try {
      await api.deleteBackup(server.id, target.id)
      toast.success('Backup deleted', `${target.name} was removed.`)
      setDeleteTarget(null)
      await refreshServer(server.id)
    } catch (cause) {
      toast.error('Delete failed', cause instanceof Error ? cause.message : 'The backup could not be deleted.')
    } finally {
      setBusyId(null)
    }
  }

  const handleDownload = async (backup: Backup) => {
    if (downloadingId) return
    setDownloadingId(backup.id)
    try {
      await api.downloadBackup(server.id, backup.id, backup.name)
    } catch (cause) {
      toast.error('Download failed', cause instanceof Error ? cause.message : 'The backup could not be downloaded.')
    } finally {
      setDownloadingId(null)
    }
  }

  return (
    <div className="space-y-5" role="tabpanel" id="panel-backups" aria-labelledby="tab-backups">
      <section className="panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/50 text-primary">
              <Archive className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="section-title">Server backups</h2>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
                Backups archive the server directory on the node. They contain the world files, configuration and installed
                add-ons. Store sizes are reported by the node after the archive finishes.
              </p>
            </div>
          </div>
          <Button variant="primary" onClick={openCreate}>
            <Plus className="size-4" aria-hidden="true" />
            Create backup
          </Button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3.5">
            <p className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
              <Archive className="size-3" aria-hidden="true" /> Backups
            </p>
            <p className="mt-1 text-lg font-semibold text-foreground">{backups.length}</p>
          </div>
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3.5">
            <p className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
              <HardDrive className="size-3" aria-hidden="true" /> Stored size
            </p>
            <p className="mt-1 text-lg font-semibold text-foreground">{formatSizeMb(totalMb)}</p>
          </div>
          <div className="rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3.5">
            <p className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted-foreground">
              <Clock className="size-3" aria-hidden="true" /> Latest
            </p>
            <p className="mt-1 text-sm font-semibold text-foreground">
              {backups[0] ? timeAgo(backups[0].createdAt) : 'No backups yet'}
            </p>
          </div>
        </div>
      </section>

      {backups.length === 0 ? (
        <div className="panel p-6">
          <EmptyState
            icon={<Archive />}
            title="No backups yet"
            description="Create a backup before updating the server or installing large add-ons. The agent archives the server files on the node."
            action={
              <Button variant="primary" onClick={openCreate}>
                <Plus className="size-4" aria-hidden="true" />
                Create backup
              </Button>
            }
            className="border-0 bg-transparent py-4"
          />
        </div>
      ) : (
        <div className="grid gap-3">
          {backups.map((backup) => (
            <article
              key={backup.id}
              className="panel flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary/40 text-primary">
                  {backup.status === 'creating' ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Archive className="size-4" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-semibold text-foreground">{backup.name}</p>
                    <Chip tone={STATUS_TONE[backup.status]} className="h-5">
                      {STATUS_LABEL[backup.status]}
                    </Chip>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatDateTime(backup.createdAt)} · {backup.status === 'completed' ? formatSizeMb(backup.sizeMb) : backup.status === 'creating' ? 'Archiving on the node…' : 'Archive failed'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleDownload(backup)}
                  loading={downloadingId === backup.id}
                  disabled={backup.status !== 'completed'}
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  Download
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setRestoreTarget(backup)}
                  disabled={backup.status !== 'completed' || busyId !== null}
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Restore
                </Button>
                <Button
                  variant="danger-ghost"
                  size="sm"
                  onClick={() => setDeleteTarget(backup)}
                  loading={busyId === backup.id}
                  disabled={busyId !== null}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  Delete
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <p className="flex items-start gap-2 text-[11.5px] leading-relaxed text-muted-foreground">
        <WifiOff className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        Backups run on the node agent. If the node is offline, creation and restore fail with an error instead of a false success.
      </p>

      <Modal
        open={createOpen}
        onClose={() => (!creating ? setCreateOpen(false) : undefined)}
        title="Create a backup"
        description="Give this snapshot a clear name so you can find it later."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={creating}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="create-backup-form" loading={creating}>
              <Archive className="size-4" aria-hidden="true" />
              Start backup
            </Button>
          </>
        }
      >
        <form id="create-backup-form" onSubmit={handleCreate} className="space-y-4">
          <Field label="Backup name" htmlFor={nameId} error={nameError} required>
            <Input
              id={nameId}
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setNameError(undefined)
              }}
              placeholder={`${server.name} before update`}
              invalid={Boolean(nameError)}
              disabled={creating}
              autoFocus
            />
          </Field>
          <p className="rounded-[var(--radius-control)] border border-border bg-secondary/25 p-3 text-xs leading-relaxed text-muted-foreground">
            The server does not need to stop for a backup, but a quiet server produces a more consistent archive. Large worlds take longer.
          </p>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(restoreTarget)}
        onClose={() => (!busyId ? setRestoreTarget(null) : undefined)}
        onConfirm={() => void handleRestore()}
        title="Restore this backup?"
        description={`Restoring ${restoreTarget?.name ?? 'this backup'} extracts its files over the live server directory.`}
        confirmLabel={busyId ? 'Restoring…' : 'Restore backup'}
        tone="danger"
      >
        <ul className="list-inside list-disc space-y-1">
          <li>Files that changed after {restoreTarget ? formatDateTime(restoreTarget.createdAt) : 'the backup'} are overwritten.</li>
          <li>New files created after the backup are not removed automatically.</li>
          <li>Restart the server after the restore finishes so it loads the restored world and configuration.</li>
        </ul>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => (!busyId ? setDeleteTarget(null) : undefined)}
        onConfirm={() => void handleDelete()}
        title="Delete this backup?"
        description={`${deleteTarget?.name ?? 'This backup'} will be removed from the node. This cannot be undone.`}
        confirmLabel={busyId ? 'Deleting…' : 'Delete backup'}
        tone="danger"
      >
        <p>The server files are not changed. Only the stored archive is deleted.</p>
      </ConfirmDialog>
    </div>
  )
}
