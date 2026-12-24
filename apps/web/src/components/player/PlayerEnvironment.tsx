import { useState } from 'react';
import {
  Terminal,
  FolderOpen,
  Store,
  Archive,
  Clock,
  Users,
  Settings,
  Sparkles,
  Play,
  Square,
  RotateCw,
  Skull,
  Copy,
  Check,
  LayoutDashboard,
  Palette,
  Search,
  ChevronDown,
} from 'lucide-react';
import {
  BackupEntry,
  ConsoleLine,
  FileEntry,
  MarketplaceProject,
  PlayerRecord,
  PlayerTab,
  ScheduleTask,
  ServerInstance,
  UserPreferences,
} from '../../types/panel';
import { getBackdropImage } from '../../data/seedData';
import { BrandMark } from '../BrandMark';
import { Button, ConfirmDialog, StatusLabel } from '../ui/Primitives';
import { ServerConsoleTab } from './ServerConsoleTab';
import { FileManagerTab } from './FileManagerTab';
import { MarketplaceTab } from './MarketplaceTab';
import { AssistantTab, BackupsTab, PlayersTab, SchedulesTab, ServerSettingsTab } from './ServerSubTabs';

interface PlayerEnvironmentProps {
  servers: ServerInstance[];
  activeServer: ServerInstance;
  preferences: UserPreferences;
  logs: ConsoleLine[];
  files: FileEntry[];
  marketplace: MarketplaceProject[];
  backups: BackupEntry[];
  schedules: ScheduleTask[];
  players: PlayerRecord[];
  onSelectServer: (id: string) => void;
  onPowerAction: (id: string, action: 'start' | 'stop' | 'restart' | 'kill') => void;
  onSendCommand: (serverId: string, cmd: string) => void;
  onClearLogs: (serverId: string) => void;
  onSaveFile: (id: string, content: string) => void;
  onCreateFile: (entry: FileEntry) => void;
  onDeleteFiles: (ids: string[]) => void;
  onToggleInstall: (id: string) => void;
  onCreateBackup: (name: string) => void;
  onDeleteBackup: (id: string) => void;
  onToggleBackupLock: (id: string) => void;
  onToggleSchedule: (id: string) => void;
  onAddSchedule: (name: string, action: ScheduleTask['action'], cron: string, payload: string) => void;
  onPlayerAction: (playerId: string, action: 'op' | 'deop' | 'ban' | 'unban' | 'kick') => void;
  onUpdateServer: (id: string, patch: Partial<ServerInstance>) => void;
  onBackToAdmin: () => void;
  onOpenThemes: () => void;
  onOpenCommandPalette: () => void;
  onNotify: (title: string, description?: string, variant?: 'success' | 'info' | 'warning' | 'error') => void;
}

const TABS: { id: PlayerTab; label: string; icon: React.ReactNode }[] = [
  { id: 'console', label: 'Console', icon: <Terminal className="w-4 h-4" /> },
  { id: 'files', label: 'Files', icon: <FolderOpen className="w-4 h-4" /> },
  { id: 'marketplace', label: 'Marketplace', icon: <Store className="w-4 h-4" /> },
  { id: 'backups', label: 'Backups', icon: <Archive className="w-4 h-4" /> },
  { id: 'schedules', label: 'Schedules', icon: <Clock className="w-4 h-4" /> },
  { id: 'players', label: 'Players', icon: <Users className="w-4 h-4" /> },
  { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  { id: 'assistant', label: 'Assistant', icon: <Sparkles className="w-4 h-4" /> },
];

const MOTES = [
  { left: '12%', bottom: '8%', size: 4, dur: '13s', delay: '0s' },
  { left: '28%', bottom: '4%', size: 3, dur: '15s', delay: '2s' },
  { left: '49%', bottom: '12%', size: 4, dur: '11s', delay: '4s' },
  { left: '66%', bottom: '6%', size: 3, dur: '16s', delay: '1s' },
  { left: '84%', bottom: '10%', size: 4, dur: '14s', delay: '3s' },
  { left: '92%', bottom: '18%', size: 3, dur: '12s', delay: '5s' },
];

export function PlayerEnvironment({
  servers,
  activeServer,
  preferences,
  logs,
  files,
  marketplace,
  backups,
  schedules,
  players,
  onSelectServer,
  onPowerAction,
  onSendCommand,
  onClearLogs,
  onSaveFile,
  onCreateFile,
  onDeleteFiles,
  onToggleInstall,
  onCreateBackup,
  onDeleteBackup,
  onToggleBackupLock,
  onToggleSchedule,
  onAddSchedule,
  onPlayerAction,
  onUpdateServer,
  onBackToAdmin,
  onOpenThemes,
  onOpenCommandPalette,
  onNotify,
}: PlayerEnvironmentProps) {
  const [tab, setTab] = useState<PlayerTab>('console');
  const [copiedIp, setCopiedIp] = useState(false);
  const [killConfirmOpen, setKillConfirmOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const backdropSrc = getBackdropImage(activeServer.backdrop);
  const bgOpacity = Math.max(0.1, Math.min(0.85, preferences.backgroundIntensity / 100));

  const copyAddress = () => {
    const addr = `${activeServer.address}:${activeServer.port}`;
    navigator.clipboard?.writeText(addr).catch(() => {});
    setCopiedIp(true);
    setTimeout(() => setCopiedIp(false), 1800);
    onNotify('Server address copied', addr, 'success');
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden" style={{ backgroundColor: 'var(--sp-bg)' }}>
      {/* Atmospheric Minecraft-Inspired Voxel Backdrop */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <img
          src={backdropSrc}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover transition-opacity duration-500"
          style={{ opacity: preferences.theme === 'frost' ? bgOpacity * 0.25 : bgOpacity * 0.62 }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              preferences.theme === 'frost'
                ? 'linear-gradient(180deg, rgba(244,246,249,0.72) 0%, rgba(244,246,249,0.92) 60%, rgba(244,246,249,0.98) 100%)'
                : 'linear-gradient(180deg, color-mix(in srgb, var(--sp-bg) 42%, transparent) 0%, color-mix(in srgb, var(--sp-bg) 78%, transparent) 48%, var(--sp-bg) 100%)',
          }}
        />
        {/* Lightweight compositor-only floating motes */}
        {preferences.particlesEnabled && preferences.motion !== 'reduced' && (
          <div className="absolute inset-0">
            {MOTES.map((m, i) => (
              <span
                key={i}
                className="sp-mote absolute rounded-[1px]"
                style={
                  {
                    left: m.left,
                    bottom: m.bottom,
                    width: m.size,
                    height: m.size,
                    backgroundColor: 'var(--sp-accent)',
                    '--dur': m.dur,
                    '--delay': m.delay,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        )}
      </div>

      {/* Foreground Content */}
      <div className="relative z-10 min-h-screen flex flex-col">
        {/* Clean Top Navigation Bar (strict 3-zone) */}
        <header
          className="h-14 sticky top-0 z-30 border-b px-4 sm:px-6 flex items-center justify-between gap-4"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--sp-bg) 76%, transparent)',
            backdropFilter: 'blur(14px)',
            borderColor: 'var(--sp-border)',
          }}
        >
          <div className="flex items-center gap-4 min-w-0">
            <button onClick={onBackToAdmin} className="focus-visible:outline-none">
              <BrandMark size={26} showWordmark />
            </button>

            <span className="h-4 w-px hidden sm:inline-block" style={{ backgroundColor: 'var(--sp-border-strong)' }} />

            {/* Server Switcher Dropdown */}
            <div className="relative">
              <button
                onClick={() => setSwitcherOpen(!switcherOpen)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors hover:bg-[var(--sp-surface-hover)] max-w-[200px]"
                style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border)', color: 'var(--sp-text)' }}
              >
                <span className="truncate">{activeServer.name}</span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--sp-text-subtle)' }} />
              </button>

              {switcherOpen && (
                <div
                  className="absolute left-0 mt-2 w-72 rounded-xl shadow-2xl p-1.5 z-50 sp-enter"
                  style={{ backgroundColor: 'var(--sp-surface)', border: '1px solid var(--sp-border-strong)' }}
                >
                  {servers.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => {
                        onSelectServer(s.id);
                        setSwitcherOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg transition-colors hover:bg-[var(--sp-surface-hover)] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium truncate" style={{ color: s.id === activeServer.id ? 'var(--sp-accent)' : 'var(--sp-text)' }}>
                          {s.name}
                        </div>
                        <div className="text-[11px] font-mono truncate" style={{ color: 'var(--sp-text-subtle)' }}>
                          {s.software} {s.version} · {s.playersOnline}/{s.playersMax}
                        </div>
                      </div>
                      <StatusLabel
                        tone={s.state === 'running' ? 'success' : 'neutral'}
                        text={s.state === 'running' ? 'On' : 'Off'}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onOpenCommandPalette}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors hover:bg-[var(--sp-surface-hover)]"
              style={{ color: 'var(--sp-text-muted)', border: '1px solid var(--sp-border)' }}
              aria-label="Quick search"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="font-mono text-[10px]">⌘K</span>
            </button>
            <Button variant="ghost" size="sm" onClick={onOpenThemes} title="Themes & Cursor">
              <Palette className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Themes</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={onBackToAdmin}>
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Admin Panel</span>
            </Button>
          </div>
        </header>

        {/* Main Player Workspace */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col gap-5">
          {/* Immersive Server Identity & Power Header */}
          <section className="rounded-xl p-5 sm:p-6 sp-glass flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              {/* Server Voxel Emblem */}
              <div
                className="w-14 h-14 rounded-xl shrink-0 flex items-center justify-center border font-display font-bold text-lg"
                style={{
                  backgroundColor: 'var(--sp-accent-soft)',
                  borderColor: 'color-mix(in srgb, var(--sp-accent) 36%, transparent)',
                  color: 'var(--sp-accent)',
                }}
              >
                {activeServer.software.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex flex-col gap-1.5">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight truncate" style={{ color: 'var(--sp-text)' }}>
                    {activeServer.name}
                  </h1>
                  <StatusLabel
                    tone={activeServer.state === 'running' ? 'success' : activeServer.state === 'offline' ? 'neutral' : 'warning'}
                    text={activeServer.state.charAt(0).toUpperCase() + activeServer.state.slice(1)}
                    live={activeServer.state === 'running'}
                  />
                </div>
                <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-xs" style={{ color: 'var(--sp-text-muted)' }}>
                  <button
                    onClick={copyAddress}
                    className="inline-flex items-center gap-1.5 font-mono hover:underline"
                    style={{ color: 'var(--sp-text)' }}
                  >
                    <span>{activeServer.address}:{activeServer.port}</span>
                    {copiedIp ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 opacity-60" />}
                  </button>
                  <span aria-hidden="true">·</span>
                  <span>Minecraft {activeServer.edition} · {activeServer.software} {activeServer.version}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{activeServer.playersOnline}/{activeServer.playersMax} players</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeServer.nodeName}</span>
                </div>
              </div>
            </div>

            {/* Power Controls */}
            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <Button
                variant="primary"
                size="sm"
                disabled={activeServer.state === 'running' || activeServer.state === 'starting'}
                onClick={() => onPowerAction(activeServer.id, 'start')}
              >
                <Play className="w-3.5 h-3.5" /> Start
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={activeServer.state === 'offline'}
                onClick={() => onPowerAction(activeServer.id, 'restart')}
              >
                <RotateCw className="w-3.5 h-3.5" /> Restart
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={activeServer.state === 'offline'}
                onClick={() => onPowerAction(activeServer.id, 'stop')}
              >
                <Square className="w-3.5 h-3.5" /> Stop
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={activeServer.state === 'offline'}
                onClick={() => setKillConfirmOpen(true)}
                title="Force kill container process"
              >
                <Skull className="w-3.5 h-3.5" /> Kill
              </Button>
            </div>
          </section>

          {/* Sub-Navigation Workspace Tabs */}
          <nav className="flex items-center gap-1 overflow-x-auto pb-1 border-b" style={{ borderColor: 'var(--sp-border)' }}>
            {TABS.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap shrink-0 rounded-t-lg transition-colors"
                  style={{
                    color: active ? 'var(--sp-accent)' : 'var(--sp-text-muted)',
                    borderBottom: active ? '2px solid var(--sp-accent)' : '2px solid transparent',
                    backgroundColor: active ? 'color-mix(in srgb, var(--sp-accent) 8%, transparent)' : 'transparent',
                  }}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Active Workspace Tab */}
          <div className="flex-1">
            {tab === 'console' && (
              <ServerConsoleTab
                server={activeServer}
                logs={logs}
                onSendCommand={(cmd) => onSendCommand(activeServer.id, cmd)}
                onClearLogs={() => onClearLogs(activeServer.id)}
                onNotify={onNotify}
              />
            )}
            {tab === 'files' && (
              <FileManagerTab
                files={files}
                onSaveFile={onSaveFile}
                onCreateFile={onCreateFile}
                onDeleteFiles={onDeleteFiles}
                onNotify={onNotify}
              />
            )}
            {tab === 'marketplace' && (
              <MarketplaceTab
                server={activeServer}
                items={marketplace}
                onToggleInstall={onToggleInstall}
                onNotify={onNotify}
              />
            )}
            {tab === 'backups' && (
              <BackupsTab
                server={activeServer}
                backups={backups}
                onCreateBackup={onCreateBackup}
                onDeleteBackup={onDeleteBackup}
                onToggleLock={onToggleBackupLock}
                onNotify={onNotify}
              />
            )}
            {tab === 'schedules' && (
              <SchedulesTab
                schedules={schedules}
                onToggleSchedule={onToggleSchedule}
                onAddSchedule={onAddSchedule}
                onNotify={onNotify}
              />
            )}
            {tab === 'players' && (
              <PlayersTab players={players} onAction={onPlayerAction} />
            )}
            {tab === 'settings' && (
              <ServerSettingsTab
                server={activeServer}
                onUpdateServer={(patch) => onUpdateServer(activeServer.id, patch)}
                onNotify={onNotify}
              />
            )}
            {tab === 'assistant' && (
              <AssistantTab server={activeServer} onNotify={onNotify} />
            )}
          </div>
        </main>
      </div>

      <ConfirmDialog
        open={killConfirmOpen}
        onClose={() => setKillConfirmOpen(false)}
        onConfirm={() => onPowerAction(activeServer.id, 'kill')}
        title={`Force kill ${activeServer.name}?`}
        message="Killing the server terminates the JVM immediately without flushing chunks. Only use this if the server is frozen and Stop does not respond."
        confirmText="Kill Process"
        danger
      />
    </div>
  );
}
