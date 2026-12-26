import { useEffect, useMemo, type ComponentType } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ChevronLeft,
  ChevronsLeft,
  LayoutDashboard,
  Network,
  Palette,
  Server,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react'
import { Brand } from '@/components/layout/Brand'
import { useAuth } from '@/store/AuthProvider'
import { useData } from '@/store/DataProvider'
import { useTheme } from '@/store/ThemeProvider'
import { cn } from '@/lib/utils'

export interface SidebarProps {
  workspace: 'user' | 'admin'
  collapsed: boolean
  onToggleCollapse: () => void
  mobileOpen: boolean
  onCloseMobile: () => void
}

interface NavDefinition {
  to: string
  label: string
  icon: ComponentType<{ className?: string }>
  end?: boolean
  count?: number
}

function SidebarBody({
  workspace,
  collapsed,
  items,
  onNavigate,
  onToggleCollapse,
  mobile,
  onCloseMobile,
}: {
  workspace: 'user' | 'admin'
  collapsed: boolean
  items: NavDefinition[]
  onNavigate?: () => void
  onToggleCollapse?: () => void
  mobile?: boolean
  onCloseMobile?: () => void
}) {
  const { pathname } = useLocation()
  const isAdmin = workspace === 'admin'
  const iconOnly = collapsed && !mobile

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className={cn(
          'flex h-[68px] shrink-0 items-center gap-3 px-4',
          iconOnly && 'justify-center px-0',
          isAdmin && 'h-[64px]',
        )}
      >
        <Link
          to={isAdmin ? '/admin' : '/dashboard'}
          className="flex min-w-0 items-center rounded-lg focus-visible:outline-offset-4"
          aria-label={isAdmin ? 'SILENTPANEL admin workspace' : 'SILENTPANEL dashboard'}
          onClick={onNavigate}
        >
          <Brand size={isAdmin ? 'sm' : 'md'} tone="nav" showText={!iconOnly} />
        </Link>
        {mobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            className="ml-auto inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            aria-label="Close navigation"
          >
            <X className="size-4.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {isAdmin ? (
        <div className={cn('px-3 pb-2', iconOnly && 'px-2')}>
          <div
            className={cn(
              'flex items-center gap-2.5 rounded-xl border border-warning/25 bg-warning/10 px-2.5 py-2 text-warning',
              iconOnly && 'justify-center px-0 py-2',
            )}
            title={iconOnly ? 'Admin workspace — infrastructure control' : undefined}
          >
            <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
            {!iconOnly ? (
              <div className="min-w-0">
                <p className="text-xs font-semibold leading-tight">Admin workspace</p>
                <p className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-warning/75">
                  Infrastructure control
                </p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-2" aria-label="Primary navigation">
        {!iconOnly ? (
          <p className="mono-label px-3 pb-2 pt-2 text-[10px]">{isAdmin ? 'Administration' : 'Workspace'}</p>
        ) : (
          <div className="mx-auto mb-3 mt-2 h-px w-7 bg-border" aria-hidden="true" />
        )}
        <ul className="space-y-1">
          {items.map((item) => {
            const active = item.end
              ? pathname === item.to
              : pathname === item.to || pathname.startsWith(`${item.to}/`)
            const Icon = item.icon
            return (
              <li key={item.to}>
                <Link
                  to={item.to}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  aria-label={iconOnly ? item.label : undefined}
                  title={iconOnly ? item.label : undefined}
                  data-active={active}
                  className={cn('nav-item', iconOnly && 'justify-center px-0')}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span className={cn('flex-1 truncate', iconOnly && 'sr-only')}>{item.label}</span>
                  {!iconOnly && item.count !== undefined ? (
                    <span
                      className={cn(
                        'rounded-md px-1.5 py-0.5 font-mono text-[10px] leading-none',
                        active ? 'bg-primary/15 text-primary' : 'bg-secondary text-muted-foreground',
                      )}
                    >
                      {item.count}
                    </span>
                  ) : null}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      <div className="shrink-0 border-t border-[var(--sidebar-border)] p-3">
        {onToggleCollapse ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            className={cn(
              'flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground',
              iconOnly && 'justify-center px-0',
            )}
            aria-label={iconOnly ? 'Expand sidebar' : 'Collapse sidebar'}
            title={iconOnly ? 'Expand sidebar' : undefined}
          >
            {iconOnly ? (
              <ChevronsLeft className="size-4 rotate-180" aria-hidden="true" />
            ) : (
              <>
                <ChevronsLeft className="size-4" aria-hidden="true" />
                <span>Collapse sidebar</span>
              </>
            )}
          </button>
        ) : null}
      </div>
    </div>
  )
}

export function Sidebar({ workspace, collapsed, onToggleCollapse, mobileOpen, onCloseMobile }: SidebarProps) {
  const { data } = useData()
  const { user } = useAuth()
  const { effectiveReducedMotion } = useTheme()

  const items = useMemo<NavDefinition[]>(() => {
    if (workspace === 'admin') {
      return [
        { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
        { to: '/admin/servers', label: 'Servers', icon: Server, count: data.servers.length },
        { to: '/admin/nodes', label: 'Nodes', icon: Network, count: data.nodes.length },
        { to: '/admin/users', label: 'Users', icon: Users, count: data.users.length },
        { to: '/admin/settings', label: 'Settings', icon: Settings },
        { to: '/admin/themes', label: 'Themes', icon: Palette },
      ]
    }
    const mine = data.servers.filter((server) => server.ownerId === user?.id)
    return [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/servers', label: 'My Servers', icon: Server, count: mine.length },
      { to: '/settings', label: 'Account settings', icon: UserCog },
    ]
  }, [workspace, data.servers, data.nodes.length, data.users.length, user?.id])

  useEffect(() => {
    if (!mobileOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseMobile()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      document.removeEventListener('keydown', onKey)
    }
  }, [mobileOpen, onCloseMobile])

  return (
    <>
      <aside
        className="app-sidebar desktop-sidebar sticky top-0 hidden h-dvh shrink-0 flex-col border-r transition-[width] duration-300 md:flex"
        style={{ width: collapsed ? 78 : 258 }}
      >
        <SidebarBody
          workspace={workspace}
          collapsed={collapsed}
          items={items}
          onToggleCollapse={onToggleCollapse}
        />
      </aside>

      <AnimatePresence>
        {mobileOpen ? (
          <motion.div
            className="fixed inset-0 z-[70] md:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: effectiveReducedMotion ? 0 : 0.18 }}
          >
            <div
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              onClick={onCloseMobile}
              aria-hidden="true"
            />
            <motion.aside
              className="app-sidebar absolute inset-y-0 left-0 flex w-[282px] max-w-[86vw] flex-col border-r shadow-2xl"
              data-mobile="true"
              role="dialog"
              aria-modal="true"
              aria-label="Navigation"
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{
                duration: effectiveReducedMotion ? 0 : 0.26,
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              <SidebarBody
                workspace={workspace}
                collapsed={false}
                items={items}
                onNavigate={onCloseMobile}
                mobile
                onCloseMobile={onCloseMobile}
              />
            </motion.aside>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  )
}
