import React, { useState } from 'react';
import {
  LayoutDashboard,
  Activity,
  HeartPulse,
  HardDrive,
  MapPin,
  Network,
  Gauge,
  Router,
  Server,
  PlusSquare,
  Layers,
  Egg,
  ArrowLeftRight,
  Users,
  ShieldCheck,
  UserPlus,
  Mail,
  FileText,
  Globe,
  Compass,
  Cloud,
  Cable,
  Split,
  Lock,
  Store,
  Puzzle,
  Palette,
  Archive,
  Clock,
  Settings,
  Database,
  FolderArchive,
  KeyRound,
  Cpu,
  AtSign,
  Fingerprint,
  Terminal,
  Wrench,
  ChevronDown,
  ChevronRight,
  Search,
  Menu,
  X,
  Plus,
  Gamepad2,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { AdminRoute } from '../types/panel';
import { BrandMark } from './BrandMark';
import { ASSETS } from '../data/seedData';
import { Button } from './ui/Primitives';

interface NavGroup {
  id: string;
  title: string;
  items: { id: AdminRoute; label: string; icon: React.ReactNode }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'overview',
    title: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
      { id: 'activity', label: 'Activity Feed', icon: <Activity className="w-4 h-4" /> },
      { id: 'health', label: 'System Health', icon: <HeartPulse className="w-4 h-4" /> },
    ],
  },
  {
    id: 'infrastructure',
    title: 'Infrastructure',
    items: [
      { id: 'nodes', label: 'Nodes', icon: <HardDrive className="w-4 h-4" /> },
      { id: 'locations', label: 'Locations', icon: <MapPin className="w-4 h-4" /> },
      { id: 'allocations', label: 'Allocations', icon: <Network className="w-4 h-4" /> },
      { id: 'node-monitoring', label: 'Node Monitoring', icon: <Gauge className="w-4 h-4" /> },
      { id: 'network-config', label: 'Network Config', icon: <Router className="w-4 h-4" /> },
    ],
  },
  {
    id: 'servers',
    title: 'Server Management',
    items: [
      { id: 'servers', label: 'All Servers', icon: <Server className="w-4 h-4" /> },
      { id: 'create-server', label: 'Create Server', icon: <PlusSquare className="w-4 h-4" /> },
      { id: 'templates', label: 'Server Templates', icon: <Layers className="w-4 h-4" /> },
      { id: 'eggs', label: 'Eggs & Configs', icon: <Egg className="w-4 h-4" /> },
      { id: 'migration', label: 'Server Migration', icon: <ArrowLeftRight className="w-4 h-4" /> },
    ],
  },
  {
    id: 'users',
    title: 'Users & Access',
    items: [
      { id: 'users', label: 'Users', icon: <Users className="w-4 h-4" /> },
      { id: 'roles', label: 'Roles & Permissions', icon: <ShieldCheck className="w-4 h-4" /> },
      { id: 'subusers', label: 'Subusers', icon: <UserPlus className="w-4 h-4" /> },
      { id: 'invitations', label: 'Invitations', icon: <Mail className="w-4 h-4" /> },
      { id: 'audit-logs', label: 'Audit Logs', icon: <FileText className="w-4 h-4" /> },
    ],
  },
  {
    id: 'network',
    title: 'Network & Domains',
    items: [
      { id: 'domains', label: 'Domains', icon: <Globe className="w-4 h-4" /> },
      { id: 'dns', label: 'DNS Records', icon: <Compass className="w-4 h-4" /> },
      { id: 'cloudflare', label: 'Cloudflare', icon: <Cloud className="w-4 h-4" /> },
      { id: 'tunnels', label: 'Tunnel Management', icon: <Cable className="w-4 h-4" /> },
      { id: 'reverse-proxy', label: 'Reverse Proxy', icon: <Split className="w-4 h-4" /> },
      { id: 'ssl', label: 'SSL Status', icon: <Lock className="w-4 h-4" /> },
    ],
  },
  {
    id: 'platform',
    title: 'Platform',
    items: [
      { id: 'marketplace', label: 'Marketplace', icon: <Store className="w-4 h-4" /> },
      { id: 'plugins', label: 'Plugins', icon: <Puzzle className="w-4 h-4" /> },
      { id: 'themes', label: 'Themes', icon: <Palette className="w-4 h-4" /> },
      { id: 'backups', label: 'Backups', icon: <Archive className="w-4 h-4" /> },
      { id: 'schedules', label: 'Scheduled Tasks', icon: <Clock className="w-4 h-4" /> },
    ],
  },
  {
    id: 'system',
    title: 'System',
    items: [
      { id: 'settings-general', label: 'General Settings', icon: <Settings className="w-4 h-4" /> },
      { id: 'settings-database', label: 'Database', icon: <Database className="w-4 h-4" /> },
      { id: 'settings-storage', label: 'Storage', icon: <FolderArchive className="w-4 h-4" /> },
      { id: 'settings-api', label: 'API & Integrations', icon: <KeyRound className="w-4 h-4" /> },
      { id: 'settings-ai', label: 'AI Configuration', icon: <Cpu className="w-4 h-4" /> },
      { id: 'settings-email', label: 'Email Config', icon: <AtSign className="w-4 h-4" /> },
      { id: 'settings-auth', label: 'Authentication', icon: <Fingerprint className="w-4 h-4" /> },
      { id: 'settings-logs', label: 'Logs', icon: <Terminal className="w-4 h-4" /> },
      { id: 'settings-maintenance', label: 'Maintenance', icon: <Wrench className="w-4 h-4" /> },
    ],
  },
];

function getBreadcrumb(route: AdminRoute): { group: string; label: string } {
  for (const g of NAV_GROUPS) {
    const found = g.items.find((i) => i.id === route);
    if (found) return { group: g.title, label: found.label };
  }
  return { group: 'Overview', label: 'Dashboard' };
}

interface AdminLayoutProps {
  route: AdminRoute;
  onNavigate: (route: AdminRoute) => void;
  onSwitchToPlayer: () => void;
  onOpenCommandPalette: () => void;
  onSignOut: () => void;
  userEmail: string;
  children: React.ReactNode;
}

export function AdminLayout({
  route,
  onNavigate,
  onSwitchToPlayer,
  onOpenCommandPalette,
  onSignOut,
  userEmail,
  children,
}: AdminLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    overview: true,
    infrastructure: true,
    servers: true,
    users: true,
    network: true,
    platform: true,
    system: false,
  });

  const crumb = getBreadcrumb(route);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderNavContent = (isMobile = false) => (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div
        className="h-14 px-4 flex items-center justify-between border-b shrink-0"
        style={{ borderColor: 'var(--sp-border)' }}
      >
        <button
          onClick={() => onNavigate('dashboard')}
          className="focus-visible:outline-none overflow-hidden"
        >
          <BrandMark size={26} showWordmark={!collapsed || isMobile} />
        </button>
        {isMobile ? (
          <button
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-lg hover:bg-[var(--sp-surface-hover)]"
            style={{ color: 'var(--sp-text-muted)' }}
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-1.5 rounded-lg hover:bg-[var(--sp-surface-hover)] transition-colors hidden lg:inline-flex"
            style={{ color: 'var(--sp-text-subtle)' }}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Environment Switch Strip */}
      {(!collapsed || isMobile) && (
        <div className="px-3 pt-3 pb-2 shrink-0">
          <button
            onClick={() => {
              onSwitchToPlayer();
              setMobileOpen(false);
            }}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors hover:brightness-110"
            style={{
              backgroundColor: 'var(--sp-accent-soft)',
              color: 'var(--sp-accent)',
              border: '1px solid color-mix(in srgb, var(--sp-accent) 26%, transparent)',
            }}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Open Player Console</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      )}

      {/* Scrollable Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-2 flex flex-col gap-3">
        {NAV_GROUPS.map((group) => {
          const isOpen = collapsed && !isMobile ? true : openGroups[group.id];
          return (
            <div key={group.id} className="flex flex-col gap-0.5">
              {!collapsed || isMobile ? (
                <button
                  onClick={() => toggleGroup(group.id)}
                  className="flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold tracking-wide transition-colors hover:opacity-100 opacity-85"
                  style={{ color: 'var(--sp-text-subtle)' }}
                >
                  <span>{group.title}</span>
                  {isOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                </button>
              ) : (
                <div className="h-px mx-2 my-1" style={{ backgroundColor: 'var(--sp-border)' }} />
              )}

              {isOpen &&
                group.items.map((item) => {
                  const active = route === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        onNavigate(item.id);
                        setMobileOpen(false);
                      }}
                      title={collapsed && !isMobile ? item.label : undefined}
                      className={`w-full flex items-center gap-2.5 rounded-lg text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
                        collapsed && !isMobile ? 'justify-center p-2' : 'px-2.5 py-1.5'
                      }`}
                      style={{
                        backgroundColor: active ? 'var(--sp-surface-active)' : 'transparent',
                        color: active ? 'var(--sp-text)' : 'var(--sp-text-muted)',
                      }}
                    >
                      <span
                        className="shrink-0"
                        style={{ color: active ? 'var(--sp-accent)' : 'var(--sp-text-subtle)' }}
                      >
                        {item.icon}
                      </span>
                      {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
            </div>
          );
        })}
      </nav>

      {/* Account Footer */}
      <div className="p-3 border-t shrink-0" style={{ borderColor: 'var(--sp-border)' }}>
        <div className={`flex items-center ${collapsed && !isMobile ? 'justify-center' : 'justify-between gap-2'}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={ASSETS.adminAvatar}
              alt="Admin profile"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover shrink-0 border"
              style={{ borderColor: 'var(--sp-border-strong)' }}
            />
            {(!collapsed || isMobile) && (
              <div className="min-w-0">
                <div className="text-[13px] font-medium truncate" style={{ color: 'var(--sp-text)' }}>
                  Aarav Khan
                </div>
                <div className="text-[11px] truncate" style={{ color: 'var(--sp-text-subtle)' }}>
                  {userEmail}
                </div>
              </div>
            )}
          </div>
          {(!collapsed || isMobile) && (
            <button
              onClick={onSignOut}
              title="Preview Login Screen"
              aria-label="Sign out to login screen"
              className="p-1.5 rounded-lg hover:bg-[var(--sp-surface-hover)] shrink-0"
              style={{ color: 'var(--sp-text-subtle)' }}
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex w-full" style={{ backgroundColor: 'var(--sp-bg)' }}>
      {/* Desktop Persistent Sidebar */}
      <aside
        className={`hidden lg:flex flex-col border-r shrink-0 sticky top-0 h-screen transition-all duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[252px]'
        }`}
        style={{ backgroundColor: 'var(--sp-bg-elevated)', borderColor: 'var(--sp-border)' }}
      >
        {renderNavContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          style={{ backgroundColor: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)' }}
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="w-[270px] max-w-[82vw] h-full border-r sp-enter"
            style={{ backgroundColor: 'var(--sp-bg-elevated)', borderColor: 'var(--sp-border)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {renderNavContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on Left, Quick Search + Primary Action on Right */}
        <header
          className="h-14 sticky top-0 z-30 flex items-center justify-between gap-4 px-4 sm:px-6 border-b shrink-0"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--sp-bg) 88%, transparent)',
            backdropFilter: 'blur(12px)',
            borderColor: 'var(--sp-border)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-lg hover:bg-[var(--sp-surface-hover)] shrink-0"
              style={{ color: 'var(--sp-text-muted)' }}
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-[13px] min-w-0 whitespace-nowrap">
              <span className="hidden sm:inline truncate" style={{ color: 'var(--sp-text-subtle)' }}>
                {crumb.group}
              </span>
              <span className="hidden sm:inline" style={{ color: 'var(--sp-text-subtle)' }}>/</span>
              <span className="font-semibold truncate" style={{ color: 'var(--sp-text)' }}>
                {crumb.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={onOpenCommandPalette}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs transition-colors hover:bg-[var(--sp-surface-hover)] whitespace-nowrap shrink-0"
              style={{
                backgroundColor: 'var(--sp-surface)',
                border: '1px solid var(--sp-border)',
                color: 'var(--sp-text-muted)',
              }}
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Search panel...</span>
              <kbd className="hidden md:inline font-mono text-[10px] opacity-70 ml-1">⌘K</kbd>
            </button>
            <Button variant="primary" size="sm" onClick={() => onNavigate('create-server')}>
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New Server</span>
            </Button>
          </div>
        </header>

        {/* Scrollable Workspace Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
