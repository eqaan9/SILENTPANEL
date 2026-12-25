import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefCallback,
} from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

interface TriggerProps {
  ref: RefCallback<HTMLButtonElement>
  onClick: () => void
  'aria-haspopup': 'menu'
  'aria-expanded': boolean
}

interface MenuProps {
  trigger: (props: TriggerProps) => ReactNode
  children: (close: () => void) => ReactNode
  align?: 'start' | 'end'
  width?: number
  label?: string
}

export function Menu({ trigger, children, align = 'end', width = 248, label }: MenuProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const [style, setStyle] = useState<CSSProperties>({})

  const setTriggerRef = useCallback<RefCallback<HTMLButtonElement>>((node) => {
    triggerRef.current = node
  }, [])

  const close = useCallback(() => {
    setOpen(false)
    triggerRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    if (!open) return
    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect) {
      const top = Math.min(rect.bottom + 8, window.innerHeight - 80)
      const styleNext: CSSProperties = {
        position: 'fixed',
        top,
        width,
        maxHeight: Math.max(200, Math.min(440, window.innerHeight - top - 12)),
        overflowY: 'auto',
      }
      if (align === 'end') {
        styleNext.right = Math.max(8, window.innerWidth - rect.right)
      } else {
        styleNext.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
      }
      setStyle(styleNext)
    }

    const focusTimer = window.setTimeout(() => {
      menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus({ preventScroll: true })
    }, 30)

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
      }
    }
    const onViewportChange = () => setOpen(false)

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('scroll', onViewportChange, true)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onViewportChange)
      window.removeEventListener('scroll', onViewportChange, true)
    }
  }, [open, align, width, close])

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [],
    )
    if (items.length === 0) return
    event.preventDefault()
    const index = items.indexOf(document.activeElement as HTMLElement)
    let next = index
    if (event.key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % items.length
    if (event.key === 'ArrowUp') next = index <= 0 ? items.length - 1 : index - 1
    if (event.key === 'Home') next = 0
    if (event.key === 'End') next = items.length - 1
    items[next]?.focus()
  }

  return (
    <>
      {trigger({
        ref: setTriggerRef,
        onClick: () => setOpen((value) => !value),
        'aria-haspopup': 'menu',
        'aria-expanded': open,
      })}
      {open
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label={label}
              className="menu-surface"
              style={style}
              onKeyDown={onMenuKeyDown}
              onClick={(event) => {
                const target = event.target as HTMLElement
                if (target.closest('[role="menuitem"]')) setOpen(false)
              }}
            >
              {children(close)}
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

interface MenuItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: ReactNode
  danger?: boolean
  hint?: string
}

export function MenuItem({ icon, danger, hint, className, children, ...props }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      data-danger={danger ? 'true' : undefined}
      className={cn('menu-item', className)}
      {...props}
    >
      {icon ? <span className="shrink-0 [&_svg]:size-4">{icon}</span> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint ? <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">{hint}</span> : null}
    </button>
  )
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-2.5 pb-1 pt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{children}</div>
}

export function MenuSeparator() {
  return <div className="-mx-1 my-1 h-px bg-border" role="separator" />
}
