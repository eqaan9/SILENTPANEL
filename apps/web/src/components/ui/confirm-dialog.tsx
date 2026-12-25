import { useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, Info, Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Button } from '@/components/ui/button'
import { useToast } from '@/store/ToastProvider'
import { cn } from '@/lib/utils'

interface ConfirmDialogProps {
  open: boolean
  onClose: () => void
  onConfirm: () => Promise<void> | void
  title: string
  description?: ReactNode
  children?: ReactNode
  confirmLabel?: string
  busyLabel?: string
  cancelLabel?: string
  tone?: 'danger' | 'warning' | 'primary'
  icon?: ReactNode
  confirmDisabled?: boolean
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  children,
  confirmLabel = 'Delete',
  busyLabel = 'Working…',
  cancelLabel = 'Cancel',
  tone = 'danger',
  icon,
  confirmDisabled,
}: ConfirmDialogProps) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setBusy(false)
      setError(null)
    }
  }, [open])

  const handleConfirm = async () => {
    setBusy(true)
    setError(null)
    try {
      await onConfirm()
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Something went wrong. Please try again.'
      setError(message)
      toast.error('Action could not be completed', message)
    } finally {
      setBusy(false)
    }
  }

  const Icon = tone === 'danger' ? AlertTriangle : Info
  const iconTone =
    tone === 'danger'
      ? 'bg-danger/12 text-danger border-danger/25'
      : tone === 'warning'
        ? 'bg-warning/12 text-warning border-warning/25'
        : 'bg-primary/12 text-primary border-primary/25'

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose()
      }}
      size="sm"
      showClose={false}
      bodyClassName="px-5 pb-2 pt-5 sm:px-6 sm:pt-6"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy} data-autofocus="true">
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            onClick={handleConfirm}
            loading={busy}
            disabled={confirmDisabled}
          >
            {busy ? busyLabel : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-3.5">
        <div className={cn('mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl border', iconTone)}>
          {icon ?? <Icon className="size-5" aria-hidden="true" />}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold tracking-tight text-foreground">{title}</h2>
          {description ? (
            <div className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</div>
          ) : null}
        </div>
      </div>
      {children ? <div className="mt-4 space-y-3">{children}</div> : null}
      {error ? (
        <p
          className="mt-4 rounded-lg border border-danger/25 bg-danger/10 px-3 py-2 text-sm text-danger"
          role="alert"
        >
          {error}
        </p>
      ) : null}
      {busy ? (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          {busyLabel}
        </p>
      ) : null}
    </Modal>
  )
}
