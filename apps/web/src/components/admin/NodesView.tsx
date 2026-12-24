import { useState } from 'react';
import {
  Plus,
  Search,
  Copy,
  Check,
  ArrowLeft,
  Wrench,
  Terminal,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { AllocationRecord, PanelLocation, PanelNode, ServerInstance } from '../../types/panel';
import { TELEMETRY_SERIES } from '../../data/seedData';
import {
  Button,
  Input,
  Modal,
  ResourceBar,
  SectionHeader,
  Select,
  StatusLabel,
  Toggle,
} from '../ui/Primitives';

interface NodesViewProps {
  nodes: PanelNode[];
  locations: PanelLocation[];
  servers: ServerInstance[];
  allocations: AllocationRecord[];
  onAddNode: (node: PanelNode) => void;
  onToggleMaintenance: (nodeId: string) => void;
  onDeleteNode?: (nodeId: string) => void;
  onOpenServer: (serverId: string) => void;
  onNotify: (title: string, description?: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}

type NodeDetailTab =
  | 'overview'
  | 'servers'
  | 'allocations'
  | 'configuration'
  | 'monitoring'
  | 'network'
  | 'logs'
  | 'settings';

const WIZARD_STEPS = ['Identity', 'Connection', 'Resources', 'Networking', 'Install'];

export function NodesView({
  nodes,
  locations,
  servers,
  allocations,
  onAddNode,
  onToggleMaintenance,
  onDeleteNode,
  onOpenServer,
  onNotify,
}: NodesViewProps) {
  const [search, setSearch] = useState('');
  const [locFilter, setLocFilter] = useState('all');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<NodeDetailTab>('overview');
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [copiedCmd, setCopiedCmd] = useState(false);

  // Wizard draft
  const [draft, setDraft] = useState({
    name: 'EU-NVMe-03',
    locationId: locations[0]?.id ?? 'loc-eu',
    tags: 'Ryzen 9, NVMe',
    fqdn: 'eu03.node.silentpanel.net',
    connectionMode: 'outbound',
    publicAddress: '',
    bindAddress: '0.0.0.0',
    tlsEnabled: true,
    cpuCores: 16,
    ramTotalGb: 64,
    diskTotalGb: 1000,
    overAllocationPct: 10,
    sftpPort: 2022,
  });

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? null;

  const filtered = nodes.filter((n) => {
    const q = search.trim().toLowerCase();
    const matchQ = !q || n.name.toLowerCase().includes(q) || n.fqdn.toLowerCase().includes(q) || n.locationName.toLowerCase().includes(q);
    const matchLoc = locFilter === 'all' || n.locationId === locFilter;
    return matchQ && matchLoc;
  });

  const installCmd = `curl -fsSL https://get.silentpanel.net/agent | sudo bash -s -- --node "${draft.name}" --fqdn "${draft.fqdn}" --token "sp_deploy_preview_91a8f3"`;

  const handleCopy = (text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1800);
    onNotify('Copied to clipboard', 'Installer command copied.', 'info');
  };

  const handleCreateNode = () => {
    const loc = locations.find((l) => l.id === draft.locationId) ?? locations[0];
    const newNode: PanelNode = {
      id: `node-${Date.now()}`,
      name: draft.name.trim() || 'New-Node',
      fqdn: draft.fqdn.trim() || 'node.silentpanel.net',
      connectionMode: draft.connectionMode === 'direct' ? 'direct' : 'outbound',
      publicAddress: draft.publicAddress.trim() || undefined,
      locationId: loc.id,
      locationName: `${loc.shortCode} · ${loc.name.split(' ')[0]}`,
      status: draft.connectionMode === 'outbound' ? 'pending' : 'offline',
      agentVersion: 'Awaiting handshake',
      cpuCores: draft.cpuCores,
      cpuUsagePct: 0,
      ramTotalMb: draft.ramTotalGb * 1024,
      ramUsedMb: 0,
      diskTotalGb: draft.diskTotalGb,
      diskUsedGb: 0,
      networkInMbps: 0,
      networkOutMbps: 0,
      uptime: 'Not connected',
      lastHeartbeat: 'Never',
      dockerVersion: 'Pending',
      os: 'Ubuntu 24.04 LTS',
      tags: draft.tags.split(',').map((t) => t.trim()).filter(Boolean),
      overAllocationPct: draft.overAllocationPct,
      sftpPort: draft.sftpPort,
      bindAddress: draft.bindAddress,
      tlsEnabled: draft.tlsEnabled,
    };
    onAddNode(newNode);
    setWizardOpen(false);
    setWizardStep(0);
    onNotify('Node registered (awaiting agent)', `${newNode.name} stays Offline until a real heartbeat arrives.`, 'success');
  };

  if (selectedNode) {
    const nodeServers = servers.filter((s) => s.nodeId === selectedNode.id);
    const nodeAllocs = allocations.filter((a) => a.nodeId === selectedNode.id);
    const tabs: { id: NodeDetailTab; label: string }[] = [
      { id: 'overview', label: 'Overview' },
      { id: 'servers', label: `Servers (${nodeServers.length})` },
      { id: 'allocations', label: `Allocations (${nodeAllocs.length})` },
      { id: 'configuration', label: 'Configuration' },
      { id: 'monitoring', label: 'Monitoring' },
      { id: 'network', label: 'Network' },
      { id: 'logs', label: 'Logs' },
      { id: 'settings', label: 'Settings' },
    ];

    return (
      <div className="flex flex-col gap-6 sp-enter">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b" style={{ borderColor: 'var(--sp-border)' }}>
          <div className="flex flex-col gap-2">
            <button
              onClick={() => setSelectedNodeId(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium w-fit hover:underline"
              style={{ color: 'var(--sp-text-muted)' }}
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Nodes
            </button>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="font-display text-2xl font-bold tracking-tight" style={{ color: 'var(--sp-text)' }}>
                {selectedNode.name}
              </h1>
              <StatusLabel
                tone={selectedNode.status === 'online' ? 'success' : selectedNode.status === 'degraded' ? 'warning' : selectedNode.status === 'maintenance' ? 'neutral' : 'danger'}
                text={selectedNode.status.charAt(0).toUpperCase() + selectedNode.status.slice(1)}
              />
            </div>
            <div className="text-xs font-mono" style={{ color: 'var(--sp-text-subtle)' }}>
              {selectedNode.fqdn} · {selectedNode.locationName} · Agent {selectedNode.agentVersion} · Heartbeat {selectedNode.lastHeartbeat}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="secondary" size="sm" onClick={() => onToggleMaintenance(selectedNode.id)}>
              <Wrench className="w-3.5 h-3.5" />
              {selectedNode.status === 'maintenance' ? 'Exit Maintenance' : 'Maintenance Mode'}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => onNotify('Heartbeat check queued', `Ping requested for ${selectedNode.fqdn}.`, 'info')}
            >
              <RefreshCw className="w-3.5 h-3.5" /> Verify Agent
            </Button>
            {onDeleteNode && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onDeleteNode(selectedNode.id)}
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete Node
              </Button>
            )}
          </div>
        </div>

        {/* 8 Dedicated Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b" style={{ borderColor: 'var(--sp-border)' }}>
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setDetailTab(t.id)}
              className="px-3.5 py-2 text-[13px] font-medium whitespace-nowrap shrink-0 rounded-t-lg transition-colors"
              style={{
                color: detailTab === t.id ? 'var(--sp-accent)' : 'var(--sp-text-muted)',
                borderBottom: detailTab === t.id ? '2px solid var(--sp-accent)' : '2px solid transparent',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {detailTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 rounded-xl p-5 flex flex-col gap-4" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
              <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--sp-text)' }}>
                Compute & Storage Allocation
              </h3>
              <div className="flex flex-col gap-4">
                <ResourceBar value={selectedNode.cpuUsagePct} max={100} label={`CPU (${selectedNode.cpuCores} vCores)`} sublabel={`${selectedNode.cpuUsagePct}%`} />
                <ResourceBar value={selectedNode.ramUsedMb} max={selectedNode.ramTotalMb} label="Memory Pool" sublabel={`${(selectedNode.ramUsedMb / 1024).toFixed(1)} / ${(selectedNode.ramTotalMb / 1024).toFixed(0)} GB`} />
                <ResourceBar value={selectedNode.diskUsedGb} max={selectedNode.diskTotalGb} label="NVMe Storage" sublabel={`${selectedNode.diskUsedGb} / ${selectedNode.diskTotalGb} GB`} />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t text-xs" style={{ borderColor: 'var(--sp-border)' }}>
                <div>
                  <span style={{ color: 'var(--sp-text-subtle)' }}>Uptime</span>
                  <div className="font-mono mt-1" style={{ color: 'var(--sp-text)' }}>{selectedNode.uptime}</div>
                </div>
                <div>
                  <span style={{ color: 'var(--sp-text-subtle)' }}>Docker</span>
                  <div className="font-mono mt-1" style={{ color: 'var(--sp-text)' }}>{selectedNode.dockerVersion}</div>
                </div>
                <div>
                  <span style={{ color: 'var(--sp-text-subtle)' }}>Ingress</span>
                  <div className="font-mono mt-1" style={{ color: 'var(--sp-text)' }}>{selectedNode.networkInMbps} Mbps</div>
                </div>
                <div>
                  <span style={{ color: 'var(--sp-text-subtle)' }}>Egress</span>
                  <div className="font-mono mt-1" style={{ color: 'var(--sp-text)' }}>{selectedNode.networkOutMbps} Mbps</div>
                </div>
              </div>
            </div>

            <div className="rounded-xl p-5 flex flex-col gap-3" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
              <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--sp-text)' }}>
                Host Environment
              </h3>
              <dl className="flex flex-col gap-2.5 text-[13px]">
                {[
                  ['Operating System', selectedNode.os],
                  ['Connection Mode', selectedNode.connectionMode === 'direct' ? 'Direct' : 'Outbound connection'],
                  ['Public Address', selectedNode.publicAddress || 'Outbound connection'],
                  ['Bind Address', selectedNode.bindAddress],
                  ['SFTP Port', String(selectedNode.sftpPort)],
                  ['Over-allocation', `${selectedNode.overAllocationPct}%`],
                  ['TLS Transport', selectedNode.tlsEnabled ? 'Strict mTLS' : 'Disabled'],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-2 pb-2 border-b last:border-b-0 last:pb-0" style={{ borderColor: 'var(--sp-border)' }}>
                    <dt style={{ color: 'var(--sp-text-muted)' }}>{k}</dt>
                    <dd className="font-mono text-xs" style={{ color: 'var(--sp-text)' }}>{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        )}

        {detailTab === 'servers' && (
          <div className="rounded-xl overflow-hidden" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
            {nodeServers.length === 0 ? (
              <div className="p-8 text-center text-[13px]" style={{ color: 'var(--sp-text-muted)' }}>
                No servers are currently assigned to this node.
              </div>
            ) : (
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b text-[11px]" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
                    <th className="py-2.5 px-5">Server</th>
                    <th className="py-2.5 px-3">Software</th>
                    <th className="py-2.5 px-3">Port</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--sp-border)' }}>
                  {nodeServers.map((s) => (
                    <tr key={s.id} className="hover:bg-[var(--sp-surface-hover)]">
                      <td className="py-3 px-5 font-medium" style={{ color: 'var(--sp-text)' }}>{s.name}</td>
                      <td className="py-3 px-3" style={{ color: 'var(--sp-text-muted)' }}>{s.software} {s.version}</td>
                      <td className="py-3 px-3 font-mono" style={{ color: 'var(--sp-text-muted)' }}>{s.port}</td>
                      <td className="py-3 px-3">
                        <StatusLabel tone={s.state === 'running' ? 'success' : 'neutral'} text={s.state} />
                      </td>
                      <td className="py-3 px-5 text-right">
                        <Button variant="ghost" size="sm" onClick={() => onOpenServer(s.id)}>Open Console</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {detailTab === 'allocations' && (
          <div className="rounded-xl overflow-hidden" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b text-[11px]" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
                  <th className="py-2.5 px-5">Address</th>
                  <th className="py-2.5 px-3">Port</th>
                  <th className="py-2.5 px-3">Alias</th>
                  <th className="py-2.5 px-3">Assigned Server</th>
                  <th className="py-2.5 px-5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--sp-border)' }}>
                {nodeAllocs.map((a) => (
                  <tr key={a.id} className="hover:bg-[var(--sp-surface-hover)]">
                    <td className="py-3 px-5 font-mono" style={{ color: 'var(--sp-text)' }}>{a.ip}</td>
                    <td className="py-3 px-3 font-mono" style={{ color: 'var(--sp-text)' }}>{a.port}</td>
                    <td className="py-3 px-3" style={{ color: 'var(--sp-text-muted)' }}>{a.alias || '—'}</td>
                    <td className="py-3 px-3" style={{ color: 'var(--sp-text-muted)' }}>{a.assignedServerName || 'Unassigned'}</td>
                    <td className="py-3 px-5">
                      <StatusLabel tone={a.status === 'in-use' ? 'accent' : a.status === 'reserved' ? 'warning' : 'success'} text={a.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {detailTab === 'configuration' && (
          <div className="rounded-xl p-5 flex flex-col gap-3" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium" style={{ color: 'var(--sp-text)' }}>Agent configuration (secrets redacted)</span>
              <Button variant="secondary" size="sm" onClick={() => handleCopy(installCmd)}>
                <Copy className="w-3.5 h-3.5" /> Copy Install Command
              </Button>
            </div>
            <pre
              className="rounded-lg p-4 text-xs font-mono overflow-x-auto leading-relaxed"
              style={{ backgroundColor: 'var(--sp-console-bg)', color: '#d1fae5', border: '1px solid var(--sp-border)' }}
            >
{`debug: false
uuid: ${selectedNode.id}
token_id: "[REDACTED]"
token: "[NEVER_EXPOSED_IN_API]"
api:
  host: ${selectedNode.bindAddress}
  port: 8443
  ssl:
    enabled: ${selectedNode.tlsEnabled}
system:
  sftp:
    bind_port: ${selectedNode.sftpPort}
  root_directory: /var/lib/silentpanel/volumes`}
            </pre>
          </div>
        )}

        {detailTab === 'monitoring' && (
          <div className="rounded-xl p-5 h-[300px]" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={TELEMETRY_SERIES['24h']}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--sp-border)" vertical={false} />
                <XAxis dataKey="label" stroke="var(--sp-text-subtle)" fontSize={11} />
                <YAxis stroke="var(--sp-text-subtle)" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border-strong)', borderRadius: 8 }} />
                <Line type="monotone" dataKey="cpu" stroke="var(--sp-accent)" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="ram" stroke="var(--sp-secondary)" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {detailTab === 'network' && (
          <div className="rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
            {[
              ['Firewall Daemon Port', 'TCP 8443 (mTLS Agent)'],
              ['SFTP Subsystem', `TCP ${selectedNode.sftpPort}`],
              ['Game Port Pool', 'TCP/UDP 25565–25650'],
            ].map(([label, value]) => (
              <div key={label} className="p-4 rounded-lg" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
                <div className="text-xs" style={{ color: 'var(--sp-text-subtle)' }}>{label}</div>
                <div className="font-mono text-sm mt-1" style={{ color: 'var(--sp-text)' }}>{value}</div>
              </div>
            ))}
          </div>
        )}

        {detailTab === 'logs' && (
          <pre
            className="rounded-xl p-5 text-xs font-mono leading-relaxed overflow-x-auto"
            style={{ backgroundColor: 'var(--sp-console-bg)', color: '#cbd5e1', border: '1px solid var(--sp-border)' }}
          >
{`[14:21:02 INFO] daemon: heartbeat sent successfully (latency=14ms)
[14:21:18 INFO] docker: verified ${selectedNode.dockerVersion} runtime cgroups v2
[14:22:00 INFO] sftp: listening on ${selectedNode.bindAddress}:${selectedNode.sftpPort}
[14:24:09 WARN] metrics: periodic container I/O spike detected (resolved in 400ms)`}
          </pre>
        )}

        {detailTab === 'settings' && (
          <div className="rounded-xl p-5 flex flex-col gap-4 max-w-2xl" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
            <Input label="Display Name" defaultValue={selectedNode.name} />
            <Input label="Public FQDN" defaultValue={selectedNode.fqdn} className="font-mono" />
            <Toggle
              checked={selectedNode.status === 'maintenance'}
              onChange={() => onToggleMaintenance(selectedNode.id)}
              label="Maintenance mode"
              description="Prevents new server deployments while allowing existing servers to finish gracefully."
            />
            <div className="pt-2">
              <Button variant="primary" size="sm" onClick={() => onNotify('Node settings updated', 'Saved in local preview state.', 'success')}>
                Save Changes
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 sp-enter">
      <SectionHeader
        title="Nodes"
        description="Manage physical and virtual host daemons, heartbeat verification, resource capacity, and maintenance windows."
        actions={
          <Button variant="primary" size="sm" onClick={() => { setWizardStep(0); setWizardOpen(true); }}>
            <Plus className="w-3.5 h-3.5" /> Add Node
          </Button>
        }
      />

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--sp-text-subtle)' }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search node name, FQDN, or region..."
            className="w-full rounded-lg border pl-9 pr-3 py-2 text-[13px] focus:outline-none focus:border-[var(--sp-accent)]"
            style={{ backgroundColor: 'var(--sp-surface)', borderColor: 'var(--sp-border)', color: 'var(--sp-text)' }}
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg overflow-x-auto" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
          <button
            onClick={() => setLocFilter('all')}
            className="px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap"
            style={{
              backgroundColor: locFilter === 'all' ? 'var(--sp-surface-active)' : 'transparent',
              color: locFilter === 'all' ? 'var(--sp-text)' : 'var(--sp-text-muted)',
            }}
          >
            All Locations
          </button>
          {locations.map((loc) => (
            <button
              key={loc.id}
              onClick={() => setLocFilter(loc.id)}
              className="px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap"
              style={{
                backgroundColor: locFilter === loc.id ? 'var(--sp-surface-active)' : 'transparent',
                color: locFilter === loc.id ? 'var(--sp-text)' : 'var(--sp-text-muted)',
              }}
            >
              {loc.shortCode}
            </button>
          ))}
        </div>
      </div>

      {/* Node Table */}
      <div className="rounded-xl overflow-hidden" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b text-[11px] font-medium" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
                <th className="py-3 px-5">Node</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">CPU</th>
                <th className="py-3 px-3">Memory</th>
                <th className="py-3 px-3">Disk</th>
                <th className="py-3 px-3 text-right">Servers</th>
                <th className="py-3 px-3">Heartbeat</th>
                <th className="py-3 px-5 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--sp-border)' }}>
              {filtered.map((n) => {
                const count = servers.filter((s) => s.nodeId === n.id).length;
                return (
                  <tr
                    key={n.id}
                    onClick={() => { setSelectedNodeId(n.id); setDetailTab('overview'); }}
                    className="cursor-pointer transition-colors hover:bg-[var(--sp-surface-hover)]"
                  >
                    <td className="py-3.5 px-5">
                      <div className="font-semibold" style={{ color: 'var(--sp-text)' }}>{n.name}</div>
                      <div className="text-[11px] font-mono" style={{ color: 'var(--sp-text-subtle)' }}>
                        {n.fqdn} · {n.locationName}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <StatusLabel
                        tone={n.status === 'online' ? 'success' : n.status === 'degraded' ? 'warning' : n.status === 'maintenance' ? 'neutral' : 'danger'}
                        text={n.status.charAt(0).toUpperCase() + n.status.slice(1)}
                      />
                    </td>
                    <td className="py-3.5 px-3 font-mono tabular-nums whitespace-nowrap" style={{ color: 'var(--sp-text)' }}>
                      {n.cpuUsagePct}% <span className="text-[11px]" style={{ color: 'var(--sp-text-subtle)' }}>({n.cpuCores}c)</span>
                    </td>
                    <td className="py-3.5 px-3 font-mono tabular-nums whitespace-nowrap" style={{ color: 'var(--sp-text)' }}>
                      {(n.ramUsedMb / 1024).toFixed(0)}/{(n.ramTotalMb / 1024).toFixed(0)} GB
                    </td>
                    <td className="py-3.5 px-3 font-mono tabular-nums whitespace-nowrap" style={{ color: 'var(--sp-text-muted)' }}>
                      {n.diskUsedGb}/{n.diskTotalGb} GB
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums" style={{ color: 'var(--sp-text)' }}>
                      {count}
                    </td>
                    <td className="py-3.5 px-3 font-mono text-xs whitespace-nowrap" style={{ color: 'var(--sp-text-subtle)' }}>
                      {n.lastHeartbeat}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <Button variant="ghost" size="sm">Manage</Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5-Step Guided Node Creation Wizard */}
      <Modal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        title="Register New Node"
        subtitle={`Step ${wizardStep + 1} of ${WIZARD_STEPS.length} — ${WIZARD_STEPS[wizardStep]}`}
        maxWidth="max-w-2xl"
        footer={
          <div className="flex items-center justify-between w-full">
            <Button variant="ghost" onClick={() => (wizardStep === 0 ? setWizardOpen(false) : setWizardStep(wizardStep - 1))}>
              {wizardStep === 0 ? 'Cancel' : 'Back'}
            </Button>
            {wizardStep < WIZARD_STEPS.length - 1 ? (
              <Button variant="primary" onClick={() => setWizardStep(wizardStep + 1)}>
                Continue
              </Button>
            ) : (
              <Button variant="primary" onClick={handleCreateNode}>
                Create Node Record
              </Button>
            )}
          </div>
        }
      >
        <div className="flex items-center gap-2 mb-6 overflow-x-auto pb-1">
          {WIZARD_STEPS.map((label, i) => (
            <div key={label} className="flex items-center gap-2 shrink-0">
              <span
                className="w-6 h-6 rounded-full text-xs font-mono font-semibold flex items-center justify-center"
                style={{
                  backgroundColor: i <= wizardStep ? 'var(--sp-accent)' : 'var(--sp-surface-active)',
                  color: i <= wizardStep ? 'var(--sp-accent-fg)' : 'var(--sp-text-subtle)',
                }}
              >
                {i + 1}
              </span>
              <span className="text-xs font-medium" style={{ color: i === wizardStep ? 'var(--sp-text)' : 'var(--sp-text-subtle)' }}>
                {label}
              </span>
              {i < WIZARD_STEPS.length - 1 && <div className="w-6 h-px" style={{ backgroundColor: 'var(--sp-border-strong)' }} />}
            </div>
          ))}
        </div>

        {wizardStep === 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Node Name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            <Select label="Location" value={draft.locationId} onChange={(e) => setDraft({ ...draft, locationId: e.target.value })}>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>{l.shortCode} — {l.name}</option>
              ))}
            </Select>
            <div className="sm:col-span-2">
              <Input label="Tags (comma-separated)" value={draft.tags} onChange={(e) => setDraft({ ...draft, tags: e.target.value })} />
            </div>
          </div>
        )}

        {wizardStep === 1 && (
          <div className="flex flex-col gap-4">
            <Select label="Connection Mode" value={draft.connectionMode} onChange={(e) => setDraft({ ...draft, connectionMode: e.target.value })}>
              <option value="outbound">Outbound-only (node connects to panel)</option>
              <option value="direct">Direct (panel connects to node)</option>
            </Select>
            {draft.connectionMode === 'direct' && (
              <Input label="Public IP Address" value={draft.publicAddress} onChange={(e) => setDraft({ ...draft, publicAddress: e.target.value })} className="font-mono" placeholder="203.0.113.10" />
            )}
            <Input label="Public Hostname (FQDN)" value={draft.fqdn} onChange={(e) => setDraft({ ...draft, fqdn: e.target.value })} className="font-mono" />
            <Toggle
              checked={draft.tlsEnabled}
              onChange={(next) => setDraft({ ...draft, tlsEnabled: next })}
              label="Require strict TLS transport"
              description="Recommended for all production node-to-panel communication."
            />
          </div>
        )}

        {wizardStep === 2 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="CPU Cores" type="number" value={draft.cpuCores} onChange={(e) => setDraft({ ...draft, cpuCores: Number(e.target.value) })} />
            <Input label="Memory Capacity (GB)" type="number" value={draft.ramTotalGb} onChange={(e) => setDraft({ ...draft, ramTotalGb: Number(e.target.value) })} />
            <Input label="Disk Capacity (GB)" type="number" value={draft.diskTotalGb} onChange={(e) => setDraft({ ...draft, diskTotalGb: Number(e.target.value) })} />
            <Input label="Over-allocation (%)" type="number" value={draft.overAllocationPct} onChange={(e) => setDraft({ ...draft, overAllocationPct: Number(e.target.value) })} />
          </div>
        )}

        {wizardStep === 3 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Bind Address" value={draft.bindAddress} onChange={(e) => setDraft({ ...draft, bindAddress: e.target.value })} className="font-mono" />
            <Input label="SFTP Port" type="number" value={draft.sftpPort} onChange={(e) => setDraft({ ...draft, sftpPort: Number(e.target.value) })} className="font-mono" />
          </div>
        )}

        {wizardStep === 4 && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--sp-text-muted)' }}>
              <Terminal className="w-4 h-4" />
              <span>Run on your Ubuntu host to enroll this node. Status stays Offline until first heartbeat.</span>
            </div>
            <pre
              className="rounded-lg p-4 text-xs font-mono overflow-x-auto leading-relaxed"
              style={{ backgroundColor: 'var(--sp-console-bg)', color: '#a7f3d0', border: '1px solid var(--sp-border)' }}
            >
              {installCmd}
            </pre>
            <div>
              <Button variant="secondary" size="sm" onClick={() => handleCopy(installCmd)}>
                {copiedCmd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCmd ? 'Copied' : 'Copy Command'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
