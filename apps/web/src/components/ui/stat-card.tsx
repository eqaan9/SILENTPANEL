import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type StatTone = 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'muted'

const TONE_BOX: Record<StatTone, string> = {
  primary: 'border-primary/25 bg-primary/10 text-primary',
  success: 'border-success/25 bg-success/10 text-success',
  warning: 'border-warning/25 bg-warning/10 text-warning',
  danger: 'border-danger/25 bg-danger/10 text-danger',
  info: 'border-info/25 bg-info/10 text-info',
  muted: 'border-border bg-secondary/60 text-muted-foreground',
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'primary',
  footer,
  className,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon: ReactNode
  tone?: StatTone
  footer?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('panel cut-card flex flex-col p-4 sm:p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="mono-label pt-0.5 text-[10.5px]">{label}</p>
        <span
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-xl border [&_svg]:size-4',
            TONE_BOX[tone],
          )}
          aria-hidden="true"
        >
          {icon}
        </span>
      </div>
      <p className="mt-3 text-[1.75rem] font-semibold leading-none tracking-[-0.035em] text-foreground sm:text-[2rem]">
        {value}
      </p>
      {hint ? <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{hint}</p> : null}
      {footer ? <div className="mt-3">{footer}</div> : null}
    </div>
  )
}
