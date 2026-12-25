import type { PanelData } from '@/types'

export interface Crumb {
  label: string
  to?: string
}

export interface BreadcrumbState {
  title: string
  crumbs: Crumb[]
}

export function resolveBreadcrumbs(
  pathname: string,
  search: string,
  data: PanelData,
  workspace: 'user' | 'admin',
): BreadcrumbState {
  const segments = pathname.split('/').filter(Boolean)
  const params = new URLSearchParams(search)

  if (workspace === 'admin') {
    if (segments[1] === 'servers' && segments[2]) {
      const server = data.servers.find((item) => item.id === segments[2])
      return {
        title: server?.name ?? 'Server details',
        crumbs: [{ label: 'Servers', to: '/admin/servers' }, { label: server?.name ?? 'Server details' }],
      }
    }
    if (segments[1] === 'nodes' && segments[2]) {
      const node = data.nodes.find((item) => item.id === segments[2])
      const isInstall = segments[3] === 'install'
      const isAllocations = segments[3] === 'allocations'
      return {
        title: isInstall ? `Install ${node?.name ?? 'node'}` : isAllocations ? `Allocations · ${node?.name ?? 'node'}` : node?.name ?? 'Node details',
        crumbs: [{ label: 'Nodes', to: '/admin/nodes' }, { label: node?.name ?? 'Node details', to: isInstall || isAllocations ? `/admin/nodes/${segments[2]}` : undefined }, ...(isInstall ? [{ label: 'Install' }] : []), ...(isAllocations ? [{ label: 'Allocations' }] : [])],
      }
    }
    if (segments[1] === 'servers') {
      return { title: 'Servers', crumbs: [{ label: 'Admin workspace', to: '/admin' }, { label: 'Servers' }] }
    }
    if (segments[1] === 'nodes') {
      const isLocations = params.get('tab') === 'locations'
      return {
        title: isLocations ? 'Locations' : 'Nodes',
        crumbs: [{ label: 'Admin workspace', to: '/admin' }, { label: isLocations ? 'Locations' : 'Nodes' }],
      }
    }
    if (segments[1] === 'users') {
      return { title: 'Users', crumbs: [{ label: 'Admin workspace', to: '/admin' }, { label: 'Users' }] }
    }
    if (segments[1] === 'settings') {
      return { title: 'Panel settings', crumbs: [{ label: 'Admin workspace', to: '/admin' }, { label: 'Settings' }] }
    }
    return { title: 'Overview', crumbs: [{ label: 'Admin workspace' }, { label: 'Overview' }] }
  }

  if (segments[0] === 'servers' && segments[1]) {
    const server = data.servers.find((item) => item.id === segments[1])
    return {
      title: server?.name ?? 'Server',
      crumbs: [{ label: 'My Servers', to: '/servers' }, { label: server?.name ?? 'Server' }],
    }
  }
  if (segments[0] === 'servers') {
    return { title: 'My Servers', crumbs: [{ label: 'Workspace' }, { label: 'My Servers' }] }
  }
  if (segments[0] === 'settings') {
    return { title: 'Account settings', crumbs: [{ label: 'Workspace' }, { label: 'Account settings' }] }
  }
  return { title: 'Dashboard', crumbs: [{ label: 'Workspace' }, { label: 'Dashboard' }] }
}
