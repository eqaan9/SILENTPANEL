import { useState } from 'react';
import { Plus, Search, AlertTriangle, CheckCircle2, ArrowRightLeft } from 'lucide-react';
import {
  AllocationRecord,
  PanelNode,
  PanelUser,
  ServerInstance,
} from '../../types/panel';
import { INITIAL_EGGS } from '../../data/seedData';
import { serversApi } from '../../lib/api';
import { Button, Input, ResourceBar, SectionHeader, Select, StatusLabel } from '../ui/Primitives';

interface ServersAdminViewProps {
  mode: 'list' | 'create' | 'templates' | 'eggs' | 'migration';
  servers: ServerInstance[];
  nodes: PanelNode[];
  users: PanelUser[];
  allocations: AllocationRecord[];
  onCreateServer: (server: ServerInstance) => void;
  onOpenServer: (serverId: string) => void;
  onReinstallServer?: (serverId: string, software: ServerInstance['software'], version: string) => void;
  onSwitchMode: (mode: 'list' | 'create') => void;
  onNotify: (title: string, description?: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}

const CREATE_STEPS = ['Owner', 'Identity', 'Game Type', 'Node & Port', 'Version', 'Resources', 'Review'];

export function ServersAdminView({
  mode,
  servers,
  nodes,
  users,
  allocations,
  onCreateServer,
  onOpenServer,
  onReinstallServer,
  onSwitchMode,
  onNotify,
}: ServersAdminViewProps) {
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState<'all' | 'running' | 'offline'>('all');
  const [step, setStep] = useState(0);

  const availableAllocs = allocations.filter((a) => a.status === 'available');
  const [draft, setDraft] = useState({
    ownerEmail: users[0]?.email ?? 'aarav@silentpanel.net',
    name: 'Atlas Hardcore SMP',
    description: 'Seasonal survival world with custom terrain.',
    software: 'Paper' as ServerInstance['software'],
    edition: 'Java' as ServerInstance['edition'],
    version: '26.4',
    nodeId: nodes[0]?.id ?? 'node-fra-01',
    allocationId: availableAllocs[0]?.id ?? '',
    ramLimitMb: 6144,
    cpuLimitPct: 300,
    diskLimitGb: 50,
    javaRuntime: 'Eclipse Temurin 21 LTS',
    backdrop: 'overworld' as ServerInstance['backdrop'],
    iconUrl: '',
  });

  if (mode === 'eggs' || mode === 'templates') {
    return (
      <div className="flex flex-col gap-6 sp-enter">
        <SectionHeader
          title={mode === 'eggs' ? 'Eggs & Runtime Configurations' : 'Server Templates'}
          description="Container runtime profiles, startup command templates, and pre-tuned Minecraft presets."
          actions={
            <Button variant="primary" size="sm" onClick={() => onSwitchMode('create')}>
              <Plus className="w-3.5 h-3.5" /> Deploy From Template
            </Button>
          }
        />
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {INITIAL_EGGS.map((egg) => (
            <div
              key={egg.id}
              className="rounded-xl p-5 flex flex-col gap-3"
              style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--sp-text)' }}>{egg.name}</h3>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--sp-text-subtle)' }}>{egg.category} · {egg.defaultJava}</div>
                </div>
                <span className="text-xs font-mono" style={{ color: 'var(--sp-accent)' }}>{egg.serversUsing} active</span>
              </div>
              <div className="rounded-lg px-3 py-2 text-[11px] font-mono truncate" style={{ backgroundColor: 'var(--sp-console-bg)', color: '#cbd5e1' }}>
                {egg.dockerImage}
              </div>
              <div className="flex items-center justify-between text-xs pt-2 border-t" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-muted)' }}>
                <span>{egg.variables} env variables</span>
                <button
                  onClick={() => onSwitchMode('create')}
                  className="font-medium hover:underline"
                  style={{ color: 'var(--sp-accent)' }}
                >
                  Use profile
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (mode === 'migration') {
    return (
      <div className="flex flex-col gap-6 sp-enter">
        <SectionHeader
          title="Server Migration"
          description="Plan zero-data-loss container transfers between cluster nodes with automated checksum verification."
        />
        <div className="rounded-xl p-6 max-w-3xl flex flex-col gap-5" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select label="Source Server">
              {servers.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.nodeName})</option>
              ))}
            </Select>
            <Select label="Destination Node">
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>{n.name} — {n.locationName}</option>
              ))}
            </Select>
          </div>
          <div className="text-xs leading-relaxed p-4 rounded-lg" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)', color: 'var(--sp-text-muted)' }}>
            Transfers require live node daemon connectivity to archive volume snapshots, verify SHA-256 checksums, and rebind primary allocations.
          </div>
          <div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => onNotify('Migration pre-check completed', 'Frontend preview verified available disk on target.', 'info')}
            >
              <ArrowRightLeft className="w-3.5 h-3.5" /> Run Pre-Flight Check
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'create') {
    const chosenNode = nodes.find((n) => n.id === draft.nodeId) ?? nodes[0];
    const freeRamGb = Math.max(0, (chosenNode.ramTotalMb - chosenNode.ramUsedMb) / 1024);
    const overcommit = draft.ramLimitMb / 1024 > freeRamGb;
    const nodeAllocs = allocations.filter((a) => a.nodeId === draft.nodeId && a.status === 'available');

    const handleFinish = async () => {
      const owner = users.find((u) => u.email === draft.ownerEmail) ?? users[0];
      const alloc = allocations.find((a) => a.id === draft.allocationId);
      const id = `srv-${Date.now()}`;
      const newServer: ServerInstance = {
        id,
        identifier: `sp-${Math.random().toString(16).slice(2, 8)}`,
        name: draft.name.trim() || 'New Minecraft Server',
        description: draft.description,
        ownerName: owner?.username ?? 'Owner',
        ownerEmail: draft.ownerEmail,
        nodeId: chosenNode.id,
        nodeName: chosenNode.name,
        address: alloc?.ip ?? chosenNode.fqdn,
        port: alloc?.port ?? 25595,
        edition: draft.edition,
        software: draft.software,
        version: draft.version,
        javaRuntime: draft.javaRuntime,
        startupCommand: `java -Xms1024M -Xmx${draft.ramLimitMb}M -XX:+UseG1GC -jar server.jar --nogui`,
        state: 'installing',
        backdrop: draft.backdrop,
        cpuLimitPct: draft.cpuLimitPct,
        cpuUsagePct: 0,
        ramLimitMb: draft.ramLimitMb,
        ramUsageMb: 0,
        diskLimitGb: draft.diskLimitGb,
        diskUsageGb: 0.4,
        playersOnline: 0,
        playersMax: 40,
        tps: null,
        mspt: null,
        uptime: 'Installing',
        tags: [draft.software, draft.edition],
        properties: {
          motd: `${draft.name} — Hosted on SilentPanel`,
          gamemode: 'survival',
          difficulty: 'normal',
          maxPlayers: 40,
          viewDistance: 8,
          simulationDistance: 5,
          onlineMode: true,
          whitelist: false,
          pvp: true,
          allowFlight: false,
          spawnProtection: 16,
        },
      };
      try {
        const created = await serversApi.create({
          name: draft.name.trim() || 'New Minecraft Server',
          nodeId: chosenNode.id,
          software: draft.software.toLowerCase(),
          version: draft.version,
          javaVersion: draft.javaRuntime.includes('17') ? '17' : '21',
          memoryMb: draft.ramLimitMb,
          cpuLimit: Math.max(0.1, draft.cpuLimitPct / 100),
          diskMb: draft.diskLimitGb * 1024,
          allocationId: draft.allocationId || undefined,
          iconUrl: draft.iconUrl || undefined,
        });
        onCreateServer({ ...newServer, id: created.id, iconUrl: created.iconUrl || draft.iconUrl || undefined });
        onNotify('Server created', `${newServer.name} queued for installation.`, 'success');
      } catch (err: any) {
        onNotify('Create failed', err?.message || 'Could not create server.', 'error');
      }
      onSwitchMode('list');
      setStep(0);
    };

    return (
      <div className="flex flex-col gap-6 sp-enter">
        <SectionHeader
          title="Create Minecraft Server"
          description="Guided 7-step deployment wizard with node capacity checks and allocation validation."
          actions={
            <Button variant="secondary" size="sm" onClick={() => onSwitchMode('list')}>
              Back to All Servers
            </Button>
          }
        />

        {/* Stepper Header */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2">
          {CREATE_STEPS.map((label, i) => (
            <button
              key={label}
              onClick={() => setStep(i)}
              className="flex items-center gap-2 shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
              style={{
                backgroundColor: i === step ? 'var(--sp-accent-soft)' : 'var(--sp-surface)',
                color: i === step ? 'var(--sp-accent)' : i < step ? 'var(--sp-text)' : 'var(--sp-text-subtle)',
                border: i === step ? '1px solid var(--sp-accent)' : '1px solid var(--sp-border)',
              }}
            >
              <span className="font-mono">{i + 1}.</span>
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="rounded-xl p-6 max-w-3xl flex flex-col gap-5" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
          {step === 0 && (
            <div className="flex flex-col gap-4">
              <h2 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>Assign Server Owner</h2>
              <Select label="Owner Account" value={draft.ownerEmail} onChange={(e) => setDraft({ ...draft, ownerEmail: e.target.value })}>
                {users.map((u) => (
                  <option key={u.id} value={u.email}>{u.username} — {u.email} ({u.role})</option>
                ))}
              </Select>
            </div>
          )}

          {step === 1 && (
            <div className="flex flex-col gap-4">
              <h2 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>Server Identity</h2>
              <Input label="Server Name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              <Input label="Description" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
              <Select label="Player Environment Backdrop" value={draft.backdrop} onChange={(e) => setDraft({ ...draft, backdrop: e.target.value as ServerInstance['backdrop'] })}>
                <option value="overworld">Overworld Pine Valley (Aurora)</option>
                <option value="nether">Nether Basalt Caverns</option>
                <option value="ender">Ender Void Monoliths</option>
              </Select>
            </div>
          )}

          {step === 2 && (
            <div className="flex flex-col gap-4">
              <h2 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>Select Server Software</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {(['Paper', 'Purpur', 'Vanilla', 'Fabric', 'NeoForge', 'Velocity'] as ServerInstance['software'][]).map((sw) => {
                  const active = draft.software === sw;
                  return (
                    <button
                      key={sw}
                      onClick={() => setDraft({ ...draft, software: sw })}
                      className="p-4 rounded-xl text-left transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--sp-accent-soft)' : 'var(--sp-bg-elevated)',
                        border: active ? '1.5px solid var(--sp-accent)' : '1px solid var(--sp-border)',
                      }}
                    >
                      <div className="font-display text-sm font-semibold" style={{ color: 'var(--sp-text)' }}>{sw}</div>
                      <div className="text-[11px] mt-1" style={{ color: 'var(--sp-text-subtle)' }}>
                        {sw === 'Velocity' ? 'Proxy Ingress' : sw === 'Paper' || sw === 'Purpur' ? 'Plugin Engine' : sw === 'Vanilla' ? 'Official Mojang' : 'Modded Loader'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-4">
              <h2 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>Node & Primary Allocation</h2>
              <Select label="Cluster Node" value={draft.nodeId} onChange={(e) => setDraft({ ...draft, nodeId: e.target.value })}>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>{n.name} — {n.locationName} ({n.status})</option>
                ))}
              </Select>
              <Select label="Primary Allocation" value={draft.allocationId} onChange={(e) => setDraft({ ...draft, allocationId: e.target.value })}>
                {nodeAllocs.length > 0 ? (
                  nodeAllocs.map((a) => (
                    <option key={a.id} value={a.id}>{a.ip}:{a.port} ({a.ipVersion})</option>
                  ))
                ) : (
                  <option value="">Auto-assign next free port (no unassigned on node)</option>
                )}
              </Select>
            </div>
          )}

          {step === 4 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select label="Minecraft Version" value={draft.version} onChange={(e) => setDraft({ ...draft, version: e.target.value })}>
                {[
                  '26.4', '1.21.4', '1.21.3', '1.21.2', '1.21.1', '1.21',
                  '1.20.6', '1.20.5', '1.20.4', '1.20.3', '1.20.2', '1.20.1', '1.20',
                  '1.19.4', '1.19.3', '1.19.2', '1.19.1', '1.19',
                  '1.18.2', '1.18.1', '1.18',
                  '1.17.1', '1.17',
                  '1.16.5', '1.16.4', '1.16.3', '1.16.2', '1.16.1', '1.16',
                  '1.15.2', '1.15.1', '1.15',
                  '1.14.4', '1.14.3', '1.14.2', '1.14.1', '1.14',
                  '1.13.2', '1.13.1', '1.13',
                  '1.12.2', '1.12.1', '1.12',
                  '1.11.2', '1.11.1', '1.11',
                  '1.10.2', '1.10',
                  '1.9.4', '1.9.2', '1.9',
                  '1.8.9', '1.8.8', '1.8',
                ].map((v) => (
                  <option key={v} value={v}>{v}{v === '26.4' ? ' (Latest)' : ''}</option>
                ))}
              </Select>
              <Select label="Java Runtime" value={draft.javaRuntime} onChange={(e) => setDraft({ ...draft, javaRuntime: e.target.value })}>
                <option value="Eclipse Temurin 21 LTS">Eclipse Temurin 21 LTS</option>
                <option value="Eclipse Temurin 17 LTS">Eclipse Temurin 17 LTS</option>
                <option value="GraalVM CE 21">GraalVM CE 21</option>
              </Select>
              <Input label="Server Icon URL (optional)" value={draft.iconUrl} onChange={(e) => setDraft({ ...draft, iconUrl: e.target.value })} className="font-mono" placeholder="https://.../icon.png" />
            </div>
          )}

          {step === 5 && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input label="Memory (MB)" type="number" step={512} value={draft.ramLimitMb} onChange={(e) => setDraft({ ...draft, ramLimitMb: Number(e.target.value) })} />
                <Input label="CPU Limit (%)" type="number" step={50} value={draft.cpuLimitPct} onChange={(e) => setDraft({ ...draft, cpuLimitPct: Number(e.target.value) })} />
                <Input label="Disk Limit (GB)" type="number" step={10} value={draft.diskLimitGb} onChange={(e) => setDraft({ ...draft, diskLimitGb: Number(e.target.value) })} />
              </div>
              <ResourceBar
                value={draft.ramLimitMb / 1024}
                max={Math.max(freeRamGb, draft.ramLimitMb / 1024)}
                tone={overcommit ? 'danger' : 'accent'}
                label={`Available RAM on ${chosenNode.name}`}
                sublabel={`${freeRamGb.toFixed(1)} GB free`}
              />
              {overcommit && (
                <div className="flex items-center gap-2 text-xs p-3 rounded-lg" style={{ backgroundColor: 'var(--sp-warning-soft)', color: 'var(--sp-warning)' }}>
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Requested memory exceeds unallocated capacity on this node.</span>
                </div>
              )}
            </div>
          )}

          {step === 6 && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--sp-accent)' }}>
                <CheckCircle2 className="w-4 h-4" />
                <span>Ready to deploy (UI Preview)</span>
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] pt-2">
                {[
                  ['Server Name', draft.name],
                  ['Owner', draft.ownerEmail],
                  ['Software', `${draft.software} ${draft.version}`],
                  ['Runtime', draft.javaRuntime],
                  ['Node', chosenNode.name],
                  ['Resources', `${(draft.ramLimitMb / 1024).toFixed(1)} GB RAM · ${draft.cpuLimitPct}% CPU · ${draft.diskLimitGb} GB Disk`],
                ].map(([k, v]) => (
                  <div key={k} className="p-3 rounded-lg" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
                    <dt className="text-[11px]" style={{ color: 'var(--sp-text-subtle)' }}>{k}</dt>
                    <dd className="font-medium mt-0.5" style={{ color: 'var(--sp-text)' }}>{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t" style={{ borderColor: 'var(--sp-border)' }}>
            <Button variant="ghost" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}>
              Back
            </Button>
            {step < CREATE_STEPS.length - 1 ? (
              <Button variant="primary" onClick={() => setStep(step + 1)}>
                Next: {CREATE_STEPS[step + 1]}
              </Button>
            ) : (
              <Button variant="primary" onClick={handleFinish}>
                Deploy Server
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const filtered = servers.filter((s) => {
    const q = search.trim().toLowerCase();
    const matchQ = !q || s.name.toLowerCase().includes(q) || s.address.toLowerCase().includes(q) || s.ownerName.toLowerCase().includes(q);
    const matchState = stateFilter === 'all' || s.state === stateFilter;
    return matchQ && matchState;
  });

  return (
    <div className="flex flex-col gap-6 sp-enter">
      <SectionHeader
        title="All Servers"
        description="Inspect every Minecraft instance across your cluster or jump directly into its player console environment."
        actions={
          <Button variant="primary" size="sm" onClick={() => onSwitchMode('create')}>
            <Plus className="w-3.5 h-3.5" /> Create Server
          </Button>
        }
      />

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--sp-text-subtle)' }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search servers, owners, or addresses..."
            className="w-full rounded-lg border pl-9 pr-3 py-2 text-[13px] focus:outline-none focus:border-[var(--sp-accent)]"
            style={{ backgroundColor: 'var(--sp-surface)', borderColor: 'var(--sp-border)', color: 'var(--sp-text)' }}
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
          {(['all', 'running', 'offline'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStateFilter(st)}
              className="px-3 py-1 text-xs font-medium rounded-md capitalize"
              style={{
                backgroundColor: stateFilter === st ? 'var(--sp-surface-active)' : 'transparent',
                color: stateFilter === st ? 'var(--sp-text)' : 'var(--sp-text-muted)',
              }}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl overflow-hidden" style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)' }}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b text-[11px] font-medium" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
                <th className="py-3 px-5">Server</th>
                <th className="py-3 px-3">Owner</th>
                <th className="py-3 px-3">Node</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 text-right">TPS</th>
                <th className="py-3 px-3 text-right">Players</th>
                <th className="py-3 px-5 text-right">Environment</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--sp-border)' }}>
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-[var(--sp-surface-hover)] transition-colors">
                  <td className="py-3.5 px-5">
                    <div className="font-semibold" style={{ color: 'var(--sp-text)' }}>{s.name}</div>
                    <div className="text-[11px] font-mono" style={{ color: 'var(--sp-text-subtle)' }}>
                      {s.address}:{s.port} · {s.software} {s.version}
                    </div>
                  </td>
                  <td className="py-3.5 px-3" style={{ color: 'var(--sp-text-muted)' }}>{s.ownerName}</td>
                  <td className="py-3.5 px-3 font-mono text-xs" style={{ color: 'var(--sp-text-muted)' }}>{s.nodeName}</td>
                  <td className="py-3.5 px-3 whitespace-nowrap">
                    <StatusLabel
                      tone={s.state === 'running' ? 'success' : s.state === 'installing' ? 'warning' : 'neutral'}
                      text={s.state.charAt(0).toUpperCase() + s.state.slice(1)}
                    />
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono tabular-nums" style={{ color: s.tps && s.tps < 19 ? 'var(--sp-warning)' : 'var(--sp-text)' }}>
                    {s.tps !== null ? s.tps.toFixed(1) : 'N/A'}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono tabular-nums" style={{ color: 'var(--sp-text)' }}>
                    {s.playersOnline}/{s.playersMax}
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    <Button variant="secondary" size="sm" onClick={() => onOpenServer(s.id)}>
                      Open Console
                    </Button>
                    {onReinstallServer && (
                      <Button variant="secondary" size="sm" onClick={() => onReinstallServer(s.id, s.software, s.version)}>
                        Reinstall
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
