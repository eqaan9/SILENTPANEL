import {
  ActivityEvent,
  AdminRoute,
  BackupEntry,
  MarketplaceProject,
  PanelLocation,
  PanelNode,
  ScheduleTask,
  UserPreferences,
} from '../../types/panel';
import { TELEMETRY_SERIES } from '../../data/seedData';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Button, Input, ResourceBar, SectionHeader, Select, StatusLabel, Toggle, formatBytes } from '../ui/Primitives';

interface PlatformAndSystemViewsProps {
  route: AdminRoute;
  nodes: PanelNode[];
  locations: PanelLocation[];
  activity: ActivityEvent[];
  backups: BackupEntry[];
  schedules: ScheduleTask[];
  marketplace: MarketplaceProject[];
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onNotify: (title: string, description?: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}

export function PlatformAndSystemViews({
  route,
  nodes,
  locations,
  activity,
  backups,
  schedules,
  marketplace,
  preferences,
  onUpdatePreferences,
  onNotify,
}: PlatformAndSystemViewsProps) {
  if (route === 'activity') {
    return (
      <div className="flex flex-col gap-6 sp-enter">
        <SectionHeader title="Activity Feed" description="Live timeline of node warnings, configuration updates, backups, and user events." />
        <div className="rounded-xl divide-y" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)', borderColor: 'var(--sp-border)' }}>
          {activity.map((ev) => (
            <div key={ev.id} className="p-4 flex items-center justify-between gap-4 hover:bg-[var(--sp-surface-hover)]">
              <div className="min-w-0">
                <div className="text-[13px]" style={{ color: 'var(--sp-text)' }}>
                  <span className="font-semibold">{ev.actor}</span> — <span style={{ color: 'var(--sp-text-muted)' }}>{ev.action}</span>
                </div>
                <div className="text-xs font-mono mt-0.5 truncate" style={{ color: 'var(--sp-text-subtle)' }}>{ev.target}</div>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <StatusLabel tone={ev.severity === 'error' ? 'danger' : ev.severity === 'warning' ? 'warning' : 'success'} text={ev.category} />
                <span className="text-xs font-mono" style={{ color: 'var(--sp-text-subtle)' }}>{ev.timestamp}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (route === 'health') {
    return (
      <div className="flex flex-col gap-6 sp-enter">
        <SectionHeader title="System Health" description="Control plane dependencies, agent connectivity checks, and background queue status." />
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[
            ['Control Plane API', 'Nominal · 14ms avg', 'success'],
            ['PostgreSQL Cluster', 'Connected · 8/40 pool', 'success'],
            ['Redis Event Broker', 'Nominal · 0.4ms ping', 'success'],
            ['S3 Backup Storage', 'Verified · us-eu bucket', 'success'],
            ['Cloudflare Tunnel', 'Degraded route: iad02', 'warning'],
            ['Cluster Mailer (SMTP)', 'Configured · TLS 1.3', 'success'],
          ].map(([name, detail, tone]) => (
            <div key={name} className="rounded-xl p-5 flex flex-col gap-2" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-semibold" style={{ color: 'var(--sp-text)' }}>{name}</span>
                <StatusLabel tone={tone as 'success' | 'warning'} text={tone === 'success' ? 'Healthy' : 'Check'} />
              </div>
              <span className="text-xs font-mono" style={{ color: 'var(--sp-text-muted)' }}>{detail}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (route === 'locations') {
    return (
      <div className="flex flex-col gap-6 sp-enter">
        <SectionHeader title="Locations" description="Logical datacenter regions grouping your compute nodes and player ping profiles." />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {locations.map((l) => (
            <div key={l.id} className="rounded-xl p-5 flex flex-col gap-3" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs" style={{ color: 'var(--sp-accent)' }}>{l.shortCode}</span>
                <span className="font-mono text-xs" style={{ color: 'var(--sp-text-subtle)' }}>{l.latencyMs}ms</span>
              </div>
              <div>
                <h3 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>{l.name}</h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--sp-text-muted)' }}>{l.region}</p>
              </div>
              <div className="pt-3 border-t flex items-center justify-between text-xs font-mono" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-muted)' }}>
                <span>{l.nodeCount} node(s)</span>
                <span>{l.serverCount} server(s)</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (route === 'node-monitoring') {
    return (
      <div className="flex flex-col gap-6 sp-enter">
        <SectionHeader title="Node Monitoring" description="Aggregate CPU, RAM, and network saturation across registered host machines." />
        <div className="rounded-xl p-5 h-[300px]" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={TELEMETRY_SERIES['24h']}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--sp-border)" vertical={false} />
              <XAxis dataKey="label" stroke="var(--sp-text-subtle)" fontSize={11} />
              <YAxis stroke="var(--sp-text-subtle)" fontSize={11} />
              <Tooltip contentStyle={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border-strong)', borderRadius: 8 }} />
              <Area type="monotone" dataKey="cpu" stroke="var(--sp-accent)" fill="var(--sp-accent-soft)" strokeWidth={2} />
              <Area type="monotone" dataKey="ram" stroke="var(--sp-secondary)" fill="var(--sp-secondary-soft)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {nodes.map((n) => (
            <div key={n.id} className="rounded-xl p-5 flex flex-col gap-3" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-semibold" style={{ color: 'var(--sp-text)' }}>{n.name}</span>
                <span className="text-xs font-mono" style={{ color: 'var(--sp-text-subtle)' }}>{n.networkOutMbps} Mbps out</span>
              </div>
              <ResourceBar value={n.cpuUsagePct} max={100} label="CPU" sublabel={`${n.cpuUsagePct}%`} />
              <ResourceBar value={n.ramUsedMb} max={n.ramTotalMb} label="RAM" sublabel={`${Math.round((n.ramUsedMb / (n.ramTotalMb || 1)) * 100)}%`} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (route === 'backups') {
    return (
      <div className="flex flex-col gap-6 sp-enter">
        <SectionHeader title="Global Backups" description="Verified world snapshots stored across local NVMe and S3-compatible object storage." />
        <div className="rounded-xl overflow-hidden" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b text-[11px]" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
                  <th className="py-3 px-5">Archive</th>
                  <th className="py-3 px-3">Server</th>
                  <th className="py-3 px-3">Storage</th>
                  <th className="py-3 px-3 text-right">Size</th>
                  <th className="py-3 px-5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--sp-border)' }}>
                {backups.map((b) => (
                  <tr key={b.id} className="hover:bg-[var(--sp-surface-hover)]">
                    <td className="py-3 px-5 font-mono text-xs" style={{ color: 'var(--sp-text)' }}>{b.name}</td>
                    <td className="py-3 px-3" style={{ color: 'var(--sp-text-muted)' }}>{b.serverName}</td>
                    <td className="py-3 px-3 text-xs" style={{ color: 'var(--sp-text-muted)' }}>{b.storage}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums" style={{ color: 'var(--sp-text)' }}>{formatBytes(b.sizeBytes)}</td>
                    <td className="py-3 px-5"><StatusLabel tone="success" text={b.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (route === 'schedules') {
    return (
      <div className="flex flex-col gap-6 sp-enter">
        <SectionHeader title="Global Scheduled Tasks" description="Automated restarts, world snapshots, and maintenance windows across servers." />
        <div className="rounded-xl divide-y" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)', borderColor: 'var(--sp-border)' }}>
          {schedules.map((s) => (
            <div key={s.id} className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-[13px] font-semibold" style={{ color: 'var(--sp-text)' }}>{s.name}</div>
                <div className="text-xs font-mono mt-0.5" style={{ color: 'var(--sp-text-subtle)' }}>{s.cron} · {s.humanSchedule}</div>
              </div>
              <StatusLabel tone={s.enabled ? 'success' : 'neutral'} text={s.enabled ? 'Enabled' : 'Paused'} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (route === 'marketplace' || route === 'plugins') {
    return (
      <div className="flex flex-col gap-6 sp-enter">
        <SectionHeader title={route === 'plugins' ? 'Curated Plugins Catalog' : 'Platform Marketplace'} description="Modrinth and CurseForge catalog overview available inside every player server console." />
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {marketplace.map((m) => (
            <div key={m.id} className="rounded-xl p-5 flex flex-col gap-2" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--sp-text)' }}>{m.name}</h3>
                <span className="text-[11px] font-mono" style={{ color: 'var(--sp-text-subtle)' }}>{m.provider}</span>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--sp-text-muted)' }}>{m.summary}</p>
              <div className="pt-2 mt-auto flex items-center justify-between text-[11px] font-mono" style={{ color: 'var(--sp-text-subtle)' }}>
                <span>v{m.version} · {m.downloads} downloads</span>
                <span style={{ color: m.installed ? 'var(--sp-accent)' : 'var(--sp-text-subtle)' }}>{m.installed ? 'Installed' : 'Available'}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Dedicated System Settings sub-pages
  const settingsMeta: Record<string, { title: string; desc: string }> = {
    'network-config': { title: 'Network Configuration', desc: 'Cluster bind policies, DDoS filtering thresholds, and default firewall rules.' },
    'settings-general': { title: 'General Settings', desc: 'Platform branding, public registration controls, and default locale.' },
    'settings-database': { title: 'Database', desc: 'PostgreSQL connection pool settings and backup migration safeguards.' },
    'settings-storage': { title: 'Storage Adapters', desc: 'Local NVMe archives and S3-compatible object storage configuration.' },
    'settings-api': { title: 'API & Integrations', desc: 'Scoped application keys, webhook endpoints, and rate limiting policies.' },
    'settings-ai': { title: 'AI Provider Configuration', desc: 'Configure Gemini or OpenAI-compatible provider secrets (never exposed to browser).' },
    'settings-email': { title: 'Email Configuration', desc: 'SMTP host settings for invitations, password resets, and alert notices.' },
    'settings-auth': { title: 'Authentication & Security', desc: 'Session lifetimes, password policy, CSRF protection, and 2FA enforcement.' },
    'settings-logs': { title: 'System Logs', desc: 'Recent control plane events and structured service output.' },
    'settings-maintenance': { title: 'Maintenance Mode', desc: 'Pause non-admin logins and safely drain scheduled jobs.' },
  };
  const info = settingsMeta[route] ?? { title: 'System Configuration', desc: 'Platform configuration settings.' };

  return (
    <div className="flex flex-col gap-6 sp-enter">
      <SectionHeader title={info.title} description={info.desc} />
      <div className="rounded-xl p-6 max-w-2xl flex flex-col gap-5" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
        {route === 'settings-general' || route === 'settings-auth' ? (
          <>
            <Input label="Panel Name" defaultValue="SilentPanel" />
            <Input label="Public Panel URL" defaultValue="https://panel.silentpanel.net" className="font-mono" />
            <Toggle
              checked={preferences.publicRegistrationEnabled}
              onChange={(next) => onUpdatePreferences({ publicRegistrationEnabled: next })}
              label="Allow public registration"
              description="Directly controls whether the Registration form on the Login screen accepts new sign-ups."
            />
          </>
        ) : route === 'settings-ai' ? (
          <>
            <Select label="AI Provider Adapter" defaultValue="gemini">
              <option value="gemini">Google Gemini (Server-side secret)</option>
              <option value="openai">OpenAI-Compatible Endpoint</option>
              <option value="custom">Custom Provider</option>
            </Select>
            <Input label="Model Identifier" defaultValue="gemini-2.5-flash" className="font-mono" />
            <Input label="API Key (Stored server-side only)" type="password" placeholder="Configured via server environment" />
          </>
        ) : route === 'settings-logs' ? (
          <pre className="rounded-lg p-4 text-xs font-mono leading-relaxed overflow-x-auto" style={{ backgroundColor: 'var(--sp-console-bg)', color: '#cbd5e1' }}>
{`[14:20:01 INFO] panel: UI preview session initialized
[14:21:14 INFO] scheduler: 4 automated tasks indexed
[14:22:08 WARN] cloudflare: iad02 metrics tunnel latency elevated (182ms)
[14:25:00 INFO] storage: S3 checksum verification passed`}
          </pre>
        ) : (
          <>
            <Input label="Endpoint / Host" defaultValue={route === 'settings-storage' ? 's3.eu-central-1.amazonaws.com' : '127.0.0.1:5432'} className="font-mono" />
            <Input label="Configuration Profile" defaultValue="production-default" />
          </>
        )}
        <div className="pt-2">
          <Button variant="primary" size="sm" onClick={() => onNotify('Configuration saved', 'Updated locally for this UI preview.', 'success')}>
            Save Settings
          </Button>
        </div>
      </div>
    </div>
  );
}
