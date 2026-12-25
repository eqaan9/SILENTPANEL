import { cn } from '@/lib/utils'

export function Progress({
  value,
  max = 100,
  className,
  tone = 'primary',
  label,
}: {
  value: number
  max?: number
  className?: string
  tone?: 'primary' | 'warning' | 'danger' | 'success'
  label?: string
}) {
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0
  const toneStyle =
    tone === 'warning'
      ? { background: 'linear-gradient(90deg, color-mix(in srgb, var(--warning) 70%, transparent), var(--warning))' }
      : tone === 'danger'
        ? { background: 'linear-gradient(90deg, color-mix(in srgb, var(--danger) 70%, transparent), var(--danger))' }
        : tone === 'success'
          ? { background: 'linear-gradient(90deg, color-mix(in srgb, var(--success) 70%, transparent), var(--success))' }
          : undefined
  return (
    <div
      className={cn('progress-track', className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.round(value)}
      aria-label={label}
    >
      <div className="progress-fill" style={{ width: `${percent}%`, ...toneStyle }} />
    </div>
  )
}

export function usageTone(percent: number): 'primary' | 'warning' | 'danger' {
  if (percent >= 88) return 'danger'
  if (percent >= 70) return 'warning'
  return 'primary'
}
