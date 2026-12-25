import { Fragment } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Info,
  LogOut,
  Menu as MenuIcon,
  Settings,
  ShieldCheck,
  UserCog,
  XCircle,
} from 'lucide-react'
import { Avatar, Chip } from '@/components/ui/badges-reexport'
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '@/components/ui/menu'
import { resolveBreadcrumbs } from '@/app/breadcrumbs'
import { useAuth } from '@/store/AuthProvider'
import { useData } from '@/store/DataProvider'
import { useToast } from '@/store/ToastProvider'
import { cn, formatDateTime, timeAgo } from '@/lib/utils'
import type { NotificationItem } from '@/types'

const NOTIFICATION_ICON = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: XCircle,
} as const

const NOTIFICATION_TONE = {
  info: 'text-info',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
} as const

function NotificationsMenu() {
  const { data, api } = useData()
  const toast = useToast()
  const unread = data.notifications.filter((item) => !item.read).length

  const markAll = async (close: () => void) => {
    await api.markAllNotificationsRead()
    close()
    toast.success('All caught up', 'Notifications marked as read.')
  }

  return (
    <Menu
      align="end"
      width={372}
      label="Notifications"
      trigger={(props) => (
        <button
          type="button"
          {...props}
          className="relative inline-flex size-10 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        >
          <Bell className="size-[18px]" aria-hidden="true" />
          {unread > 0 ? (
            <span className="absolute right-1.5 top-1.5 flex min-w-[16px] items-center justify-center rounded-full bg-primary px-1 font-mono text-[9px] font-bold leading-4 text-primary-foreground">
              {unread}
            </span>
          ) : null}
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between px-2.5 pb-2 pt-2">
            <div>
              <p className="text-sm font-semibold text-popover-foreground">Notifications</p>
              <p className="text-[11px] text-muted-foreground">
                {unread > 0 ? `${unread} unread` : 'You are all caught up'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void markAll(close)}
              disabled={unread === 0}
              className="rounded-md px-2 py-1 text-[11px] font-medium text-primary transition-colors hover:bg-primary/10 disabled:pointer-events-none disabled:opacity-40"
            >
              Mark all read
            </button>
          </div>
          <div className="-mx-1 max-h-[360px] overflow-y-auto px-1">
            {data.notifications.length === 0 ? (
              <div className="px-3 py-8 text-center text-sm text-muted-foreground">
                No notifications yet.
              </div>
            ) : (
              data.notifications.map((notification: NotificationItem) => {
                const Icon = NOTIFICATION_ICON[notification.tone]
                return (
                  <button
                    key={notification.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      if (!notification.read) void api.markNotificationRead(notification.id)
                    }}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-secondary/60',
                      !notification.read && 'bg-secondary/35',
                    )}
                  >
                    <span className={cn('mt-0.5 shrink-0', NOTIFICATION_TONE[notification.tone])}>
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start gap-2">
                        <span className="flex-1 text-[13px] font-medium leading-snug text-popover-foreground">
                          {notification.title}
                        </span>
                        {!notification.read ? (
                          <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                        {notification.body}
                      </span>
                      <span
                        className="mt-1 block font-mono text-[10px] uppercase tracking-wider text-muted-foreground/80"
                        title={formatDateTime(notification.createdAt)}
                      >
                        {timeAgo(notification.createdAt)}
                      </span>
                    </span>
                  </button>
                )
              })
            )}
          </div>
          <div className="mt-1 border-t border-border px-2.5 pb-1 pt-2">
            <p className="text-[10.5px] leading-relaxed text-muted-foreground">
              Notifications come from live panel activity and alerts.
            </p>
          </div>
        </div>
      )}
    </Menu>
  )
}

function AccountMenu({ workspace }: { workspace: 'user' | 'admin' }) {
  const { user, isAdmin, logout } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()

  if (!user) return null

  return (
    <Menu
      align="end"
      width={272}
      label="Account menu"
      trigger={(props) => (
        <button
          type="button"
          {...props}
          className="flex items-center gap-2 rounded-xl border border-border bg-secondary/40 py-1.5 pl-1.5 pr-2.5 text-left transition-colors hover:border-border-strong hover:bg-secondary"
          aria-label="Account menu"
        >
          <Avatar
            name={user.username}
            tone={isAdmin ? 'warning' : 'primary'}
            className="size-7 rounded-lg text-[11px]"
          />
          <span className="hidden min-w-0 sm:block">
            <span className="block max-w-[110px] truncate text-[13px] font-medium leading-tight text-foreground">
              {user.username}
            </span>
            <span className="block font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
              {isAdmin ? 'Administrator' : 'Member'}
            </span>
          </span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      )}
    >
      {(close) => (
        <>
          <div className="flex items-center gap-2.5 px-2.5 pb-2 pt-2">
            <Avatar name={user.username} tone={isAdmin ? 'warning' : 'primary'} className="size-9 text-xs" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-popover-foreground">{user.username}</p>
              <p className="truncate text-[11px] text-muted-foreground">{user.email}</p>
            </div>
          </div>
          <div className="px-1.5 pb-1.5">
            <Chip tone={isAdmin ? 'warm' : 'default'} className="h-5">
              {isAdmin ? 'Administrator account' : 'Standard member'}
            </Chip>
          </div>
          <MenuSeparator />
          {workspace === 'user' ? (
            <>
              <MenuLabel>Workspace</MenuLabel>
              <MenuItem
                icon={<UserCog />}
                onClick={() => {
                  close()
                  navigate('/settings')
                }}
              >
                Account settings
              </MenuItem>
              {isAdmin ? (
                <MenuItem
                  icon={<ShieldCheck />}
                  onClick={() => {
                    close()
                    navigate('/admin/verify')
                  }}
                >
                  Admin Workspace
                </MenuItem>
              ) : null}
            </>
          ) : (
            <>
              <MenuLabel>Admin session</MenuLabel>
              <MenuItem
                icon={<ArrowLeft />}
                onClick={() => {
                  close()
                  navigate('/dashboard')
                  toast.info('Back to your user dashboard', 'Admin workspace is locked again.')
                }}
              >
                Back to user dashboard
              </MenuItem>
              <MenuItem
                icon={<Settings />}
                onClick={() => {
                  close()
                  navigate('/admin/settings')
                }}
              >
                Panel settings
              </MenuItem>
            </>
          )}
          <MenuSeparator />
          <MenuItem
            icon={<LogOut />}
            danger
            onClick={() => {
              close()
              logout()
              navigate('/auth')
            }}
          >
            Sign out
          </MenuItem>
        </>
      )}
    </Menu>
  )
}

export function Topbar({
  workspace,
  onOpenMobile,
}: {
  workspace: 'user' | 'admin'
  onOpenMobile: () => void
}) {
  const location = useLocation()
  const { data } = useData()
  const { title, crumbs } = resolveBreadcrumbs(location.pathname, location.search, data, workspace)

  return (
    <header className="topbar-surface sticky top-0 z-30">
      <div className="topbar-inner flex h-[68px] items-center gap-2.5 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onOpenMobile}
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground md:hidden"
          aria-label="Open navigation"
        >
          <MenuIcon className="size-5" aria-hidden="true" />
        </button>

        <div className="min-w-0 flex-1">
          <nav
            aria-label="Breadcrumb"
            className="hidden items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground sm:flex"
          >
            {crumbs.map((crumb, index) => (
              <Fragment key={`${crumb.label}-${index}`}>
                {index > 0 ? (
                  <ChevronRight className="size-3 shrink-0 opacity-55" aria-hidden="true" />
                ) : null}
                {crumb.to ? (
                  <Link to={crumb.to} className="rounded transition-colors hover:text-foreground">
                    {crumb.label}
                  </Link>
                ) : (
                  <span className={cn(index === crumbs.length - 1 && 'text-foreground/80')}>{crumb.label}</span>
                )}
              </Fragment>
            ))}
          </nav>
          <h1 className="truncate text-[15px] font-semibold tracking-tight text-foreground sm:mt-0.5 sm:text-base">
            {title}
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {workspace === 'admin' ? (
            <Chip tone="warm" icon={<ShieldCheck />} className="hidden lg:inline-flex">
              Admin mode
            </Chip>
          ) : null}
          <NotificationsMenu />
          <AccountMenu workspace={workspace} />
        </div>
      </div>
    </header>
  )
}
