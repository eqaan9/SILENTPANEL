import { useState } from 'react';
import { Search, Download, Check, Trash2, Package } from 'lucide-react';
import { MarketplaceProject, ServerInstance } from '../../types/panel';
import { serversApi } from '../../lib/api';
import { Button, Modal, StatusLabel } from '../ui/Primitives';

interface MarketplaceTabProps {
  server: ServerInstance;
  items: MarketplaceProject[];
  onToggleInstall: (id: string) => void;
  onNotify: (title: string, description?: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}

const CATEGORIES: { id: 'all' | 'installed' | MarketplaceProject['category']; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'plugins', label: 'Plugins' },
  { id: 'mods', label: 'Mods' },
  { id: 'modpacks', label: 'Modpacks' },
  { id: 'software', label: 'Software' },
  { id: 'resourcepacks', label: 'Resource Packs' },
  { id: 'installed', label: 'Installed' },
];

export function MarketplaceTab({ server, items, onToggleInstall, onNotify }: MarketplaceTabProps) {
  const [category, setCategory] = useState<'all' | 'installed' | MarketplaceProject['category']>('all');
  const [search, setSearch] = useState('');
  const [detailItem, setDetailItem] = useState<MarketplaceProject | null>(null);
  const [installingId, setInstallingId] = useState<string | null>(null);

  const filtered = items.filter((item) => {
    const matchCat =
      category === 'all'
        ? true
        : category === 'installed'
          ? item.installed
          : item.category === category;
    const q = search.trim().toLowerCase();
    const matchQ = !q || item.name.toLowerCase().includes(q) || item.summary.toLowerCase().includes(q) || item.author.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  const handleInstall = async (item: MarketplaceProject) => {
    if (item.installed) {
      onToggleInstall(item.id);
      onNotify('Uninstalled', `${item.name} removed from preview list.`, 'info');
      return;
    }
    const type = item.category === 'plugins' ? 'plugin' : item.category === 'mods' ? 'mod' : item.category === 'modpacks' ? 'modpack' : null;
    if (!type) {
      setInstallingId(item.id);
      setTimeout(() => {
        setInstallingId(null);
        onToggleInstall(item.id);
        onNotify('Installed (UI preview)', `${item.name} v${item.version} verified for ${server.software}.`, 'success');
      }, 650);
      return;
    }
    setInstallingId(item.id);
    try {
      await serversApi.marketplaceInstall(server.id, {
        provider: item.provider.toLowerCase(),
        projectId: item.slug,
        type,
        gameVersion: server.version,
        loader: server.software.toLowerCase(),
      });
      setInstallingId(null);
      onToggleInstall(item.id);
      onNotify('Installed', `${item.name} v${item.version} installed on ${server.name}.`, 'success');
    } catch (err: any) {
      setInstallingId(null);
      onNotify('Install failed', err?.message || 'Could not install item.', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-5 sp-enter">
      {/* Header & Compatibility Context */}
      <div className="p-4 rounded-xl sp-glass flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              onClick={() => setCategory(c.id)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
              style={{
                backgroundColor: category === c.id ? 'var(--sp-accent)' : 'var(--sp-bg-elevated)',
                color: category === c.id ? 'var(--sp-accent-fg)' : 'var(--sp-text-muted)',
                border: category === c.id ? '1px solid transparent' : '1px solid var(--sp-border)',
              }}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="relative w-full lg:w-64 shrink-0">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--sp-text-subtle)' }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Modrinth / CurseForge..."
            className="w-full rounded-lg border pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-[var(--sp-accent)]"
            style={{ backgroundColor: 'var(--sp-bg-elevated)', borderColor: 'var(--sp-border)', color: 'var(--sp-text)' }}
          />
        </div>
      </div>

      <div className="text-xs px-1" style={{ color: 'var(--sp-text-subtle)' }}>
        Compatibility target: <span className="font-mono" style={{ color: 'var(--sp-text)' }}>{server.software} {server.version}</span> · Provider catalog displayed in UI preview mode.
      </div>

      {/* Catalog Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((item) => {
          const compatible = item.loaders.includes(server.software);
          const isBusy = installingId === item.id;
          return (
            <div
              key={item.id}
              className="rounded-xl p-5 sp-glass flex flex-col gap-3 transition-colors hover:border-[var(--sp-border-strong)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${item.accentColor} 18%, transparent)`,
                      borderColor: `color-mix(in srgb, ${item.accentColor} 35%, transparent)`,
                      color: item.accentColor,
                    }}
                  >
                    <Package className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <button
                      onClick={() => setDetailItem(item)}
                      className="font-display text-sm font-semibold hover:underline truncate block text-left"
                      style={{ color: 'var(--sp-text)' }}
                    >
                      {item.name}
                    </button>
                    <div className="text-[11px] truncate" style={{ color: 'var(--sp-text-subtle)' }}>
                      by {item.author} · {item.provider}
                    </div>
                  </div>
                </div>
                {item.installed && (
                  <StatusLabel tone="success" text="Installed" />
                )}
              </div>

              <p className="text-xs leading-relaxed flex-1" style={{ color: 'var(--sp-text-muted)' }}>
                {item.summary}
              </p>

              <div className="text-[11px] font-mono flex items-center justify-between gap-2" style={{ color: 'var(--sp-text-subtle)' }}>
                <span>v{item.version} · {item.downloads}</span>
                <span style={{ color: compatible ? 'var(--sp-accent)' : 'var(--sp-warning)' }}>
                  {compatible ? `Fits ${server.software}` : item.loaders[0]}
                </span>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t" style={{ borderColor: 'var(--sp-border)' }}>
                <Button variant="ghost" size="sm" className="flex-1" onClick={() => setDetailItem(item)}>
                  Details
                </Button>
                <Button
                  variant={item.installed ? 'danger' : 'primary'}
                  size="sm"
                  className="flex-1"
                  disabled={isBusy}
                  onClick={() => handleInstall(item)}
                >
                  {isBusy ? (
                    'Installing...'
                  ) : item.installed ? (
                    <>
                      <Trash2 className="w-3.5 h-3.5" /> Remove
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" /> Install
                    </>
                  )}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Details Modal */}
      <Modal
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={detailItem?.name ?? ''}
        subtitle={detailItem ? `${detailItem.provider} · Author: ${detailItem.author} · v${detailItem.version}` : undefined}
        maxWidth="max-w-lg"
        footer={
          detailItem && (
            <>
              <Button variant="ghost" onClick={() => setDetailItem(null)}>Close</Button>
              <Button
                variant={detailItem.installed ? 'danger' : 'primary'}
                onClick={() => {
                  handleInstall(detailItem);
                  setDetailItem(null);
                }}
              >
                {detailItem.installed ? 'Uninstall' : `Install v${detailItem.version}`}
              </Button>
            </>
          )
        }
      >
        {detailItem && (
          <div className="flex flex-col gap-4 text-[13px]">
            <p className="leading-relaxed" style={{ color: 'var(--sp-text-muted)' }}>
              {detailItem.description}
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
                <div style={{ color: 'var(--sp-text-subtle)' }}>Loaders</div>
                <div className="font-mono mt-1" style={{ color: 'var(--sp-text)' }}>{detailItem.loaders.join(', ')}</div>
              </div>
              <div className="p-3 rounded-lg" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
                <div style={{ color: 'var(--sp-text-subtle)' }}>Minecraft Versions</div>
                <div className="font-mono mt-1" style={{ color: 'var(--sp-text)' }}>{detailItem.mcVersions.join(', ')}</div>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--sp-accent)' }}>
              <Check className="w-4 h-4" />
              <span>
                {detailItem.dependencies.length === 0
                  ? 'No extra dependencies required.'
                  : `Requires: ${detailItem.dependencies.join(', ')}`}
              </span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
