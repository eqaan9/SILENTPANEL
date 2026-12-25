import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { STATUS_META, type NodeStatus, type ServerStatus } from '@/types'

const TONE_CLASS = {
  success: 'chip-success',
  muted: '',
  warning: 'chip-warning',
  danger: 'chip-danger',
} as const

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: ServerStatus | NodeStatus
  label?: string
  className?: string
}) {
  const meta = STATUS_META[status]
  const live = status === 'running' || status === 'online' || status === 'starting' || status === 'reconnecting'
  return (
    <span className={cn('chip', TONE_CLASS[meta.tone], meta.tone === 'muted' && 'text-muted-foreground', className)}>
      <span className="status-dot" data-live={live} aria-hidden="true" />
      {label ?? meta.label}
    </span>
  )
}

export type ChipTone = 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'warm'

const CHIP_TONE: Record<ChipTone, string> = {
  default: '',
  primary: 'chip-primary',
  success: 'chip-success',
  warning: 'chip-warning',
  danger: 'chip-danger',
  warm: 'chip-warm',
}

export function Chip({
  children,
  tone = 'default',
  icon,
  className,
}: {
  children: ReactNode
  tone?: ChipTone
  icon?: ReactNode
  className?: string
}) {
  return (
    <span className={cn('chip', CHIP_TONE[tone], className)}>
      {icon ? <span className="[&_svg]:size-3">{icon}</span> : null}
      {children}
    </span>
  )
}

