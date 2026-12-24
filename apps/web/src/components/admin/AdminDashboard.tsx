import { useState } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { ArrowUpRight, HardDrive, Server, Users, ShieldCheck, Cloud, Archive } from 'lucide-react';
import {
  ActivityEvent,
  AdminRoute,
  BackupEntry,
  PanelNode,
  ServerInstance,
  TunnelRoute,
} from '../../types/panel';
import { TELEMETRY_SERIES } from '../../data/seedData';
import { Button, ResourceBar, SectionHeader, StatusLabel } from '../ui/Primitives';

interface AdminDashboardProps {
  nodes: PanelNode[];
  servers: ServerInstance[];
  usersCount: number;
  backups: BackupEntry[];
  tunnels: TunnelRoute[];
  activity: ActivityEvent[];
  onNavigate: (route: AdminRoute) => void;
  onOpenServer: (serverId: string) => void;
}

export function AdminDashboard({
  nodes,
  servers,
  usersCount,
  backups,
  tunnels,
  activity,
  onNavigate,
  onOpenServer,
}: AdminDashboardProps) {
  const [range, setRange] = useState<'1h' | '6h' | '24h' | '7d'>('24h');
  const [metric, setMetric] = useState<'cpu' | 'ram' | 'net'>('cpu');

  const runningServers = servers.filter((s) => s.state === 'running').length;
  const offlineServers = servers.filter((s) => s.state === 'offline').length;
  const onlineNodes = nodes.filter((n) => n.status === 'online').length;
  const totalPlayers = servers.reduce((acc, s) => acc + s.playersOnline, 0);
  const totalRamUsedGb = (nodes.reduce((a, n) => a + n.ramUsedMb, 0) / 1024).toFixed(0);
  const totalRamCapGb = (nodes.reduce((a, n) => a + n.ramTotalMb, 0) / 1024).toFixed(0);
  const healthyTunnels = tunnels.filter((t) => t.status === 'healthy').length;

  const series = TELEMETRY_SERIES[range];
  const metricColor =
    metric === 'cpu'
      ? 'var(--sp-accent)'
      : metric === 'ram'
        ? 'var(--sp-secondary)'
        : '#f59e0b';

  const metricLabel =
    metric === 'cpu' ? 'CPU Utilization (%)' : metric === 'ram' ? 'Memory Allocation (%)' : 'Aggregate Traffic (Mbps)';

  return (
    <div className="flex flex-col gap-6 sp-enter">
      <SectionHeader
        title="Infrastructure Overview"
        description="Cluster telemetry, active Minecraft realms, node heartbeat health, and edge ingress status across all regions."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => onNavigate('nodes')}>
              <HardDrive className="w-3.5 h-3.5" /> Manage Nodes
            </Button>
            <Button variant="primary" size="sm" onClick={() => onNavigate('create-server')}>
              Create Server
            </Button>
          </>
        }
      />

      {/* Primary KPI Strip (Clean hairline-divided single-elevation cells) */}
      <div
        className="grid grid-cols-2 lg:grid-cols-4 rounded-xl overflow-hidden divide-y lg:divide-y-0 lg:divide-x"
        style={{
          backgroundColor: 'var(--sp-surface)',
          border: '1px solid var(--sp-border)',
          borderColor: 'var(--sp-border)',
        }}
      >
        {[
          {
            label: 'Active Servers',
            value: `${runningServers} / ${servers.length}`,
            sub: `${offlineServers} offline · ${totalPlayers} players connected`,
            icon: <Server className="w-4 h-4" />,
            action: () => onNavigate('servers'),
          },
          {
            label: 'Cluster Nodes',
            value: `${onlineNodes} / ${nodes.length}`,
            sub: `${nodes.filter((n) => n.status === 'degraded').length} degraded · ${nodes.filter((n) => n.status === 'maintenance').length} maintenance`,
            icon: <HardDrive className="w-4 h-4" />,
            action: () => onNavigate('nodes'),
          },
          {
            label: 'Allocated Memory',
            value: `${totalRamUsedGb} GB`,
            sub: `of ${totalRamCapGb} GB pool capacity`,
            icon: <ShieldCheck className="w-4 h-4" />,
            action: () => onNavigate('node-monitoring'),
          },
          {
            label: 'Panel Accounts',
            value: `${usersCount}`,
            sub: `${healthyTunnels}/${tunnels.length} tunnels healthy · ${backups.length} backups`,
            icon: <Users className="w-4 h-4" />,
            action: () => onNavigate('users'),
          },
        ].map((kpi) => (
          <button
            key={kpi.label}
            onClick={kpi.action}
            className="text-left p-5 transition-colors hover:bg-[var(--sp-surface-hover)] flex flex-col gap-2"
            style={{ borderColor: 'var(--sp-border)' }}
          >
            <div className="flex items-center justify-between text-xs" style={{ color: 'var(--sp-text-muted)' }}>
              <span>{kpi.label}</span>
              <span style={{ color: 'var(--sp-text-subtle)' }}>{kpi.icon}</span>
            </div>
            <div className="font-display text-2xl font-bold tracking-tight font-mono tabular-nums" style={{ color: 'var(--sp-text)' }}>
              {kpi.value}
            </div>
            <div className="text-xs truncate" style={{ color: 'var(--sp-text-subtle)' }}>
              {kpi.sub}
            </div>
          </button>
        ))}
      </div>

      {/* Main Split: Cluster Utilization Chart + Quick Infra Status */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <section
          className="xl:col-span-8 rounded-xl p-5 flex flex-col gap-4"
          style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>
                {metricLabel}
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--sp-text-subtle)' }}>
                Sampled cluster telemetry across active nodes (UI preview series)
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center p-0.5 rounded-lg" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
                {(['cpu', 'ram', 'net'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setMetric(m)}
                    className="px-2.5 py-1 text-xs font-medium rounded-md uppercase transition-colors"
                    style={{
                      backgroundColor: metric === m ? 'var(--sp-surface-active)' : 'transparent',
                      color: metric === m ? 'var(--sp-text)' : 'var(--sp-text-muted)',
                    }}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <div className="flex items-center p-0.5 rounded-lg" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
                {(['1h', '6h', '24h', '7d'] as const).map((r) => (
                  <button
                    key={r}
                    onClick={() => setRange(r)}
                    className="px-2 py-1 text-xs font-mono rounded-md transition-colors"
                    style={{
                      backgroundColor: range === r ? 'var(--sp-surface-active)' : 'transparent',
                      color: range === r ? 'var(--sp-text)' : 'var(--sp-text-muted)',
                    }}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="spAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={metricColor} stopOpacity={0.28} />
                    <stop offset="95%" stopColor={metricColor} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--sp-border)" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="var(--sp-text-subtle)"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="var(--sp-text-subtle)"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--sp-bg-elevated)',
                    border: '1px solid var(--sp-border-strong)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: 'var(--sp-text)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey={metric}
                  stroke={metricColor}
                  strokeWidth={2}
                  fill="url(#spAreaGrad)"
                  animationDuration={320}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Cluster Nodes Health Column */}
        <section
          className="xl:col-span-4 rounded-xl p-5 flex flex-col gap-4"
          style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>
              Node Health
            </h2>
            <button
              onClick={() => onNavigate('nodes')}
              className="text-xs font-medium inline-flex items-center gap-1 hover:underline"
              style={{ color: 'var(--sp-accent)' }}
            >
              View all <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-col divide-y flex-1" style={{ borderColor: 'var(--sp-border)' }}>
            {nodes.map((node) => {
              const tone =
                node.status === 'online'
                  ? 'success'
                  : node.status === 'degraded'
                    ? 'warning'
                    : node.status === 'maintenance'
                      ? 'neutral'
                      : 'danger';
              return (
                <div key={node.id} className="py-3 first:pt-0 last:pb-0 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium truncate" style={{ color: 'var(--sp-text)' }}>
                        {node.name}
                      </div>
                      <div className="text-[11px] font-mono truncate" style={{ color: 'var(--sp-text-subtle)' }}>
                        {node.locationName} · {node.agentVersion}
                      </div>
                    </div>
                    <StatusLabel tone={tone} text={node.status === 'online' ? 'Online' : node.status === 'degraded' ? 'Degraded' : node.status === 'maintenance' ? 'Maintenance' : 'Offline'} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <ResourceBar value={node.cpuUsagePct} max={100} label="CPU" sublabel={`${node.cpuUsagePct}%`} />
                    <ResourceBar
                      value={node.ramUsedMb}
                      max={node.ramTotalMb}
                      label="RAM"
                      sublabel={`${Math.round((node.ramUsedMb / (node.ramTotalMb || 1)) * 100)}%`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Bottom Split: Active Servers + Activity & Edge Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section
          className="xl:col-span-7 rounded-xl overflow-hidden flex flex-col"
          style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}
        >
          <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: 'var(--sp-border)' }}>
            <h2 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>
              Active Minecraft Servers
            </h2>
            <button
              onClick={() => onNavigate('servers')}
              className="text-xs font-medium inline-flex items-center gap-1 hover:underline"
              style={{ color: 'var(--sp-accent)' }}
            >
              All servers <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b text-[11px] font-medium" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
                  <th className="py-2.5 px-5">Server</th>
                  <th className="py-2.5 px-3">Software</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Players</th>
                  <th className="py-2.5 px-3 text-right">RAM</th>
                  <th className="py-2.5 px-5 text-right">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--sp-border)' }}>
                {servers.map((s) => (
                  <tr key={s.id} className="transition-colors hover:bg-[var(--sp-surface-hover)]">
                    <td className="py-3 px-5">
                      <div className="font-medium" style={{ color: 'var(--sp-text)' }}>
                        {s.name}
                      </div>
                      <div className="text-[11px] font-mono" style={{ color: 'var(--sp-text-subtle)' }}>
                        {s.address}:{s.port}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap" style={{ color: 'var(--sp-text-muted)' }}>
                      {s.software} {s.version}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusLabel
                        tone={s.state === 'running' ? 'success' : s.state === 'offline' ? 'neutral' : 'warning'}
                        text={s.state.charAt(0).toUpperCase() + s.state.slice(1)}
                      />
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap" style={{ color: 'var(--sp-text)' }}>
                      {s.playersOnline}/{s.playersMax}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap" style={{ color: 'var(--sp-text-muted)' }}>
                      {(s.ramUsageMb / 1024).toFixed(1)}/{(s.ramLimitMb / 1024).toFixed(0)} GB
                    </td>
                    <td className="py-3 px-5 text-right">
                      <Button variant="ghost" size="sm" onClick={() => onOpenServer(s.id)}>
                        Console
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="xl:col-span-5 flex flex-col gap-6">
          <section
            className="rounded-xl p-5 flex flex-col gap-3"
            style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>
                Recent Activity
              </h2>
              <button
                onClick={() => onNavigate('activity')}
                className="text-xs font-medium hover:underline"
                style={{ color: 'var(--sp-accent)' }}
              >
                Full log
              </button>
            </div>
            <div className="flex flex-col divide-y" style={{ borderColor: 'var(--sp-border)' }}>
              {activity.slice(0, 5).map((ev) => (
                <div key={ev.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[13px] truncate" style={{ color: 'var(--sp-text)' }}>
                      <span className="font-medium">{ev.actor}</span>{' '}
                      <span style={{ color: 'var(--sp-text-muted)' }}>{ev.action.toLowerCase()}</span>
                    </div>
                    <div className="text-xs truncate mt-0.5" style={{ color: 'var(--sp-text-subtle)' }}>
                      {ev.target}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono whitespace-nowrap shrink-0" style={{ color: 'var(--sp-text-subtle)' }}>
                    {ev.timestamp}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <div className="grid grid-cols-2 gap-4">
            <button
              onClick={() => onNavigate('cloudflare')}
              className="rounded-xl p-4 text-left transition-colors hover:bg-[var(--sp-surface-hover)] flex flex-col gap-1.5"
              style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}
            >
              <div className="flex items-center justify-between" style={{ color: 'var(--sp-text-muted)' }}>
                <span className="text-xs font-medium">Cloudflare</span>
                <Cloud className="w-4 h-4" style={{ color: 'var(--sp-secondary)' }} />
              </div>
              <div className="font-display text-lg font-bold font-mono tabular-nums" style={{ color: 'var(--sp-text)' }}>
                {healthyTunnels}/{tunnels.length} Routes
              </div>
              <span className="text-[11px]" style={{ color: 'var(--sp-text-subtle)' }}>
                Ingress connected
              </span>
            </button>

            <button
              onClick={() => onNavigate('backups')}
              className="rounded-xl p-4 text-left transition-colors hover:bg-[var(--sp-surface-hover)] flex flex-col gap-1.5"
              style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}
            >
              <div className="flex items-center justify-between" style={{ color: 'var(--sp-text-muted)' }}>
                <span className="text-xs font-medium">Backups</span>
                <Archive className="w-4 h-4" style={{ color: 'var(--sp-accent)' }} />
              </div>
              <div className="font-display text-lg font-bold font-mono tabular-nums" style={{ color: 'var(--sp-text)' }}>
                {backups.filter((b) => b.status === 'verified').length} Verified
              </div>
              <span className="text-[11px]" style={{ color: 'var(--sp-text-subtle)' }}>
                Last snapshot 04:00 UTC
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
