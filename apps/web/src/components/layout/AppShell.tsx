import { useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import { Sidebar } from '@/components/layout/Sidebar'
import { Topbar } from '@/components/layout/Topbar'
import { useData } from '@/store/DataProvider'

const SIDEBAR_KEY = 'silentpanel.sidebar.collapsed'

export function AppShell({ workspace, children }: { workspace: 'user' | 'admin'; children: ReactNode }) {
  const location = useLocation()
  const { data } = useData()
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_KEY) === '1'
    } catch {
      return false
    }
  })
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_KEY, collapsed ? '1' : '0')
    } catch {
      // Best-effort preference persistence.
    }
  }, [collapsed])

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname, location.search])

  return (
    <div data-workspace={workspace} className="relative z-10 flex min-h-dvh">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
      >
        Skip to content
      </a>
      {workspace === 'admin' ? (
        <div
          className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[2px] bg-gradient-to-r from-warning/90 via-warning/35 to-transparent"
          aria-hidden="true"
        />
      ) : null}
      <Sidebar
        workspace={workspace}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((value) => !value)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar workspace={workspace} onOpenMobile={() => setMobileOpen(true)} />
        <main
          id="main-content"
          className="mx-auto w-full max-w-[var(--content-max)] flex-1 px-4 pb-16 pt-6 sm:px-6 lg:px-8 lg:pt-7"
        >
          {data.settings.maintenanceBannerEnabled ? (
            <div
              role="status"
              className="mb-6 flex items-start gap-3 rounded-[var(--radius-control)] border border-warning/30 bg-warning/10 px-4 py-3 text-warning"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p className="text-sm leading-relaxed">
                <span className="font-semibold">Maintenance notice</span>{' '}
                <span className="text-warning/85">{data.settings.maintenanceBannerText}</span>
              </p>
            </div>
          ) : null}
          <div key={location.pathname} className="page-enter">
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
