import { useEffect, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { AppShell } from '@/components/layout/AppShell'
import { Particles } from '@/components/layout/Particles'
import { resolveBreadcrumbs } from '@/app/breadcrumbs'
import { AuthPage } from '@/features/auth/AuthPage'
import { AdminVerifyPage } from '@/features/auth/AdminVerifyPage'
import { DashboardPage } from '@/features/user-dashboard/DashboardPage'
import { ServersPage } from '@/features/servers/ServersPage'
import { ServerPage } from '@/features/servers/ServerPage'
import { AccountSettingsPage } from '@/features/settings/AccountSettingsPage'
import { AdminOverviewPage } from '@/features/admin/AdminOverviewPage'
import { AdminServersPage } from '@/features/admin/AdminServersPage'
import { AdminServerDetailPage } from '@/features/admin/AdminServerDetailPage'
import { AdminSettingsPage } from '@/features/admin/AdminSettingsPage'
import { NodesPage } from '@/features/nodes/NodesPage'
import { NodeDetailPage } from '@/features/nodes/NodeDetailPage'
import { NodeInstallPage } from '@/features/nodes/NodeInstallPage'
import { NodeAllocationsPage } from '@/features/nodes/NodeAllocationsPage'
import { UsersPage } from '@/features/users/UsersPage'
import { DataProvider, useData } from '@/store/DataProvider'
import { ToastProvider } from '@/store/ToastProvider'
import { ThemeProvider, useTheme } from '@/store/ThemeProvider'
import { AuthProvider, useAuth } from '@/store/AuthProvider'

function Booting() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
      <div className="flex flex-col items-center gap-3">
        <span className="brand-mark inline-flex size-11 items-center justify-center rounded-[14px] bg-primary text-primary-foreground">
          <svg viewBox="0 0 24 24" fill="none" className="size-6" aria-hidden="true">
            <path d="M6.5 6.5h7.7a2.6 2.6 0 0 1 0 5.2h-4.4a2.6 2.6 0 0 0 0 5.2h7.7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="17.4" cy="16.9" r="1.45" fill="currentColor" />
          </svg>
        </span>
        <p className="text-sm text-muted-foreground">Loading SILENTPANEL…</p>
      </div>
    </div>
  )
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { isAuthenticated, booting } = useAuth()
  if (booting) return <Booting />
  if (!isAuthenticated) return <Navigate to="/auth" replace />
  return <>{children}</>
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const { isAuthenticated, isAdmin, adminVerified, booting } = useAuth()
  if (booting) return <Booting />
  if (!isAuthenticated) return <Navigate to="/auth" replace />
  if (!isAdmin) return <Navigate to="/dashboard" replace />
  if (!adminVerified) return <Navigate to="/admin/verify" replace />
  return <>{children}</>
}

function UserLayout() {
  const { adminVerified, exitAdminWorkspace } = useAuth()

  // Admin access locks again as soon as the administrator returns to the user workspace.
  useEffect(() => {
    if (adminVerified) exitAdminWorkspace()
  }, [adminVerified, exitAdminWorkspace])

  return (
    <RequireAuth>
      <AppShell workspace="user">
        <Outlet />
      </AppShell>
    </RequireAuth>
  )
}

function AdminLayout() {
  return (
    <RequireAdmin>
      <AppShell workspace="admin">
        <Outlet />
      </AppShell>
    </RequireAdmin>
  )
}

function RootRedirect() {
  const { isAuthenticated, booting } = useAuth()
  if (booting) return <Booting />
  return <Navigate to={isAuthenticated ? '/dashboard' : '/auth'} replace />
}

function AuthRoute() {
  const { isAuthenticated, booting } = useAuth()
  if (booting) return <Booting />
  if (isAuthenticated) return <Navigate to="/dashboard" replace />
  return <AuthPage />
}

function VerifyRoute() {
  return (
    <RequireAuth>
      <AdminVerifyPage />
    </RequireAuth>
  )
}

function DocumentTitle() {
  const location = useLocation()
  const { data } = useData()

  useEffect(() => {
    const workspace = location.pathname.startsWith('/admin') ? 'admin' : 'user'
    let page = 'Hosting console'
    if (location.pathname === '/auth') page = 'Sign in'
    else if (location.pathname === '/admin/verify') page = 'Verify admin access'
    else {
      page = resolveBreadcrumbs(location.pathname, location.search, data, workspace).title
    }
    document.title = `${data.settings.panelName.toUpperCase()} — ${page}`
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [location.pathname, location.search, data])

  return null
}

function AppFrame() {
  const { effectiveReducedMotion } = useTheme()
  return (
    <MotionConfig reducedMotion={effectiveReducedMotion ? 'always' : 'never'}>
      <div className="app-atmosphere" aria-hidden="true" />
      <Particles />
      <DocumentTitle />
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/auth" element={<AuthRoute />} />
        <Route path="/admin/verify" element={<VerifyRoute />} />

        <Route element={<UserLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/servers" element={<ServersPage />} />
          <Route path="/servers/:serverId" element={<ServerPage />} />
          <Route path="/settings" element={<AccountSettingsPage />} />
        </Route>

        <Route element={<AdminLayout />}>
          <Route path="/admin" element={<AdminOverviewPage />} />
          <Route path="/admin/servers" element={<AdminServersPage />} />
          <Route path="/admin/servers/:serverId" element={<AdminServerDetailPage />} />
          <Route path="/admin/nodes" element={<NodesPage />} />
          <Route path="/admin/nodes/:nodeId" element={<NodeDetailPage />} />
          <Route path="/admin/nodes/:nodeId/install" element={<NodeInstallPage />} />
          <Route path="/admin/nodes/:nodeId/allocations" element={<NodeAllocationsPage />} />
          <Route path="/admin/users" element={<UsersPage />} />
          <Route path="/admin/settings" element={<AdminSettingsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </MotionConfig>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <DataProvider>
            <ThemeProvider>
              <AppFrame />
            </ThemeProvider>
          </DataProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
