import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Server,
  HardDrive,
  Network,
  Palette,
  LayoutDashboard,
  Terminal,
  Shield,
  Users,
  Cloud,
  Database,
  ArrowRight,
  LogOut,
} from 'lucide-react';
import { AdminRoute, ServerInstance, ThemeId } from '../types/panel';
import { THEME_PRESETS } from '../data/seedData';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  servers: ServerInstance[];
  onNavigateAdmin: (route: AdminRoute) => void;
  onOpenServer: (serverId: string) => void;
  onSelectTheme: (theme: ThemeId) => void;
  onOpenAuth: () => void;
}

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  action: () => void;
}

export function CommandPalette({
  open,
  onClose,
  servers,
  onNavigateAdmin,
  onOpenServer,
  onSelectTheme,
  onOpenAuth,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const items = useMemo<PaletteItem[]>(() => {
    const adminItems: PaletteItem[] = [
      { id: 'a-dash', group: 'Admin Panel', label: 'Dashboard Overview', icon: <LayoutDashboard className="w-4 h-4" />, action: () => onNavigateAdmin('dashboard') },
      { id: 'a-nodes', group: 'Admin Panel', label: 'Nodes Management', icon: <HardDrive className="w-4 h-4" />, action: () => onNavigateAdmin('nodes') },
      { id: 'a-alloc', group: 'Admin Panel', label: 'Allocations & Ports', icon: <Network className="w-4 h-4" />, action: () => onNavigateAdmin('allocations') },
      { id: 'a-srv', group: 'Admin Panel', label: 'All Servers', icon: <Server className="w-4 h-4" />, action: () => onNavigateAdmin('servers') },
      { id: 'a-create', group: 'Admin Panel', label: 'Create New Server Wizard', icon: <Server className="w-4 h-4" />, action: () => onNavigateAdmin('create-server') },
      { id: 'a-users', group: 'Admin Panel', label: 'Users & Permissions', icon: <Users className="w-4 h-4" />, action: () => onNavigateAdmin('users') },
      { id: 'a-cf', group: 'Admin Panel', label: 'Cloudflare & Tunnels', icon: <Cloud className="w-4 h-4" />, action: () => onNavigateAdmin('cloudflare') },
      { id: 'a-bk', group: 'Admin Panel', label: 'Backups & Archives', icon: <Database className="w-4 h-4" />, action: () => onNavigateAdmin('backups') },
      { id: 'a-themes', group: 'Admin Panel', label: 'Themes & Customization', icon: <Palette className="w-4 h-4" />, action: () => onNavigateAdmin('themes') },
      { id: 'a-sec', group: 'Admin Panel', label: 'Audit Logs', icon: <Shield className="w-4 h-4" />, action: () => onNavigateAdmin('audit-logs') },
      { id: 'a-auth', group: 'Account', label: 'Preview Login & Registration Screen', icon: <LogOut className="w-4 h-4" />, action: onOpenAuth },
    ];

    const serverItems: PaletteItem[] = servers.map((s) => ({
      id: `s-${s.id}`,
      group: 'Player Server Console',
      label: s.name,
      hint: `${s.software} ${s.version} · ${s.address}:${s.port}`,
      icon: <Terminal className="w-4 h-4" />,
      action: () => onOpenServer(s.id),
    }));

    const themeItems: PaletteItem[] = THEME_PRESETS.map((t) => ({
      id: `t-${t.id}`,
      group: 'Switch Live Theme',
      label: `${t.name} theme`,
      hint: t.mode === 'light' ? 'Light mode' : 'Dark mode',
      icon: (
        <span
          className="w-3.5 h-3.5 rounded-full border shrink-0"
          style={{ backgroundColor: t.swatches.accent, borderColor: 'var(--sp-border-strong)' }}
        />
      ),
      action: () => onSelectTheme(t.id),
    }));

    return [...serverItems, ...adminItems, ...themeItems];
  }, [servers, onNavigateAdmin, onOpenServer, onSelectTheme, onOpenAuth]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.group.toLowerCase().includes(q) ||
        (i.hint && i.hint.toLowerCase().includes(q))
    );
  }, [items, query]);

  if (!open) return null;

  const groups = Array.from(new Set(filtered.map((i) => i.group)));

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center pt-[12vh] px-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(6px)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl shadow-2xl overflow-hidden sp-enter"
        style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border-strong)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b" style={{ borderColor: 'var(--sp-border)' }}>
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--sp-text-subtle)' }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a server, admin section, or switch theme..."
            className="w-full bg-transparent text-sm focus:outline-none"
            style={{ color: 'var(--sp-text)' }}
          />
          <kbd
            className="text-[11px] font-mono px-1.5 py-0.5 rounded border shrink-0"
            style={{ borderColor: 'var(--sp-border-strong)', color: 'var(--sp-text-subtle)' }}
          >
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-[13px]" style={{ color: 'var(--sp-text-muted)' }}>
              No matching servers, pages, or themes.
            </div>
          ) : (
            groups.map((group) => (
              <div key={group} className="mb-2 last:mb-0">
                <div className="px-2.5 py-1.5 text-[11px] font-medium" style={{ color: 'var(--sp-text-subtle)' }}>
                  {group}
                </div>
                {filtered
                  .filter((i) => i.group === group)
                  .map((item) => (
                    <button
                      key={item.id}
                      onClick={() => {
                        item.action();
                        onClose();
                      }}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left transition-colors hover:bg-[var(--sp-surface-hover)]"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span style={{ color: 'var(--sp-text-muted)' }}>{item.icon}</span>
                        <span className="text-[13px] font-medium truncate" style={{ color: 'var(--sp-text)' }}>
                          {item.label}
                        </span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        {item.hint && (
                          <span className="hidden sm:inline text-xs font-mono" style={{ color: 'var(--sp-text-subtle)' }}>
                            {item.hint}
                          </span>
                        )}
                        <ArrowRight className="w-3.5 h-3.5" style={{ color: 'var(--sp-text-subtle)' }} />
                      </span>
                    </button>
                  ))}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
