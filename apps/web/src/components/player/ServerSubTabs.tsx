import { useState } from 'react';
import { aiApi } from '../../lib/api';
import {
  Plus,
  RotateCcw,
  Trash2,
  Lock,
  Unlock,
  Play,
  Shield,
  Ban,
  UserX,
  Check,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  BackupEntry,
  PlayerRecord,
  ScheduleTask,
  ServerInstance,
} from '../../types/panel';
import {
  Button,
  ConfirmDialog,
  Input,
  Modal,
  Select,
  StatusLabel,
  Toggle,
  formatBytes,
} from '../ui/Primitives';
import { serversApi } from '../../lib/api';

/* ====================== BACKUPS TAB ====================== */
export function BackupsTab({
  server,
  backups,
  onCreateBackup,
  onDeleteBackup,
  onToggleLock,
  onNotify,
}: {
  server: ServerInstance;
  backups: BackupEntry[];
  onCreateBackup: (name: string) => void;
  onDeleteBackup: (id: string) => void;
  onToggleLock: (id: string) => void;
  onNotify: (title: string, description?: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState(`manual-${new Date().toISOString().slice(0, 10)}`);
  const [restoreTarget, setRestoreTarget] = useState<BackupEntry | null>(null);

  const serverBackups = backups.filter((b) => b.serverId === server.id);

  return (
    <div className="flex flex-col gap-4 sp-enter">
      <div className="p-4 rounded-xl sp-glass flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--sp-text)' }}>
            World & Config Snapshots
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--sp-text-muted)' }}>
            Local NVMe & S3-compatible archive retention. Restore always asks for confirmation before touching world data.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="w-3.5 h-3.5" /> Create Backup
        </Button>
      </div>

      <div className="rounded-xl overflow-hidden sp-glass">
        {serverBackups.length === 0 ? (
          <div className="p-10 text-center text-[13px]" style={{ color: 'var(--sp-text-muted)' }}>
            No backups recorded for this server yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b text-[11px]" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
                  <th className="py-3 px-5">Archive Name</th>
                  <th className="py-3 px-3">Storage</th>
                  <th className="py-3 px-3">Size</th>
                  <th className="py-3 px-3">Checksum</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--sp-border)' }}>
                {serverBackups.map((b) => (
                  <tr key={b.id} className="hover:bg-[var(--sp-surface-hover)]">
                    <td className="py-3 px-5">
                      <div className="font-mono text-xs font-medium" style={{ color: 'var(--sp-text)' }}>{b.name}</div>
                      <div className="text-[11px]" style={{ color: 'var(--sp-text-subtle)' }}>{b.createdAt} · {b.type}</div>
                    </td>
                    <td className="py-3 px-3 text-xs" style={{ color: 'var(--sp-text-muted)' }}>{b.storage}</td>
                    <td className="py-3 px-3 font-mono tabular-nums text-xs" style={{ color: 'var(--sp-text)' }}>{formatBytes(b.sizeBytes)}</td>
                    <td className="py-3 px-3 font-mono text-[11px]" style={{ color: 'var(--sp-text-subtle)' }}>{b.checksum}</td>
                    <td className="py-3 px-3"><StatusLabel tone="success" text={b.status} /></td>
                    <td className="py-3 px-5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => onToggleLock(b.id)} title={b.locked ? 'Unlock' : 'Lock'}>
                          {b.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => setRestoreTarget(b)}>
                          <RotateCcw className="w-3.5 h-3.5" /> Restore
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={b.locked}
                          onClick={() => onDeleteBackup(b.id)}
                          title={b.locked ? 'Locked archive cannot be deleted' : 'Delete backup'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Manual Backup"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                onCreateBackup(name.trim() || `manual-${Date.now()}`);
                setCreateOpen(false);
              }}
            >
              Start Snapshot
            </Button>
          </>
        }
      >
        <Input label="Snapshot Label" value={name} onChange={(e) => setName(e.target.value)} className="font-mono" />
      </Modal>

      <ConfirmDialog
        open={Boolean(restoreTarget)}
        onClose={() => setRestoreTarget(null)}
        onConfirm={() => {
          onNotify('Restore queued (UI preview)', `Archive "${restoreTarget?.name}" confirmed for restore.`, 'warning');
        }}
        title="Restore world backup?"
        message={`Restoring "${restoreTarget?.name}" will stop ${server.name} and overwrite existing world files with the archived snapshot. Make sure a recent backup is saved first.`}
        confirmText="Confirm Restore"
        danger
      />
    </div>
  );
}

/* ====================== SCHEDULES TAB ====================== */
export function SchedulesTab({
  schedules,
  onToggleSchedule,
  onAddSchedule,
  onNotify,
}: {
  schedules: ScheduleTask[];
  onToggleSchedule: (id: string) => void;
  onAddSchedule: (name: string, action: ScheduleTask['action'], cron: string, payload: string) => void;
  onNotify: (title: string, description?: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [action, setAction] = useState<ScheduleTask['action']>('command');
  const [cron, setCron] = useState('0 */6 * * *');
  const [payload, setPayload] = useState('say World save starting...');

  return (
    <div className="flex flex-col gap-4 sp-enter">
      <div className="p-4 rounded-xl sp-glass flex items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--sp-text)' }}>
            Automated Schedules
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--sp-text-muted)' }}>
            Cron-powered restarts, nightly backups, and console commands.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="w-3.5 h-3.5" /> New Schedule
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {schedules.map((s) => (
          <div key={s.id} className="rounded-xl p-5 sp-glass flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-display text-sm font-semibold" style={{ color: 'var(--sp-text)' }}>{s.name}</div>
                <div className="text-xs font-mono mt-0.5" style={{ color: 'var(--sp-text-subtle)' }}>{s.cron} · {s.humanSchedule}</div>
              </div>
              <Toggle checked={s.enabled} onChange={() => onToggleSchedule(s.id)} />
            </div>
            <div className="rounded-lg px-3 py-2 font-mono text-xs" style={{ backgroundColor: 'var(--sp-console-bg)', color: '#cbd5e1' }}>
              {s.action}: {s.payload}
            </div>
            <div className="flex items-center justify-between text-[11px] pt-2 border-t" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
              <span>Next: {s.enabled ? s.nextRun : 'Paused'}</span>
              <button
                onClick={() => onNotify('Task triggered (preview)', `Executed "${s.name}" locally.`, 'info')}
                className="inline-flex items-center gap-1 font-medium hover:underline"
                style={{ color: 'var(--sp-accent)' }}
              >
                <Play className="w-3 h-3" /> Run now
              </button>
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Scheduled Task"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!name.trim()) return;
                onAddSchedule(name.trim(), action, cron.trim(), payload.trim());
                setName('');
                setModalOpen(false);
              }}
            >
              Save Schedule
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Input label="Task Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="6-Hour World Announcement" />
          <Select label="Action" value={action} onChange={(e) => setAction(e.target.value as ScheduleTask['action'])}>
            <option value="command">Run Console Command</option>
            <option value="restart">Restart Server</option>
            <option value="backup">Create Backup</option>
            <option value="maintenance">Maintenance Task</option>
          </Select>
          <Input label="Cron Expression" value={cron} onChange={(e) => setCron(e.target.value)} className="font-mono" />
          <Input label="Command / Payload" value={payload} onChange={(e) => setPayload(e.target.value)} className="font-mono" />
        </div>
      </Modal>
    </div>
  );
}

/* ====================== PLAYERS TAB ====================== */
export function PlayersTab({
  players,
  onAction,
}: {
  players: PlayerRecord[];
  onAction: (playerId: string, action: 'op' | 'deop' | 'ban' | 'unban' | 'kick') => void;
}) {
  const [filter, setFilter] = useState<'all' | 'online' | 'op' | 'whitelisted' | 'banned'>('all');
  const shown = filter === 'all' ? players : players.filter((p) => p.role === filter);

  return (
    <div className="flex flex-col gap-4 sp-enter">
      <div className="p-4 rounded-xl sp-glass flex items-center gap-1 overflow-x-auto">
        {(['all', 'online', 'op', 'whitelisted', 'banned'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className="px-3 py-1.5 rounded-lg text-xs font-medium capitalize whitespace-nowrap"
            style={{
              backgroundColor: filter === f ? 'var(--sp-accent)' : 'transparent',
              color: filter === f ? 'var(--sp-accent-fg)' : 'var(--sp-text-muted)',
            }}
          >
            {f === 'op' ? 'Operators' : f}
          </button>
        ))}
      </div>

      <div className="rounded-xl overflow-hidden sp-glass">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b text-[11px]" style={{ borderColor: 'var(--sp-border)', color: 'var(--sp-text-subtle)' }}>
                <th className="py-3 px-5">Player</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">World</th>
                <th className="py-3 px-3 text-right">Ping</th>
                <th className="py-3 px-3 text-right">Playtime</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--sp-border)' }}>
              {shown.map((p) => (
                <tr key={p.id} className="hover:bg-[var(--sp-surface-hover)]">
                  <td className="py-3 px-5">
                    <div className="flex items-center gap-3">
                      <span
                        className="w-7 h-7 rounded-md font-mono text-xs font-bold flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: p.role === 'banned' ? 'var(--sp-danger-soft)' : 'var(--sp-accent-soft)',
                          color: p.role === 'banned' ? 'var(--sp-danger)' : 'var(--sp-accent)',
                        }}
                      >
                        {p.username.slice(0, 2).toUpperCase()}
                      </span>
                      <div>
                        <div className="font-medium" style={{ color: 'var(--sp-text)' }}>{p.username}</div>
                        <div className="text-[11px] font-mono" style={{ color: 'var(--sp-text-subtle)' }}>{p.uuid}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <StatusLabel
                      tone={p.role === 'op' ? 'accent' : p.role === 'online' ? 'success' : p.role === 'banned' ? 'danger' : 'neutral'}
                      text={p.role === 'op' ? 'Operator' : p.role}
                    />
                  </td>
                  <td className="py-3 px-3 font-mono text-xs" style={{ color: 'var(--sp-text-muted)' }}>{p.world ?? '—'}</td>
                  <td className="py-3 px-3 text-right font-mono text-xs" style={{ color: 'var(--sp-text)' }}>{p.pingMs ? `${p.pingMs}ms` : '—'}</td>
                  <td className="py-3 px-3 text-right font-mono text-xs" style={{ color: 'var(--sp-text-muted)' }}>{p.playtime}</td>
                  <td className="py-3 px-5 text-right">
                    <div className="inline-flex items-center gap-1">
                      {p.role === 'banned' ? (
                        <Button variant="secondary" size="sm" onClick={() => onAction(p.id, 'unban')}>Unban</Button>
                      ) : (
                        <>
                          <Button variant="ghost" size="sm" onClick={() => onAction(p.id, p.role === 'op' ? 'deop' : 'op')}>
                            <Shield className="w-3.5 h-3.5" /> {p.role === 'op' ? 'De-Op' : 'Op'}
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => onAction(p.id, 'kick')} title="Kick player">
                            <UserX className="w-3.5 h-3.5" />
                          </Button>
                          <Button variant="danger" size="sm" onClick={() => onAction(p.id, 'ban')}>
                            <Ban className="w-3.5 h-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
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

/* ====================== SETTINGS TAB (split sections!) ====================== */
export function ServerSettingsTab({
  server,
  onUpdateServer,
  onNotify,
}: {
  server: ServerInstance;
  onUpdateServer: (patch: Partial<ServerInstance>) => void;
  onNotify: (title: string, description?: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}) {
  const [section, setSection] = useState<'minecraft' | 'general' | 'startup' | 'network' | 'resources' | 'subusers'>('minecraft');
  const [props, setProps] = useState(server.properties);
  const [name, setName] = useState(server.name);
  const [motd, setMotd] = useState(server.properties.motd);
  const [startupCmd, setStartupCmd] = useState(server.startupCommand);
  const [software, setSoftware] = useState(server.software);
  const [version, setVersion] = useState(server.version);
  const [iconUrl, setIconUrl] = useState(server.iconUrl || '');

  const sections: { id: typeof section; label: string }[] = [
    { id: 'minecraft', label: 'server.properties' },
    { id: 'general', label: 'General' },
    { id: 'startup', label: 'Startup & Java' },
    { id: 'network', label: 'Network' },
    { id: 'resources', label: 'Resources' },
    { id: 'subusers', label: 'Subusers' },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sp-enter">
      <div className="lg:col-span-3 flex lg:flex-col gap-1 overflow-x-auto p-2 rounded-xl sp-glass h-fit">
        {sections.map((s) => (
          <button
            key={s.id}
            onClick={() => setSection(s.id)}
            className="text-left px-3 py-2 rounded-lg text-[13px] font-medium whitespace-nowrap transition-colors"
            style={{
              backgroundColor: section === s.id ? 'var(--sp-surface-active)' : 'transparent',
              color: section === s.id ? 'var(--sp-accent)' : 'var(--sp-text-muted)',
            }}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="lg:col-span-9 rounded-xl p-6 sp-glass flex flex-col gap-5">
        {section === 'minecraft' && (
          <>
            <div>
              <h3 className="font-display text-base font-semibold" style={{ color: 'var(--sp-text)' }}>Minecraft server.properties</h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--sp-text-muted)' }}>Visual editor replacing manual key/value edits.</p>
            </div>
            <Input label="MOTD (Server List Message)" value={motd} onChange={(e) => setMotd(e.target.value)} />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Select label="Gamemode" value={props.gamemode} onChange={(e) => setProps({ ...props, gamemode: e.target.value as typeof props.gamemode })}>
                <option value="survival">Survival</option>
                <option value="creative">Creative</option>
                <option value="adventure">Adventure</option>
                <option value="spectator">Spectator</option>
              </Select>
              <Select label="Difficulty" value={props.difficulty} onChange={(e) => setProps({ ...props, difficulty: e.target.value as typeof props.difficulty })}>
                <option value="peaceful">Peaceful</option>
                <option value="easy">Easy</option>
                <option value="normal">Normal</option>
                <option value="hard">Hard</option>
              </Select>
              <Input label="Max Players" type="number" value={props.maxPlayers} onChange={(e) => setProps({ ...props, maxPlayers: Number(e.target.value) })} />
              <Input label="View Distance (Chunks)" type="number" value={props.viewDistance} onChange={(e) => setProps({ ...props, viewDistance: Number(e.target.value) })} />
              <Input label="Simulation Distance" type="number" value={props.simulationDistance} onChange={(e) => setProps({ ...props, simulationDistance: Number(e.target.value) })} />
              <Input label="Spawn Protection" type="number" value={props.spawnProtection} onChange={(e) => setProps({ ...props, spawnProtection: Number(e.target.value) })} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t" style={{ borderColor: 'var(--sp-border)' }}>
              <Toggle checked={props.onlineMode} onChange={(v) => setProps({ ...props, onlineMode: v })} label="Online Mode" description="Verify Mojang authentication tokens." />
              <Toggle checked={props.whitelist} onChange={(v) => setProps({ ...props, whitelist: v })} label="Whitelist" description="Allow only listed players to join." />
              <Toggle checked={props.pvp} onChange={(v) => setProps({ ...props, pvp: v })} label="PvP Combat" description="Permit player-vs-player damage." />
              <Toggle checked={props.allowFlight} onChange={(v) => setProps({ ...props, allowFlight: v })} label="Allow Flight" description="Useful for modded packs and elytra lobbies." />
            </div>
            <div>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  onUpdateServer({ properties: { ...props, motd }, playersMax: props.maxPlayers });
                  onNotify('server.properties saved', 'Updated in local browser preview.', 'success');
                }}
              >
                Save Properties
              </Button>
            </div>
          </>
        )}

        {section === 'general' && (
          <>
            <Input label="Server Name" value={name} onChange={(e) => setName(e.target.value)} />
            <Select
              label="Minecraft Software"
              value={software}
              onChange={(e) => setSoftware(e.target.value as ServerInstance['software'])}
            >
              {(['Paper', 'Purpur', 'Vanilla', 'Fabric', 'NeoForge', 'Velocity'] as ServerInstance['software'][]).map((sw) => (
                <option key={sw} value={sw}>{sw}</option>
              ))}
            </Select>
            <Select label="Minecraft Version" value={version} onChange={(e) => setVersion(e.target.value)}>
              {['26.4','1.21.4','1.21.1','1.20.4','1.20.1','1.19.4','1.18.2','1.17.1','1.16.5','1.12.2','1.8.9'].map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </Select>
            <Input label="Server Icon URL (optional)" value={iconUrl} onChange={(e) => setIconUrl(e.target.value)} />
            <Select
              label="Environment Backdrop Artwork"
              value={server.backdrop}
              onChange={(e) => onUpdateServer({ backdrop: e.target.value as ServerInstance['backdrop'] })}
            >
              <option value="overworld">Overworld Pine Valley (Aurora)</option>
              <option value="nether">Nether Basalt Caverns</option>
              <option value="ender">Ender Void Monoliths</option>
            </Select>
            <div className="flex gap-2">
              <Button variant="primary" size="sm" onClick={() => { onUpdateServer({ name }); onNotify('Server updated', 'Identity saved.', 'success'); }}>
                Save General Settings
              </Button>
              <Button variant="secondary" size="sm" onClick={async () => {
                try {
                  await serversApi.updateSettings(server.id, { software: software.toLowerCase(), version, iconUrl: iconUrl || undefined });
                  onUpdateServer({ software, version, iconUrl: iconUrl || undefined });
                  onNotify('Software updated', `${software} ${version} saved.`, 'success');
                } catch (err: any) {
                  onNotify('Update failed', err?.message || 'Could not update software.', 'error');
                }
              }}>
                Save Software & Icon
              </Button>
            </div>
          </>
        )}

        {section === 'startup' && (
          <>
            <Input label="Java Runtime" defaultValue={server.javaRuntime} readOnly />
            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium" style={{ color: 'var(--sp-text-muted)' }}>Startup Command</label>
              <textarea
                value={startupCmd}
                onChange={(e) => setStartupCmd(e.target.value)}
                rows={4}
                className="w-full rounded-lg border p-3 font-mono text-xs focus:outline-none focus:border-[var(--sp-accent)]"
                style={{ backgroundColor: 'var(--sp-console-bg)', borderColor: 'var(--sp-border-strong)', color: '#a7f3d0' }}
              />
            </div>
            <div>
              <Button variant="primary" size="sm" onClick={() => { onUpdateServer({ startupCommand: startupCmd }); onNotify('Startup command saved', 'Applies on next server restart.', 'success'); }}>
                Save Startup Command
              </Button>
            </div>
          </>
        )}

        {section === 'network' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="p-4 rounded-lg" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
              <div className="text-xs" style={{ color: 'var(--sp-text-subtle)' }}>Primary Allocation</div>
              <div className="font-mono mt-1 font-semibold" style={{ color: 'var(--sp-text)' }}>{server.address}:{server.port}</div>
            </div>
            <div className="p-4 rounded-lg" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
              <div className="text-xs" style={{ color: 'var(--sp-text-subtle)' }}>Assigned Node</div>
              <div className="font-mono mt-1 font-semibold" style={{ color: 'var(--sp-text)' }}>{server.nodeName}</div>
            </div>
          </div>
        )}

        {section === 'resources' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
            <div className="p-4 rounded-lg" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
              <div className="text-xs" style={{ color: 'var(--sp-text-subtle)' }}>CPU Limit</div>
              <div className="font-mono mt-1 text-lg font-bold" style={{ color: 'var(--sp-text)' }}>{server.cpuLimitPct}%</div>
            </div>
            <div className="p-4 rounded-lg" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
              <div className="text-xs" style={{ color: 'var(--sp-text-subtle)' }}>Memory Limit</div>
              <div className="font-mono mt-1 text-lg font-bold" style={{ color: 'var(--sp-text)' }}>{(server.ramLimitMb / 1024).toFixed(0)} GB</div>
            </div>
            <div className="p-4 rounded-lg" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
              <div className="text-xs" style={{ color: 'var(--sp-text-subtle)' }}>Disk Quota</div>
              <div className="font-mono mt-1 text-lg font-bold" style={{ color: 'var(--sp-text)' }}>{server.diskLimitGb} GB</div>
            </div>
          </div>
        )}

        {section === 'subusers' && (
          <div className="flex flex-col gap-3">
            <p className="text-xs" style={{ color: 'var(--sp-text-muted)' }}>
              Delegate scoped console, file, or backup access without sharing administrator credentials.
            </p>
            <div className="p-4 rounded-lg flex items-center justify-between" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
              <div>
                <div className="text-sm font-medium" style={{ color: 'var(--sp-text)' }}>MiraBuilds</div>
                <div className="text-xs font-mono" style={{ color: 'var(--sp-text-subtle)' }}>console.view · files.read · backups.create</div>
              </div>
              <StatusLabel tone="success" text="Active" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ====================== AI ASSISTANT UI PREVIEW ====================== */
export function AssistantTab({
  server,
  onNotify,
}: {
  server: ServerInstance;
  onNotify: (title: string, description?: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}) {
  const [prompt, setPrompt] = useState('');
  const [appliedDiff, setAppliedDiff] = useState(false);
  const [provider, setProvider] = useState('openai');
  const [model, setModel] = useState('gpt-4o-mini');
  const [baseUrl, setBaseUrl] = useState('https://api.openai.com/v1');
  const [apiKey, setApiKey] = useState('');
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sp-enter">
      <div className="lg:col-span-8 rounded-xl sp-glass flex flex-col min-h-[460px] overflow-hidden">
        <div className="px-5 py-3.5 border-b flex items-center justify-between gap-2" style={{ borderColor: 'var(--sp-border)' }}>
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4" style={{ color: 'var(--sp-accent)' }} />
            <span className="font-display text-sm font-semibold" style={{ color: 'var(--sp-text)' }}>
              Server Assistant Interface
            </span>
          </div>
          <span className="text-[11px] font-mono" style={{ color: 'var(--sp-text-subtle)' }}>
            UI Design Preview · No live LLM connected
          </span>
        </div>

        <div className="flex-1 p-5 flex flex-col gap-4 overflow-y-auto">
          <div className="self-end max-w-md rounded-xl px-4 py-2.5 text-[13px]" style={{ backgroundColor: 'var(--sp-accent-soft)', color: 'var(--sp-text)' }}>
            Why did I see a brief Watchdog GC pause on {server.name}?
          </div>

          <div className="max-w-xl rounded-xl p-4 flex flex-col gap-3" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)' }}>
            <p className="text-[13px] leading-relaxed" style={{ color: 'var(--sp-text-muted)' }}>
              This preview demonstrates how SilentPanel presents contextual diagnostics alongside proposed, confirmation-gated configuration changes. Connect a Gemini or OpenAI-compatible key in <strong style={{ color: 'var(--sp-text)' }}>Admin → AI Configuration</strong> when wiring your backend.
            </p>
            <div className="rounded-lg p-3 font-mono text-xs" style={{ backgroundColor: 'var(--sp-console-bg)', color: '#cbd5e1' }}>
              <div className="text-slate-500 mb-1">Proposed diff: server.properties</div>
              <div className="text-rose-400">- simulation-distance=6</div>
              <div className="text-emerald-400">+ simulation-distance=5</div>
            </div>
            <div className="flex items-center gap-2">
              {appliedDiff ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--sp-accent)' }}>
                  <Check className="w-3.5 h-3.5" /> Diff confirmed in preview
                </span>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setAppliedDiff(true);
                    onNotify('Proposed change confirmed', 'Displayed approval workflow without calling an external API.', 'success');
                  }}
                >
                  Approve & Apply Change
                </Button>
              )}
            </div>
          </div>
        </div>

        {reply && (
          <div className="mx-5 mb-3 rounded-lg p-3 text-[13px] whitespace-pre-wrap" style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)', color: 'var(--sp-text)' }}>
            {reply}
          </div>
        )}
        <div className="p-3 border-t flex items-center gap-2" style={{ borderColor: 'var(--sp-border)' }}>
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask about crash logs, plugins, or TPS (UI preview)..."
            className="flex-1 bg-transparent px-3 py-2 text-[13px] focus:outline-none"
            style={{ color: 'var(--sp-text)' }}
          />
          <Button
            variant="primary"
            size="sm"
            onClick={async () => {
              const msg = prompt.trim();
              if (!msg) return;
              setPrompt('');
              setSending(true);
              try {
                const res = await aiApi.chat({ message: msg, serverId: server.id, provider, model, baseUrl, apiKey });
                setReply(res.reply);
                onNotify('Assistant reply', 'Received response.', 'success');
              } catch (err: any) {
                setReply(`Error: ${err?.message || 'Check provider configuration.'}`);
                onNotify('Assistant failed', err?.message || 'Check provider configuration.', 'error');
              } finally {
                setSending(false);
              }
            }}
          >
            <Send className="w-3.5 h-3.5" /> {sending ? 'Sending...' : 'Send'}
          </Button>
        </div>
      </div>

      <div className="lg:col-span-4 flex flex-col gap-4">
        <div className="rounded-xl p-5 sp-glass flex flex-col gap-3">
          <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--sp-text)' }}>
            AI Provider Configuration
          </h3>
          <p className="text-xs" style={{ color: 'var(--sp-text-muted)' }}>
            Use your own provider, base URL, model, and API key. Keys stay in this browser.
          </p>
          <Select label="Provider" value={provider} onChange={(e) => setProvider(e.target.value)}>
            <option value="openai">OpenAI</option>
            <option value="openai-compatible">OpenAI-Compatible</option>
            <option value="gemini">Google Gemini</option>
            <option value="openrouter">OpenRouter</option>
            <option value="ollama">Ollama (local)</option>
          </Select>
          <Input label="Model" value={model} onChange={(e) => setModel(e.target.value)} className="font-mono" />
          <Input label="Base URL" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} className="font-mono" />
          <Input label="API Key" type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} className="font-mono" />
        </div>
        <div className="rounded-xl p-5 sp-glass flex flex-col gap-3">
          <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--sp-text)' }}>
            Diagnostic Shortcuts
          </h3>
          {[
            'Analyze latest startup warnings',
            'Recommend compatible Paper 1.21.4 plugins',
            'Review G1GC memory flags',
            'Check backup retention policy',
          ].map((label) => (
            <button
              key={label}
              onClick={() => setPrompt(label)}
              className="text-left px-3 py-2 rounded-lg text-xs transition-colors hover:bg-[var(--sp-surface-hover)]"
              style={{ backgroundColor: 'var(--sp-bg-elevated)', border: '1px solid var(--sp-border)', color: 'var(--sp-text-muted)' }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
