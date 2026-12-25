import { useRef, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface TabItem {
  id: string
  label: string
  icon?: ReactNode
  count?: number
  disabled?: boolean
}

interface TabsProps {
  tabs: TabItem[]
  value: string
  onChange: (id: string) => void
  ariaLabel: string
  variant?: 'underline' | 'pill'
  className?: string
}

export function Tabs({ tabs, value, onChange, ariaLabel, variant = 'underline', className }: TabsProps) {
  const listRef = useRef<HTMLDivElement>(null)

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
    const enabled = tabs.filter((tab) => !tab.disabled)
    if (enabled.length === 0) return
    event.preventDefault()
    const currentIndex = enabled.findIndex((tab) => tab.id === value)
    let nextIndex = currentIndex
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % enabled.length
    if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + enabled.length) % enabled.length
    if (event.key === 'Home') nextIndex = 0
    if (event.key === 'End') nextIndex = enabled.length - 1
    const next = enabled[nextIndex]
    onChange(next.id)
    const button = listRef.current?.querySelector<HTMLButtonElement>(`#tab-${CSS.escape(next.id)}`)
    button?.focus()
  }

  if (variant === 'pill') {
    return (
      <div
        ref={listRef}
        role="tablist"
        aria-label={ariaLabel}
        onKeyDown={onKeyDown}
        className={cn(
          'inline-flex max-w-full flex-wrap items-center gap-1 rounded-[calc(var(--radius-control)+4px)] border border-border bg-muted/60 p-1',
          className,
        )}
      >
        {tabs.map((tab) => {
          const active = tab.id === value
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={active}
              aria-controls={`panel-${tab.id}`}
              tabIndex={active ? 0 : -1}
              disabled={tab.disabled}
              onClick={() => onChange(tab.id)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-[var(--radius-control)] px-3 py-1.5 text-[13px] font-medium transition-colors',
                active
                  ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                  : 'text-muted-foreground hover:text-foreground',
                tab.disabled && 'cursor-not-allowed opacity-50',
              )}
            >
              {tab.icon ? <span className="[&_svg]:size-3.5">{tab.icon}</span> : null}
              {tab.label}
              {tab.count !== undefined ? (
                <span className="ml-0.5 rounded-full bg-secondary px-1.5 font-mono text-[10px] text-muted-foreground">
                  {tab.count}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn('flex items-center gap-1 overflow-x-auto border-b border-border', className)}
    >
      {tabs.map((tab) => {
        const active = tab.id === value
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={active}
            aria-controls={`panel-${tab.id}`}
            tabIndex={active ? 0 : -1}
            disabled={tab.disabled}
            onClick={() => onChange(tab.id)}
            className={cn(
              'relative -mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors first:pl-0.5',
              active
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
              tab.disabled && 'cursor-not-allowed opacity-50',
            )}
          >
            {tab.icon ? (
              <span className={cn('[&_svg]:size-4', active ? 'text-primary' : 'text-muted-foreground')}>{tab.icon}</span>
            ) : null}
            {tab.label}
            {tab.count !== undefined ? (
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none',
                  active ? 'bg-primary/14 text-primary' : 'bg-secondary text-muted-foreground',
                )}
              >
                {tab.count}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
