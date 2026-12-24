'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { useTheme, ThemePrefs } from './ThemeProvider';
import Logo from './Logo';

interface NavItem { label: string; href: string; icon?: string }
interface NavGroup { title: string; items: NavItem[] }

export const ADMIN_GROUPS: NavGroup[] = [
  { title: 'Overview', items: [
    { label: 'Dashboard', href: '/admin', icon: '▦' },
    { label: 'Activity', href: '/admin/activity', icon: '≋' },
    { label: 'System Health', href: '/admin/health', icon: '♥' },
  ]},
  { title: 'Infrastructure', items: [
    { label: 'Nodes', href: '/admin/nodes', icon: '▤' },
    { label: 'Locations', href: '/admin/locations', icon: '⌖' },
    { label: 'Allocations', href: '/admin/allocations', icon: '⇄' },
    { label: 'Node Monitoring', href: '/admin/monitoring', icon: '◔' },
    { label: 'Network', href: '/admin/network', icon: '⌁' },
    { label: 'Tunnels', href: '/admin/tunnels', icon: '⇌' },
  ]},
  { title: 'Server Management', items: [
    { label: 'All Servers', href: '/admin/servers', icon: '▣' },
    { label: 'Create Server', href: '/admin/servers/new', icon: '+' },
    { label: 'Templates', href: '/admin/templates', icon: '▧' },
    { label: 'Eggs', href: '/admin/eggs', icon: '◈' },
    { label: 'Migration', href: '/admin/migration', icon: '⇢' },
  ]},
  { title: 'Users & Access', items: [
    { label: 'Users', href: '/admin/users', icon: '◉' },
    { label: 'Roles', href: '/admin/roles', icon: '⚿' },
    { label: 'Subusers', href: '/admin/subusers', icon: '◎' },
    { label: 'Invitations', href: '/admin/invitations', icon: '✉' },
    { label: 'Audit Logs', href: '/admin/audit-logs', icon: '☰' },
  ]},
  { title: 'Network & Domains', items: [
    { label: 'Domains', href: '/admin/domains', icon: '◍' },
    { label: 'DNS Records', href: '/admin/dns', icon: '⋄' },
    { label: 'Cloudflare', href: '/admin/cloudflare', icon: '☁' },
    { label: 'Reverse Proxy', href: '/admin/reverse-proxy', icon: '⇆' },
    { label: 'SSL', href: '/admin/ssl', icon: '⚷' },
  ]},
  { title: 'Platform', items: [
    { label: 'Marketplace', href: '/admin/marketplace', icon: '⌂' },
    { label: 'Plugins', href: '/admin/plugins', icon: '❖' },
    { label: 'Themes', href: '/admin/themes', icon: '◐' },
    { label: 'Backups', href: '/admin/backups', icon: '⛁' },
    { label: 'Schedules', href: '/admin/schedules', icon: '⏱' },
  ]},
  { title: 'System', items: [
    { label: 'General Settings', href: '/admin/settings', icon: '⚙' },
    { label: 'Database', href: '/admin/database', icon: '⛃' },
    { label: 'Storage', href: '/admin/storage', icon: '▥' },
    { label: 'API', href: '/admin/api', icon: '⌘' },
    { label: 'AI', href: '/admin/ai', icon: '✦' },
    { label: 'Email', href: '/admin/email', icon: '✉' },
    { label: 'Auth', href: '/admin/auth', icon: '⚿' },
    { label: 'Logs', href: '/admin/logs', icon: '☰' },
    { label: 'Maintenance', href: '/admin/maintenance', icon: '⚒' },
  ]},
];

export const PLAYER_NAV: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: '▦' },
  { label: 'My Servers', href: '/servers', icon: '▣' },
  { label: 'Create Server', href: '/servers/new', icon: '+' },
  { label: 'Marketplace', href: '/marketplace', icon: '⌂' },
  { label: 'Themes', href: '/themes', icon: '◐' },
  { label: 'AI Assistant', href: '/ai', icon: '✦' },
  { label: 'Account', href: '/account', icon: '◉' },
];

export function useRequireAuth(admin = false) {
  const { token, user, loading, isAdmin, refresh } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (loading) return;
    if (!token || !user) router.replace('/login');
    else if (admin && !isAdmin) router.replace('/dashboard');
  }, [loading, token, user, admin, isAdmin, router]);
  return { token, user, loading, isAdmin, refresh };
}

function ThemeQuick() {
  const { prefs, setPrefs } = useTheme();
  return (
    <div className="flex items-center gap-1">
      <button title={prefs.swordCursor ? 'Sword cursor: on' : 'Sword cursor: off'} onClick={() => setPrefs({ swordCursor: !prefs.swordCursor })} className={`px-2 py-1.5 rounded-lg border text-xs ${prefs.swordCursor ? 'border-primary text-accent bg-primary/15' : 'border-border text-muted'}`}>⚔</button>
      <button title={prefs.particles ? 'Particles: on' : 'Particles: off'} onClick={() => setPrefs({ particles: !prefs.particles })} className={`px-2 py-1.5 rounded-lg border text-xs ${prefs.particles ? 'border-primary text-accent bg-primary/15' : 'border-border text-muted'}`}>✦</button>
    </div>
  );
}

export default function AppShell({ children, variant = 'player' }: { children: React.ReactNode; variant?: 'admin' | 'player' }) {
  const path = usePathname();
  const router = useRouter();
  const { user, logout, loading } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => { setOpen(false); }, [path]);

  const isAdmin = variant === 'admin';
  const groups = isAdmin ? ADMIN_GROUPS : [{ title: 'Player', items: PLAYER_NAV }];
  const active = (href: string) => (href === '/admin' || href === '/dashboard' || href === '/servers') ? path === href : path === href || path.startsWith(`${href}/`);

  return (
    <div className="sp-env min-h-screen flex">
      {open && <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-30 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed lg:sticky top-0 z-40 h-screen w-[248px] shrink-0 border-r border-border/70 bg-[color-mix(in_srgb,var(--surface)_70%,#05030a)] backdrop-blur-xl flex flex-col transition-transform ${open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className="px-4 py-4 border-b border-border/60 flex items-center justify-between">
          <Link href={isAdmin ? '/admin' : '/dashboard'}><Logo /></Link>
          {isAdmin && <span className="sp-badge sp-badge-primary">Admin</span>}
        </div>
        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4">
          {groups.map((g) => (
            <div key={g.title}>
              <div className="px-3 mb-1.5 text-[10px] font-extrabold tracking-[0.18em] uppercase text-muted/65">{g.title}</div>
              <div className="space-y-0.5">
                {g.items.map((item) => (
                  <Link key={item.href} href={item.href} className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] transition-all ${active(item.href) ? 'bg-gradient-to-r from-primary/35 to-primary/10 text-white font-semibold border border-primary/35 shadow-[0_8px_24px_-16px_var(--primary)]' : 'text-muted hover:text-foreground hover:bg-surface2/70 border border-transparent'}`}>
                    <span className={`w-5 h-5 grid place-items-center rounded-md text-[11px] ${active(item.href) ? 'bg-primary/40 text-white' : 'bg-surface2/80 text-muted group-hover:text-foreground'}`}>{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="p-3 border-t border-border/60 space-y-2">
          {user && (
            <div className="flex items-center gap-2.5 px-2 py-2 rounded-xl bg-surface2/60 border border-border/60">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-fuchsia-700 grid place-items-center text-xs font-extrabold uppercase text-white">{user.username.slice(0, 2)}</div>
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{user.username}</div>
                <div className="text-[10px] text-muted truncate capitalize">{user.role}</div>
              </div>
            </div>
          )}
          {isAdmin && <Link href="/dashboard" className="sp-btn sp-btn-ghost w-full text-xs">Exit admin</Link>}
          <button onClick={() => { logout(); router.push('/login'); }} className="sp-btn sp-btn-ghost w-full text-xs">Sign out</button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 border-b border-border/60 bg-[color-mix(in_srgb,var(--background)_72%,transparent)] backdrop-blur-xl flex items-center gap-3 px-4 lg:px-6">
          <button className="lg:hidden sp-btn sp-btn-ghost px-2 py-1.5" onClick={() => setOpen(true)} aria-label="Open menu">☰</button>
          <div className="lg:hidden"><Logo compact /></div>
          <div className="hidden sm:flex items-center gap-2 text-xs text-muted">
            <span className="w-1.5 h-1.5 rounded-full bg-success inline-block shadow-[0_0_10px_var(--success)]" />
            <span className="font-semibold">{isAdmin ? 'Administration' : 'Player Panel'}</span>
          </div>
          <div className="flex-1" />
          {loading ? <span className="text-xs text-muted">Loading…</span> : user && (
            <div className="flex items-center gap-2">
              <ThemeQuick />
              <Link href="/account" className="hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-border/80 bg-surface2/50 text-xs">
                <span className="w-5 h-5 rounded-md bg-gradient-to-br from-primary to-fuchsia-700 grid place-items-center text-[10px] font-bold uppercase text-white">{user.username.slice(0, 1)}</span>
                <span className="max-w-[120px] truncate">{user.username}</span>
                <span className="text-muted capitalize">{user.role}</span>
              </Link>
            </div>
          )}
        </header>
        <main className="flex-1 p-4 sm:p-6 max-w-[1520px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
