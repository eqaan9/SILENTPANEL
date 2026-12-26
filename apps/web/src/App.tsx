import { Suspense, lazy, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { AppShell } from '@/components/layout/AppShell'
import { Particles } from '@/components/layout/Particles'
import { resolveBreadcrumbs } from '@/app/breadcrumbs'
const AuthPage = lazy(() => import('@/features/auth/AuthPage').then((m) => ({ default: m.AuthPage })))
const AdminVerifyPage = lazy(() => import('@/features/auth/AdminVerifyPage').then((m) => ({ default: m.AdminVerifyPage })))
const DashboardPage = lazy(() => import('@/features/user-dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const ServersPage = lazy(() => import('@/features/servers/ServersPage').then((m) => ({ default: m.ServersPage })))
const ServerPage = lazy(() => import('@/features/servers/ServerPage').then((m) => ({ default: m.ServerPage })))
const AccountSettingsPage = lazy(() => import('@/features/settings/AccountSettingsPage').then((m) => ({ default: m.AccountSettingsPage })))
const AdminOverviewPage = lazy(() => import('@/features/admin/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage })))
const AdminServersPage = lazy(() => import('@/features/admin/AdminServersPage').then((m) => ({ default: m.AdminServersPage })))
const AdminServerDetailPage = lazy(() => import('@/features/admin/AdminServerDetailPage').then((m) => ({ default: m.AdminServerDetailPage })))
const AdminSettingsPage = lazy(() => import('@/features/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage })))
const AdminThemesPage = lazy(() => import('@/features/admin/AdminThemesPage').then((m) => ({ default: m.AdminThemesPage })))
const NodesPage = lazy(() => import('@/features/nodes/NodesPage').then((m) => ({ default: m.NodesPage })))
const NodeDetailPage = lazy(() => import('@/features/nodes/NodeDetailPage').then((m) => ({ default: m.NodeDetailPage })))
const NodeInstallPage = lazy(() => import('@/features/nodes/NodeInstallPage').then((m) => ({ default: m.NodeInstallPage })))
const NodeAllocationsPage = lazy(() => import('@/features/nodes/NodeAllocationsPage').then((m) => ({ default: m.NodeAllocationsPage })))
const UsersPage = lazy(() => import('@/features/users/UsersPage').then((m) => ({ default: m.UsersPage })))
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
    // Scroll to top only on actual route changes, never on background data updates.
  }, [location.pathname])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [location.pathname])

  return null
}

function AppFrame() {
  const { effectiveReducedMotion } = useTheme()
  return (
    <MotionConfig reducedMotion={effectiveReducedMotion ? 'always' : 'never'}>
      <div className="app-atmosphere" aria-hidden="true" />
      <Particles />
      <DocumentTitle />
      <Suspense fallback={<Booting />}>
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
          <Route path="/admin/themes" element={<AdminThemesPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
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
