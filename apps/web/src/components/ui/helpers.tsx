import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Check, Copy, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/store/ToastProvider'
import { cn, copyText, initials } from '@/lib/utils'

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  compact = false,
}: {
  icon: ReactNode
  title: string
  description?: string
  action?: ReactNode
  className?: string
  compact?: boolean
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-[var(--radius-card)] border border-dashed border-border-strong/70 bg-secondary/20 px-6 text-center',
        compact ? 'py-8' : 'py-14',
        className,
      )}
    >
      <div className="mb-4 flex size-12 items-center justify-center rounded-2xl border border-border bg-card text-primary shadow-sm [&_svg]:size-5">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      {description ? (
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>
      ) : null}
      {action ? <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
    </div>
  )
}

export function Avatar({
  name,
  className,
  tone = 'primary',
}: {
  name: string
  className?: string
  tone?: 'primary' | 'warning' | 'neutral'
}) {
  return (
    <span
      className={cn(
        'inline-flex size-9 shrink-0 select-none items-center justify-center rounded-xl border text-xs font-semibold tracking-wide',
        tone === 'primary' && 'border-primary/25 bg-primary/12 text-primary',
        tone === 'warning' && 'border-warning/30 bg-warning/12 text-warning',
        tone === 'neutral' && 'border-border bg-secondary text-secondary-foreground',
        className,
      )}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  )
}

export function CopyButton({
  value,
  label = 'Copy',
  toastTitle = 'Copied to clipboard',
  className,
  size = 'sm',
  showLabel = false,
  variant = 'ghost',
  stopPropagation = true,
}: {
  value: string
  label?: string
  toastTitle?: string
  className?: string
  size?: 'sm' | 'md'
  showLabel?: boolean
  variant?: 'ghost' | 'secondary' | 'outline'
  stopPropagation?: boolean
}) {
  const toast = useToast()
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current)
    }
  }, [])

  const handleCopy = async (event: MouseEvent) => {
    if (stopPropagation) event.stopPropagation()
    try {
      await copyText(value)
      setCopied(true)
      toast.success(toastTitle, value)
      if (timer.current) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 1600)
    } catch {
      toast.error('Could not copy', 'Your browser blocked clipboard access.')
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      size="sm"
      iconOnly={!showLabel}
      onClick={handleCopy}
      className={className}
      aria-label={copied ? 'Copied' : label}
      title={copied ? 'Copied' : label}
    >
      {copied ? <Check className="size-3.5 text-success" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
      {showLabel ? <span>{copied ? 'Copied' : label}</span> : null}
    </Button>
  )
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  ariaLabel,
  className,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  ariaLabel: string
  className?: string
}) {
  return (
    <Input
      type="search"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel}
      leadingIcon={<Search />}
      className={cn('pr-10', className)}
      trailing={
        value ? (
          <button
            type="button"
            onClick={() => onChange('')}
            className="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            aria-label="Clear search"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        ) : null
      }
    />
  )
}

interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: ReactNode
  title?: string
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  className,
  fullWidth = false,
}: {
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  size?: 'sm' | 'md'
  className?: string
  fullWidth?: boolean
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center gap-0.5 rounded-[calc(var(--radius-control)+3px)] border border-border bg-muted/70 p-0.5',
        fullWidth && 'flex w-full',
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={option.title ?? option.label}
            title={option.title}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-control)] font-medium transition-all duration-150',
              size === 'sm' ? 'h-7 px-2.5 text-[11px]' : 'h-8 px-3 text-xs',
              fullWidth && 'flex-1',
              active
                ? 'bg-card text-foreground shadow-sm ring-1 ring-border-strong/70'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {option.icon ? <span className="[&_svg]:size-3.5">{option.icon}</span> : null}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

export function InlineSpinner({ className }: { className?: string }) {
  return (
    <span
      className={cn('inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent', className)}
      aria-hidden="true"
    />
  )
}

export function LiveClock({ className }: { className?: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <span className={className}>
      {new Date(now).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })}
    </span>
  )
}
