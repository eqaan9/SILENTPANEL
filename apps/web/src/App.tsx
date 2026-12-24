import { useEffect, useState, useCallback } from 'react';
import {
  DEFAULT_PREFERENCES,
  INITIAL_ACTIVITY,
  INITIAL_ALLOCATIONS,
  INITIAL_BACKUPS,
  INITIAL_CONSOLE_LOGS,
  INITIAL_DNS,
  INITIAL_FILES,
  INITIAL_LOCATIONS,
  INITIAL_MARKETPLACE,
  INITIAL_NODES,
  INITIAL_PLAYERS,
  INITIAL_SCHEDULES,
  INITIAL_SERVERS,
  INITIAL_TUNNELS,
  INITIAL_USERS,
  THEME_PRESETS,
} from './data/seedData';
import {
  ActivityEvent,
  AdminRoute,
  AllocationRecord,
  AppWorkspace,
  BackupEntry,
  ConsoleLine,
  DnsRecord,
  FileEntry,
  MarketplaceProject,
  PanelNode,
  PanelUser,
  PlayerRecord,
  ScheduleTask,
  ServerInstance,
  ServerPowerState,
  ToastMessage,
  UserPreferences,
} from './types/panel';
import { AuthScreen } from './components/AuthScreen';
import { getToken, nodesApi, allocationsApi, serversApi, authApi } from './lib/api';
import { AdminLayout } from './components/AdminLayout';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { NodesView } from './components/admin/NodesView';
import { AllocationsView } from './components/admin/AllocationsView';
import { ServersAdminView } from './components/admin/ServersAdminView';
import { UsersAndAccessView } from './components/admin/UsersAndAccessView';
import { NetworkDomainsView } from './components/admin/NetworkDomainsView';
import { PlatformAndSystemViews } from './components/admin/PlatformAndSystemViews';
import { PlayerEnvironment } from './components/player/PlayerEnvironment';
import { ThemesView } from './components/ThemesView';
import { CommandPalette } from './components/CommandPalette';
import { ToastContainer } from './components/ui/Primitives';

const PREFS_KEY = 'silentpanel_prefs_v1';

function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    return { ...DEFAULT_PREFERENCES, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function nowTime(): string {
  const d = new Date();
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

function mapNode(n: any): PanelNode {
  const m = n.latestMetric;
  return {
    id: n.id,
    name: n.name,
    fqdn: n.publicAddress || n.name,
    locationId: n.location || 'loc',
    locationName: n.location || 'Unknown',
    status: n.status === 'pending' ? 'pending' : n.status === 'online' ? 'online' : n.status === 'reconnecting' ? 'reconnecting' : n.status === 'maintenance' ? 'maintenance' : n.status === 'error' ? 'degraded' : 'offline',
    agentVersion: n.agentVersion || 'Unknown',
    cpuCores: n.cpuCores ?? 0,
    cpuUsagePct: m?.cpuPercent ?? 0,
    ramTotalMb: m?.ramTotalMb ?? n.memoryMb ?? 0,
    ramUsedMb: m?.ramUsedMb ?? 0,
    diskTotalGb: m?.diskTotalGb ?? (n.diskMb ?? 0) / 1024,
    diskUsedGb: m?.diskUsedGb ?? 0,
    networkInMbps: m ? Number(m.networkRx) / 1e6 : 0,
    networkOutMbps: m ? Number(m.networkTx) / 1e6 : 0,
    uptime: '—',
    lastHeartbeat: n.lastHeartbeat ? new Date(n.lastHeartbeat).toLocaleString() : 'Never',
    dockerVersion: '—',
    os: '—',
    tags: [],
    overAllocationPct: 0,
    sftpPort: 2022,
    bindAddress: '0.0.0.0',
    tlsEnabled: true,
    connectionMode: n.connectionMode,
    publicAddress: n.publicAddress || undefined,
  };
}

function mapAllocation(a: any, nodeMap?: Map<string, string>): AllocationRecord {
  return {
    id: a.id,
    nodeId: a.nodeId,
    nodeName: (nodeMap && nodeMap.get(a.nodeId)) || 'Node',
    ip: a.ip,
    ipVersion: String(a.ip).includes(':') ? 'IPv6' : 'IPv4',
    port: a.port,
    alias: a.alias || undefined,
    assignedServerId: a.serverId || undefined,
    assignedServerName: undefined,
    isPrimary: !!a.primary,
    status: a.assigned ? 'in-use' : 'available',
  };
}

function mapServer(s: any): ServerInstance {
  const primaryAlloc = (s.allocations || []).find((a: any) => a.primary) || (s.allocations || [])[0];
  const softwareMap: Record<string, ServerInstance['software']> = { paper: 'Paper', purpur: 'Purpur', vanilla: 'Vanilla', fabric: 'Fabric', neoforge: 'NeoForge', velocity: 'Velocity' };
  const stateMap: Record<string, ServerPowerState> = { running: 'running', starting: 'starting', stopping: 'stopping', installing: 'installing', error: 'offline', stopped: 'offline', offline: 'offline' };
  return {
    id: s.id,
    identifier: String(s.id).slice(0, 8),
    name: s.name,
    description: '',
    ownerName: 'Owner',
    ownerEmail: '',
    nodeId: s.nodeId,
    nodeName: s.node?.name || 'Node',
    address: primaryAlloc?.ip || '127.0.0.1',
    port: primaryAlloc?.port || 25565,
    edition: 'Java',
    software: softwareMap[s.software] || 'Paper',
    version: s.version,
    javaRuntime: `Java ${s.javaVersion}`,
    startupCommand: s.startupCmd || '',
    state: stateMap[s.state] || 'offline',
    backdrop: 'overworld',
    iconUrl: s.iconUrl || undefined,
    cpuLimitPct: (s.cpuLimit ?? 1) * 100,
    cpuUsagePct: 0,
    ramLimitMb: s.memoryMb,
    ramUsageMb: 0,
    diskLimitGb: (s.diskMb ?? 0) / 1024,
    diskUsageGb: 0,
    playersOnline: 0,
    playersMax: 20,
    tps: null,
    mspt: null,
    uptime: '—',
    tags: [],
    properties: {
      motd: s.name,
      gamemode: 'survival',
      difficulty: 'normal',
      maxPlayers: 20,
      viewDistance: 10,
      simulationDistance: 10,
      onlineMode: true,
      whitelist: false,
      pvp: true,
      allowFlight: false,
      spawnProtection: 16,
    },
  };
}

export default function App() {
  const [workspace, setWorkspace] = useState<AppWorkspace>(getToken() ? 'admin' : 'auth');
  const [adminRoute, setAdminRoute] = useState<AdminRoute>('dashboard');
  const [userEmail, setUserEmail] = useState('aarav@silentpanel.net');
  const [preferences, setPreferences] = useState<UserPreferences>(loadPreferences);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Stateful frontend preview collections
  const [nodes, setNodes] = useState<PanelNode[]>(INITIAL_NODES);
  const [locations] = useState(INITIAL_LOCATIONS);
  const [servers, setServers] = useState<ServerInstance[]>(INITIAL_SERVERS);
  const [activeServerId, setActiveServerId] = useState<string>(INITIAL_SERVERS[0].id);
  const [allocations, setAllocations] = useState<AllocationRecord[]>(INITIAL_ALLOCATIONS);
  const [consoleLogs, setConsoleLogs] = useState<Record<string, ConsoleLine[]>>(INITIAL_CONSOLE_LOGS);
  const [files, setFiles] = useState<FileEntry[]>(INITIAL_FILES);
  const [marketplace, setMarketplace] = useState<MarketplaceProject[]>(INITIAL_MARKETPLACE);
  const [backups, setBackups] = useState<BackupEntry[]>(INITIAL_BACKUPS);
  const [schedules, setSchedules] = useState<ScheduleTask[]>(INITIAL_SCHEDULES);
  const [players, setPlayers] = useState<PlayerRecord[]>(INITIAL_PLAYERS);
  const [users, setUsers] = useState<PanelUser[]>(INITIAL_USERS);
  const [dnsRecords, setDnsRecords] = useState<DnsRecord[]>(INITIAL_DNS);
  const [tunnels] = useState(INITIAL_TUNNELS);
  const [activity, setActivity] = useState<ActivityEvent[]>(INITIAL_ACTIVITY);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    if (!getToken()) return;
    (async () => {
      try {
        const ns = await nodesApi.list();
        const nodeMap = new Map(ns.map((n: any) => [n.id, n.name]));
        setNodes(ns.map(mapNode));
        const as = await allocationsApi.list();
        setAllocations(as.map((a: any) => mapAllocation(a, nodeMap)));
        const ss = await serversApi.list();
        setServers(ss.map(mapServer));
        const me = await authApi.me().catch(() => null);
        if (me?.email) setUserEmail(me.email);
      } catch {
        // keep preview data on failure
      }
    })();
  }, []);

  const notify = useCallback(
    (title: string, description?: string, variant: ToastMessage['variant'] = 'info') => {
      const id = `toast-${Date.now()}-${Math.random()}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  // Apply live theme, accent override, density, motion, and cursor to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = preferences.theme;
    root.dataset.density = preferences.density;
    root.dataset.motion = preferences.motion;
    root.dataset.cursor = preferences.cursor;

    const preset = THEME_PRESETS.find((t) => t.id === preferences.theme);
    if (preset?.mode === 'light') {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }

    if (preferences.customAccent) {
      root.style.setProperty('--sp-accent', preferences.customAccent);
      root.style.setProperty('--sp-accent-hover', preferences.customAccent);
      root.style.setProperty(
        '--sp-accent-soft',
        `color-mix(in srgb, ${preferences.customAccent} 15%, transparent)`
      );
    } else {
      root.style.removeProperty('--sp-accent');
      root.style.removeProperty('--sp-accent-hover');
      root.style.removeProperty('--sp-accent-soft');
    }

    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(preferences));
    } catch {
      // ignore storage errors
    }
  }, [preferences]);

  // Global ⌘K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const updatePreferences = (patch: Partial<UserPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  };

  const appendLog = (serverId: string, line: Omit<ConsoleLine, 'id' | 'timestamp'>) => {
    const entry: ConsoleLine = {
      id: `log-${Date.now()}-${Math.random()}`,
      timestamp: nowTime(),
      ...line,
    };
    setConsoleLogs((prev) => ({
      ...prev,
      [serverId]: [...(prev[serverId] ?? []), entry],
    }));
  };

  const handleOpenServer = (serverId: string) => {
    setActiveServerId(serverId);
    setWorkspace('player');
  };

  const handlePowerAction = (serverId: string, action: 'start' | 'stop' | 'restart' | 'kill') => {
    const srv = servers.find((s) => s.id === serverId);
    if (!srv) return;
    if (!getToken()) {
      // Local preview fallback when not authenticated.
      if (action === 'start') {
        setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, state: 'starting', uptime: 'Booting...' } : s)));
        setTimeout(() => {
          setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, state: 'running', cpuUsagePct: 68, ramUsageMb: Math.round(s.ramLimitMb * 0.45), uptime: '0m 12s' } : s)));
          notify(`${srv.name} started`, 'Server state switched to Running.', 'success');
        }, 650);
      } else if (action === 'stop' || action === 'kill') {
        setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, state: 'offline', cpuUsagePct: 0, ramUsageMb: 0, playersOnline: 0, uptime: 'Offline' } : s)));
        notify(`${srv.name} ${action === 'kill' ? 'killed' : 'stopped'}`, undefined, action === 'kill' ? 'warning' : 'info');
      } else if (action === 'restart') {
        setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, state: 'starting' } : s)));
        setTimeout(() => {
          setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, state: 'running', uptime: '0m 05s' } : s)));
          notify(`${srv.name} restarted`, undefined, 'success');
        }, 750);
      }
      return;
    }
    if (action === 'start') {
      setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, state: 'starting' } : s)));
      serversApi.start(serverId)
        .then((res: any) => {
          setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, state: (res?.state === 'running' ? 'running' : 'starting') as ServerInstance['state'] } : s)));
          notify(`${srv.name} started`, 'Server is starting.', 'success');
        })
        .catch((err: any) => {
          setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, state: 'offline' } : s)));
          notify('Start failed', err?.message || 'Could not start server.', 'error');
        });
    } else if (action === 'stop' || action === 'kill') {
      setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, state: 'stopping' } : s)));
      const call = action === 'kill' ? serversApi.kill(serverId) : serversApi.stop(serverId);
      call
        .then(() => {
          setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, state: 'offline', playersOnline: 0 } : s)));
          notify(`${srv.name} ${action === 'kill' ? 'killed' : 'stopped'}`, undefined, action === 'kill' ? 'warning' : 'info');
        })
        .catch((err: any) => {
          setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, state: 'offline' } : s)));
          notify(`${action} failed`, err?.message || 'Could not stop server.', 'error');
        });
    } else if (action === 'restart') {
      setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, state: 'starting' } : s)));
      serversApi.restart(serverId)
        .then((res: any) => {
          setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, state: (res?.state === 'running' ? 'running' : 'starting') as ServerInstance['state'] } : s)));
          notify(`${srv.name} restarted`, undefined, 'success');
        })
        .catch((err: any) => {
          setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, state: 'offline' } : s)));
          notify('Restart failed', err?.message || 'Could not restart server.', 'error');
        });
    }
  };

  const handleSendCommand = (serverId: string, cmd: string) => {
    appendLog(serverId, { level: 'CMD', source: 'Admin', message: `> ${cmd}` });
    if (getToken()) {
      serversApi.command(serverId, cmd)
        .then((res: any) => {
          if (res?.output) appendLog(serverId, { level: 'INFO', source: 'Server', message: res.output });
        })
        .catch((err: any) => {
          appendLog(serverId, { level: 'ERROR', source: 'SilentPanel', message: err?.message || 'Command failed.' });
        });
      return;
    }
    const lower = cmd.toLowerCase();
    if (lower === 'tps') {
      const s = servers.find((x) => x.id === serverId);
      appendLog(serverId, {
        level: 'INFO',
        source: 'Paper',
        message: `TPS from last 1m, 5m, 15m: ${s?.tps ?? 'N/A'}, 19.9, 19.8 (preview response)`,
      });
    } else if (lower === 'list') {
      const online = players.filter((p) => p.role === 'online' || p.role === 'op').map((p) => p.username);
      appendLog(serverId, {
        level: 'INFO',
        source: 'Server thread',
        message: `There are ${online.length} players online: ${online.join(', ')}`,
      });
    } else if (lower.startsWith('save-all')) {
      appendLog(serverId, { level: 'INFO', source: 'Server thread', message: 'Saved the game (preview confirmation).' });
    } else {
      appendLog(serverId, { level: 'INFO', source: 'Server thread', message: `Queued command "${cmd}" (UI preview mode).` });
    }
  };

  const activeServer = servers.find((s) => s.id === activeServerId) ?? servers[0];

  const renderAdminContent = () => {
    switch (adminRoute) {
      case 'dashboard':
        return (
          <AdminDashboard
            nodes={nodes}
            servers={servers}
            usersCount={users.length}
            backups={backups}
            tunnels={tunnels}
            activity={activity}
            onNavigate={setAdminRoute}
            onOpenServer={handleOpenServer}
          />
        );
      case 'nodes':
        return (
          <NodesView
            nodes={nodes}
            locations={locations}
            servers={servers}
            allocations={allocations}
            onAddNode={(node) => {
              setNodes((prev) => [node, ...prev]);
              setActivity((prev) => [
                { id: `act-${Date.now()}`, actor: 'Aarav Khan', action: 'Registered node', target: node.name, category: 'node', severity: 'info', timestamp: 'Just now' },
                ...prev,
              ]);
            }}
            onToggleMaintenance={(nodeId) => {
              setNodes((prev) =>
                prev.map((n) =>
                  n.id === nodeId
                    ? { ...n, status: n.status === 'maintenance' ? 'online' : 'maintenance' }
                    : n
                )
              );
              notify('Node mode updated', 'Maintenance toggle saved locally.', 'info');
            }}
            onOpenServer={handleOpenServer}
            onNotify={notify}
            onDeleteNode={async (nodeId) => {
              try {
                await nodesApi.remove(nodeId);
                setNodes((prev) => prev.filter((n) => n.id !== nodeId));
                notify('Node deleted', 'Node removed from the panel.', 'success');
              } catch (err: any) {
                notify('Delete failed', err?.message || 'Could not delete node.', 'error');
              }
            }}
          />
        );
      case 'allocations':
        return (
          <AllocationsView
            allocations={allocations}
            nodes={nodes}
            onAddAllocations={(items) => setAllocations((prev) => [...items, ...prev])}
            onDeleteUnused={(ids) => setAllocations((prev) => prev.filter((a) => !ids.includes(a.id)))}
            onNotify={notify}
          />
        );
      case 'servers':
        return (
          <ServersAdminView
            mode="list"
            servers={servers}
            nodes={nodes}
            users={users}
            allocations={allocations}
            onCreateServer={(srv) => setServers((prev) => [srv, ...prev])}
            onOpenServer={handleOpenServer}
            onReinstallServer={async (serverId, software, version) => {
              try {
                await serversApi.reinstall(serverId, { software: software.toLowerCase(), version });
                setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, state: 'installing', software, version } : s)));
                notify('Reinstall started', `${software} ${version} is installing.`, 'success');
              } catch (err: any) {
                notify('Reinstall failed', err?.message || 'Could not reinstall server.', 'error');
              }
            }}
            onSwitchMode={(m) => setAdminRoute(m === 'create' ? 'create-server' : 'servers')}
            onNotify={notify}
          />
        );
      case 'create-server':
        return (
          <ServersAdminView
            mode="create"
            servers={servers}
            nodes={nodes}
            users={users}
            allocations={allocations}
            onCreateServer={(srv) => setServers((prev) => [srv, ...prev])}
            onOpenServer={handleOpenServer}
            onSwitchMode={(m) => setAdminRoute(m === 'create' ? 'create-server' : 'servers')}
            onNotify={notify}
          />
        );
      case 'templates':
        return (
          <ServersAdminView
            mode="templates"
            servers={servers}
            nodes={nodes}
            users={users}
            allocations={allocations}
            onCreateServer={(srv) => setServers((prev) => [srv, ...prev])}
            onOpenServer={handleOpenServer}
            onSwitchMode={(m) => setAdminRoute(m === 'create' ? 'create-server' : 'servers')}
            onNotify={notify}
          />
        );
      case 'eggs':
        return (
          <ServersAdminView
            mode="eggs"
            servers={servers}
            nodes={nodes}
            users={users}
            allocations={allocations}
            onCreateServer={(srv) => setServers((prev) => [srv, ...prev])}
            onOpenServer={handleOpenServer}
            onSwitchMode={(m) => setAdminRoute(m === 'create' ? 'create-server' : 'servers')}
            onNotify={notify}
          />
        );
      case 'migration':
        return (
          <ServersAdminView
            mode="migration"
            servers={servers}
            nodes={nodes}
            users={users}
            allocations={allocations}
            onCreateServer={(srv) => setServers((prev) => [srv, ...prev])}
            onOpenServer={handleOpenServer}
            onSwitchMode={(m) => setAdminRoute(m === 'create' ? 'create-server' : 'servers')}
            onNotify={notify}
          />
        );
      case 'users':
      case 'roles':
      case 'subusers':
      case 'invitations':
      case 'audit-logs':
        return (
          <UsersAndAccessView
            mode={adminRoute === 'audit-logs' ? 'audit' : adminRoute}
            users={users}
            activity={activity}
            onAddUser={(u) => setUsers((prev) => [u, ...prev])}
            onNotify={notify}
          />
        );
      case 'domains':
      case 'dns':
      case 'cloudflare':
      case 'tunnels':
      case 'reverse-proxy':
      case 'ssl':
        return (
          <NetworkDomainsView
            initialTab={adminRoute}
            dnsRecords={dnsRecords}
            tunnels={tunnels}
            onAddDns={(rec) => setDnsRecords((prev) => [rec, ...prev])}
            onNotify={notify}
          />
        );
      case 'themes':
        return (
          <ThemesView
            preferences={preferences}
            onUpdate={updatePreferences}
            onReset={() => {
              setPreferences(DEFAULT_PREFERENCES);
              notify('Appearance reset', 'Restored Obsidian default theme.', 'info');
            }}
          />
        );
      default:
        return (
          <PlatformAndSystemViews
            route={adminRoute}
            nodes={nodes}
            locations={locations}
            activity={activity}
            backups={backups}
            schedules={schedules}
            marketplace={marketplace}
            preferences={preferences}
            onUpdatePreferences={updatePreferences}
            onNotify={notify}
          />
        );
    }
  };

  return (
    <>
      {workspace === 'auth' ? (
        <AuthScreen
          publicRegistrationEnabled={preferences.publicRegistrationEnabled}
          onEnterAdmin={async (email) => {
            setUserEmail(email);
            setWorkspace('admin');
            setAdminRoute('dashboard');
            try {
              const ns = await nodesApi.list();
              const nodeMap = new Map(ns.map((n: any) => [n.id, n.name]));
              setNodes(ns.map(mapNode));
              const as = await allocationsApi.list();
              setAllocations(as.map((a: any) => mapAllocation(a, nodeMap)));
              const ss = await serversApi.list();
              setServers(ss.map(mapServer));
            } catch {}
          }}
          onEnterPlayer={(email) => {
            setUserEmail(email);
            setWorkspace('player');
          }}
          onNotify={notify}
        />
      ) : workspace === 'player' ? (
        <PlayerEnvironment
          servers={servers}
          activeServer={activeServer}
          preferences={preferences}
          logs={consoleLogs[activeServer.id] ?? []}
          files={files}
          marketplace={marketplace}
          backups={backups}
          schedules={schedules}
          players={players}
          onSelectServer={setActiveServerId}
          onPowerAction={handlePowerAction}
          onSendCommand={handleSendCommand}
          onClearLogs={(id) => setConsoleLogs((prev) => ({ ...prev, [id]: [] }))}
          onSaveFile={(id, content) =>
            setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, content, modified: 'Just now' } : f)))
          }
          onCreateFile={(entry) => setFiles((prev) => [entry, ...prev])}
          onDeleteFiles={(ids) => setFiles((prev) => prev.filter((f) => !ids.includes(f.id)))}
          onToggleInstall={(id) =>
            setMarketplace((prev) => prev.map((m) => (m.id === id ? { ...m, installed: !m.installed } : m)))
          }
          onCreateBackup={(name) => {
            setBackups((prev) => [
              {
                id: `bk-${Date.now()}`,
                serverId: activeServer.id,
                serverName: activeServer.name,
                name,
                sizeBytes: 3840000000,
                createdAt: 'Just now',
                storage: 'Local NVMe',
                status: 'verified',
                type: 'manual',
                checksum: 'sha256:9f2c...7a01',
                locked: false,
              },
              ...prev,
            ]);
            notify('Backup created (UI preview)', `Snapshot "${name}" verified.`, 'success');
          }}
          onDeleteBackup={(id) => {
            setBackups((prev) => prev.filter((b) => b.id !== id));
            notify('Backup deleted', undefined, 'info');
          }}
          onToggleBackupLock={(id) =>
            setBackups((prev) => prev.map((b) => (b.id === id ? { ...b, locked: !b.locked } : b)))
          }
          onToggleSchedule={(id) =>
            setSchedules((prev) => prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)))
          }
          onAddSchedule={(name, action, cron, payload) => {
            setSchedules((prev) => [
              {
                id: `sch-${Date.now()}`,
                serverId: activeServer.id,
                name,
                action,
                payload,
                cron,
                humanSchedule: 'Custom schedule',
                enabled: true,
                lastRun: 'Never',
                nextRun: 'Upcoming',
              },
              ...prev,
            ]);
            notify('Schedule created', name, 'success');
          }}
          onPlayerAction={(playerId, action) => {
            setPlayers((prev) =>
              prev.map((p) => {
                if (p.id !== playerId) return p;
                if (action === 'op') return { ...p, role: 'op' };
                if (action === 'deop') return { ...p, role: 'online' };
                if (action === 'ban') return { ...p, role: 'banned', pingMs: undefined };
                if (action === 'unban') return { ...p, role: 'whitelisted' };
                return p;
              })
            );
            notify(`Player action: ${action}`, 'Updated in local UI preview.', action === 'ban' ? 'warning' : 'info');
          }}
          onUpdateServer={(id, patch) =>
            setServers((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
          }
          onBackToAdmin={() => setWorkspace('admin')}
          onOpenThemes={() => {
            setWorkspace('admin');
            setAdminRoute('themes');
          }}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          onNotify={notify}
        />
      ) : (
        <AdminLayout
          route={adminRoute}
          onNavigate={setAdminRoute}
          onSwitchToPlayer={() => setWorkspace('player')}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          onSignOut={() => setWorkspace('auth')}
          userEmail={userEmail}
        >
          {renderAdminContent()}
        </AdminLayout>
      )}

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        servers={servers}
        onNavigateAdmin={(r) => {
          setWorkspace('admin');
          setAdminRoute(r);
        }}
        onOpenServer={handleOpenServer}
        onSelectTheme={(t) => {
          updatePreferences({ theme: t, customAccent: null });
          notify('Theme switched', `Applied ${t} theme across SilentPanel.`, 'success');
        }}
        onOpenAuth={() => setWorkspace('auth')}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}
