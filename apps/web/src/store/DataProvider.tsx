import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api, downloadFile } from '@/lib/api';
import { useAuth } from '@/store/AuthProvider';
import { useToast } from '@/store/ToastProvider';
import type {
  AccentColor,
  ActivityItem,
  AppearanceMode,
  Backup,
  CreateNodeInput,
  CreateServerInput,
  FileNode,
  Location,
  Node,
  NotificationItem,
  PanelData,
  PanelSettings,
  PermissionId,
  Server,
  ServerSoftware,
  Subuser,
  ThemePreset,
  UpdateServerInput,
  User,
} from '@/types';

function parseTime(value: any, fallback = 0): number {
  if (!value) return fallback;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : fallback;
}

function mapUser(raw: any): User {
  return {
    id: raw.id,
    username: raw.username,
    email: raw.email,
    role: raw.role === 'owner' || raw.role === 'administrator' || raw.role === 'admin' ? 'admin' : 'user',
    createdAt: parseTime(raw.createdAt, Date.now()),
    lastLoginAt: raw.lastLoginAt ? parseTime(raw.lastLoginAt) : null,
  };
}

const SOFTWARE_MAP: Record<string, ServerSoftware> = {
  paper: 'Paper',
  spigot: 'Paper',
  purpur: 'Purpur',
  fabric: 'Fabric',
  forge: 'Forge',
  neoforge: 'NeoForge',
  vanilla: 'Vanilla',
  velocity: 'Paper',
  waterfall: 'Paper',
};

const COVERS = [
  '/images/cover-ember.png',
  '/images/cover-frost.png',
  '/images/cover-north.png',
  '/images/cover-canyon.png',
  '/images/cover-dunes.png',
  '/images/cover-reef.png',
];

function defaultSettings(): PanelSettings {
  return {
    panelName: 'SILENTPANEL',
    supportEmail: '',
    registrationEnabled: true,
    requireEmailVerification: false,
    defaultTheme: 'silent',
    defaultAccent: 'teal',
    defaultMode: 'dark',
    defaultConnectionMode: 'outbound',
    heartbeatIntervalSec: 30,
    enrollmentTimeoutMin: 60,
    maintenanceBannerEnabled: false,
    maintenanceBannerText: '',
    discordAlertsEnabled: false,
    emailProviderEnabled: false,
  };
}

function mapSettings(raw: any): PanelSettings {
  const base = defaultSettings();
  if (!raw) return base;
  return {
    panelName: raw.panelName || base.panelName,
    supportEmail: raw.supportEmail ?? base.supportEmail,
    registrationEnabled: raw.registrationEnabled !== false,
    requireEmailVerification: Boolean(raw.requireEmailVerification),
    defaultTheme: (['silent', 'prism', 'nexus'].includes(raw.defaultTheme) ? raw.defaultTheme : 'silent') as ThemePreset,
    defaultAccent: (raw.defaultAccent || 'teal') as AccentColor,
    defaultMode: (raw.defaultMode === 'light' ? 'light' : 'dark') as AppearanceMode,
    defaultConnectionMode: raw.defaultConnectionMode === 'direct' ? 'direct' : 'outbound',
    heartbeatIntervalSec: Number(raw.heartbeatIntervalSec) || 30,
    enrollmentTimeoutMin: Number(raw.enrollmentTimeoutMin) || 60,
    maintenanceBannerEnabled: Boolean(raw.maintenanceBannerEnabled),
    maintenanceBannerText: raw.maintenanceBannerText || '',
    discordAlertsEnabled: Boolean(raw.discordAlertsEnabled),
    emailProviderEnabled: Boolean(raw.emailProviderEnabled),
  };
}

const PERMISSION_IDS: PermissionId[] = ['console', 'files', 'backups', 'power', 'settings', 'subusers'];

function deriveRoleLabel(perms: PermissionId[]): string {
  if (perms.length >= 6) return 'Manager';
  if (perms.includes('settings') || perms.includes('subusers')) return 'Manager';
  if (perms.includes('power') && perms.includes('files')) return 'Moderator';
  if (perms.includes('backups') && perms.includes('files')) return 'Builder';
  if (perms.length <= 1) return 'Viewer';
  return 'Custom';
}

function mapPermissions(list: string[] | undefined): PermissionId[] {
  const out = new Set<PermissionId>();
  for (const perm of list ?? []) {
    if (perm === '*') {
      PERMISSION_IDS.forEach((p) => out.add(p));
    } else if (perm === 'control') {
      out.add('power');
      out.add('console');
    } else if (PERMISSION_IDS.includes(perm as PermissionId)) {
      out.add(perm as PermissionId);
    }
  }
  return [...out];
}

interface DataContextValue {
  data: PanelData;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  refreshServer: (serverId: string) => Promise<void>;
  api: {
    createServer: (input: CreateServerInput) => Promise<Server>;
    updateServer: (id: string, patch: UpdateServerInput & { properties?: any; description?: string; iconUrl?: string | null }) => Promise<Server>;
    setServerStatus: (id: string, status: 'running' | 'stopped' | 'starting', options?: { silent?: boolean; verb?: string }) => Promise<void>;
    restartServer: (id: string) => Promise<void>;
    killServer: (id: string) => Promise<void>;
    deleteServer: (id: string) => Promise<void>;
    createBackup: (serverId: string, name?: string) => Promise<Backup>;
    restoreBackup: (serverId: string, backupId: string) => Promise<void>;
    deleteBackup: (serverId: string, backupId: string) => Promise<void>;
    downloadBackup: (serverId: string, backupId: string, name: string) => Promise<void>;
    addSubuser: (serverId: string, input: { email: string; permissions: PermissionId[]; [key: string]: any }) => Promise<void>;
    updateSubuser: (serverId: string, userId: string, input: PermissionId[] | { permissions: PermissionId[] }) => Promise<void>;
    removeSubuser: (serverId: string, userId: string) => Promise<void>;
    createNode: (input: CreateNodeInput) => Promise<Node>;
    updateNode: (id: string, patch: Partial<CreateNodeInput>) => Promise<Node>;
    deleteNode: (id: string) => Promise<void>;
    createEnrollmentToken: (nodeId: string) => Promise<{ token: string; command: string; expiresAt: string; alreadyEnrolled?: boolean; panelUrl?: string; nodeId?: string }>;
    reconnectNode: (id: string) => Promise<void>;
    createLocation: (input: { name: string; code: string; country: string }) => Promise<void>;
    updateLocation: (id: string, patch: { name?: string; code?: string; country?: string }) => Promise<void>;
    deleteLocation: (id: string) => Promise<void>;
    createUser: (input: { username: string; email: string; password: string; role: 'admin' | 'user' }) => Promise<User>;
    updateUser: (id: string, patch: { username?: string; email?: string; role?: 'admin' | 'user' }) => Promise<User>;
    deleteUser: (id: string, reassignToId?: string) => Promise<void>;
    updateProfile: (patch: { username?: string; email?: string }) => Promise<User>;
    updateSettings: (patch: Partial<PanelSettings>) => Promise<void>;
    markNotificationRead: (id: string) => Promise<void>;
    markAllNotificationsRead: () => Promise<void>;
  };
}

const DataContext = createContext<DataContextValue | null>(null);

function mapServerBase(raw: any): Server {
  const settings = raw.settings || {};
  const props = settings.properties || {};
  const alloc = raw.allocations?.find((a: any) => a.id === raw.primaryAllocationId) || raw.allocations?.[0];
  const nodeHost = raw.node?.publicAddress || raw.node?.name || 'node';
  const port = alloc?.port || 25565;
  const allocAddress = alloc?.alias || alloc?.ip;
  const usableAllocAddress = allocAddress && !['0.0.0.0', '127.0.0.1', 'localhost'].includes(String(allocAddress).toLowerCase()) ? allocAddress : null;
  const joinAddress = settings.joinAddress || `${usableAllocAddress || nodeHost}:${port}`;
  const backendState = String(raw.state || 'offline');
  const status: Server['status'] =
    backendState === 'running'
      ? 'running'
      : backendState === 'installing' || backendState === 'starting' || backendState === 'stopping' || backendState === 'transferring'
        ? 'starting'
        : backendState === 'crashed' || backendState === 'error'
          ? 'offline'
          : 'stopped';
  const hash = [...String(raw.id)].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return {
    id: raw.id,
    name: raw.name,
    ownerId: raw.ownerId,
    nodeId: raw.nodeId,
    status,
    software: SOFTWARE_MAP[String(raw.software).toLowerCase()] || 'Paper',
    version: raw.version || '',
    javaVersion: raw.javaVersion || undefined,
    memoryMb: raw.memoryMb,
    cpuCores: raw.cpuLimit,
    diskGb: Math.round((raw.diskMb || 0) / 1024),
    joinAddress,
    port,
    cover: settings.coverUrl || COVERS[hash % COVERS.length],
    coverUrl: settings.coverUrl || null,
    createdAt: parseTime(raw.createdAt, Date.now()),
    startedAt: raw.state === 'running' ? parseTime(raw.lastStateChange, null as any) || Date.now() : null,
    players: { online: 0, max: Number(props.maxPlayers) || 20 },
    files: [],
    backups: [],
    subusers: [],
    startup: {
      javaFlags: settings.javaFlags || '-XX:+UseG1GC -XX:MaxGCPauseMillis=130',
      autoRestart: settings.autoRestart ?? true,
      startupCommand: raw.startupCmd || `java ${settings.javaFlags || '-XX:+UseG1GC'} -Xms128M -Xmx${raw.memoryMb}M -jar server.jar nogui`,
    },
    iconUrl: raw.iconUrl || null,
    description: settings.description || '',
    backendState,
    nodeName: raw.node?.name || '',
    properties: props,
    latestMetric: raw.metrics?.[0]
      ? {
          cpuPercent: Number(raw.metrics[0].cpuPercent) || 0,
          memoryUsedMb: Number(raw.metrics[0].memoryUsedMb) || 0,
          memoryLimitMb: Number(raw.metrics[0].memoryLimitMb) || raw.memoryMb,
          diskUsedMb: Number(raw.metrics[0].diskUsedMb) || 0,
          networkRx: Number(raw.metrics[0].networkRx) || 0,
          networkTx: Number(raw.metrics[0].networkTx) || 0,
          recordedAt: parseTime(raw.metrics[0].recordedAt, Date.now()),
        }
      : null,
  } as Server;
}

function mapNode(n: any, locations: Location[]): Node {
  const status: Node['status'] =
    n.status === 'online'
      ? 'online'
      : n.status === 'pending'
        ? 'pending'
        : n.status === 'reconnecting'
          ? 'reconnecting'
          : 'offline';
  const loc = locations.find((l) => l.code === n.location || l.name === n.location);
  const metric = n.latestMetric;
  return {
    id: n.id,
    name: n.name,
    locationId: loc?.id || '',
    status,
    description: n.description || '',
    cpuCores: Number(n.cpuCores) || 0,
    memoryGb: Math.round(((Number(n.memoryMb) || 0) / 1024) * 10) / 10,
    diskGb: Math.round(((Number(n.diskMb) || 0) / 1024) * 10) / 10,
    diskType: n.diskType === 'ssd' ? 'ssd' : 'nvme',
    cpuUsage: metric ? Number(metric.cpuPercent) || 0 : 0,
    ramUsageGb: metric ? Math.round(((Number(metric.ramUsedMb) || 0) / 1024) * 100) / 100 : 0,
    diskUsedGb: metric ? Number(metric.diskUsedGb) || 0 : 0,
    connectionMode: n.connectionMode === 'direct' ? 'direct' : 'outbound',
    enrollment: n.hasSecret || n.status === 'online' ? 'enrolled' : n.status === 'error' ? 'failed' : 'pending',
    hostname: n.hostname || n.publicAddress || '',
    bindAddress: n.privateAddress || '',
    port: n.servicePort || 8443,
    sftpAddress: n.sftpAddress || '',
    sftpPort: n.sftpPort || 2022,
    tls: n.tlsStatus === 'verified' ? 'verified' : n.hasSecret ? 'pending' : 'not-configured',
    lastSeen: parseTime(n.lastHeartbeat, parseTime(n.createdAt, Date.now())),
    createdAt: parseTime(n.createdAt, Date.now()),
    agentVersion: n.agentVersion || '',
    location: n.location || '',
    serverCount: n._count?.servers ?? 0,
    allocationCount: n._count?.allocations ?? 0,
    hasMetric: Boolean(metric),
    maintenance: Boolean(n.maintenance),
    addressSuspect: Boolean(n.agentAddressSuspect),
  } as Node;
}

function mapBackup(raw: any): Backup {
  const status: Backup['status'] =
    raw.status === 'completed' ? 'completed' : raw.status === 'failed' ? 'failed' : 'creating';
  return {
    id: raw.id,
    serverId: raw.serverId,
    name: raw.name,
    createdAt: parseTime(raw.createdAt, Date.now()),
    sizeMb: Math.round((Number(raw.size || 0) / (1024 * 1024)) * 10) / 10,
    status,
  };
}

interface DataState {
  data: PanelData;
  loading: boolean;
  error: string | null;
}

function emptyData(settings: PanelSettings, user: User | null): PanelData {
  return {
    version: Date.now(),
    users: user ? [user] : [],
    locations: [],
    nodes: [],
    servers: [],
    activity: [],
    notifications: [],
    settings,
  };
}

export function DataProvider({ children }: { children: ReactNode }) {
  const { user, isAdmin, adminVerified } = useAuth();
  const toast = useToast();
  const [state, setState] = useState<DataState>({ data: emptyData(defaultSettings(), null), loading: true, error: null });
  const serversRef = useRef<Server[]>([]);
  const nodesRef = useRef<Node[]>([]);
  const locationsRef = useRef<Location[]>([]);
  const refreshing = useRef(false);

  const loadAll = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    try {
      const publicSettings = await api<any>('/settings/public').catch(() => null);
      const settings = mapSettings(publicSettings);

      if (!user) {
        serversRef.current = [];
        nodesRef.current = [];
        locationsRef.current = [];
        setState({ data: emptyData(settings, null), loading: false, error: null });
        return;
      }

      const [locationsRaw, nodesRaw, serversRaw, activityRaw, adminSettingsRaw, adminUsersRaw] = await Promise.all([
        api<any[]>('/locations').catch(() => []),
        api<any[]>('/nodes').catch(() => []),
        api<any[]>('/servers').catch(() => []),
        api<any[]>('/activity').catch(() => []),
        isAdmin && adminVerified ? api<any>('/admin/settings').catch(() => null) : Promise.resolve(null),
        isAdmin && adminVerified ? api<any[]>('/admin/users').catch(() => []) : Promise.resolve(null),
      ]);

      const locations: Location[] = locationsRaw.map((l: any) => ({
        id: l.id,
        name: l.name,
        code: l.shortCode,
        country: l.region,
        createdAt: parseTime(l.createdAt, Date.now()),
        nodeCount: l.nodeCount,
        serverCount: l.serverCount,
      })) as any;

      const nodes: Node[] = nodesRaw.map((n: any) => mapNode(n, locations));

      const servers: Server[] = serversRaw.map(mapServerBase);
      // Detect node status transitions and notify the user.
      const prevNodes = nodesRef.current;
      if (prevNodes.length && user) {
        for (const n of nodes) {
          const prev = prevNodes.find((p) => p.id === n.id);
          if (!prev || prev.status === n.status) continue;
          if (n.status === 'offline') toast.error('Node offline', `${n.name} is offline.`);
          else if (n.status === 'online' && prev.status !== 'online') toast.success('Node online', `${n.name} is back online.`);
        }
      }
      serversRef.current = servers;
      nodesRef.current = nodes;
      locationsRef.current = locations;

      const users: User[] = adminUsersRaw?.length
        ? adminUsersRaw.map((u: any) => mapUser({ ...u, role: u.role?.name || u.role }))
        : [user];

      const activity: ActivityItem[] = (activityRaw ?? []).map((a: any) => {
        const meta = a.metadata || {};
        const relatedServer = servers.find((s) => s.id === a.resourceId);
        const action = String(a.action || 'event');
        const tone: ActivityItem['tone'] = /delete|remove|fail|error|kill|suspend|ban/i.test(action)
          ? 'danger'
          : /create|add|start|restore|verify|register/i.test(action)
            ? 'success'
            : /update|patch|restart|stop|backup|settings|enroll/i.test(action)
              ? 'info'
              : 'info';
        const targetType: ActivityItem['targetType'] = /node|enroll/i.test(action)
          ? 'node'
          : /user|auth|login|register|profile/i.test(action)
            ? 'user'
            : /location/i.test(action)
              ? 'location'
              : /backup/i.test(action)
                ? 'backup'
                : /subuser/i.test(action)
                  ? 'subuser'
                  : /setting/i.test(action)
                    ? 'settings'
                    : /server|power|console/i.test(action)
                      ? 'server'
                      : 'auth';
        const resourceNames: Record<string, string> = {
          server: relatedServer?.name || meta.name || a.resourceId || 'server',
          node: nodes.find((n) => n.id === a.resourceId)?.name || meta.name || a.resourceId || 'node',
          location: locations.find((l) => l.id === a.resourceId)?.name || meta.name || a.resourceId || 'location',
          user: meta.username || meta.email || a.resourceId || 'user',
          system: 'Panel settings',
        };
        const target =
          resourceNames[a.resource] ||
          meta.name ||
          (a.resource === 'system' ? 'Panel settings' : a.resourceId || a.resource || 'resource');
        return {
          id: a.id,
          actorId: a.actorId,
          actorName: a.actorName || 'System',
          action,
          target,
          targetType,
          tone,
          createdAt: parseTime(a.createdAt, Date.now()),
          ownerId: relatedServer?.ownerId || meta.ownerId || a.actorId,
        };
      });

      let settingsMerged = settings;
      if (adminSettingsRaw) {
        settingsMerged = { ...mapSettings(adminSettingsRaw), ...settings, supportEmail: adminSettingsRaw.supportEmail ?? settings.supportEmail };
        // Admin view gets the full values (public settings has all editable fields too, but merge keeps future keys).
        settingsMerged = mapSettings(adminSettingsRaw);
      }

      setState((prev) => {
        // Keep per-server details already loaded by the active server page.
        const serversWithExtras = servers.map((server) => {
          const old = prev.data.servers.find((item) => item.id === server.id);
          if (!old) return server;
          return {
            ...server,
            backups: old.backups,
            subusers: old.subusers.length > 0 ? old.subusers : server.subusers,
            players: old.players.online > 0 ? old.players : server.players,
          };
        });
        return {
          data: { version: Date.now(), users, locations, nodes, servers: serversWithExtras, activity, notifications: [], settings: settingsMerged },
          loading: false,
          error: null,
        };
      });
    } catch (error: any) {
      setState((prev) => ({ ...prev, loading: false, error: error?.message || 'Could not load panel data' }));
    } finally {
      refreshing.current = false;
    }
  }, [user, isAdmin, adminVerified]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Poll list data while visible.
  useEffect(() => {
    if (!user) return;
    const tick = () => {
      if (document.hidden) return;
      void loadAll();
    };
    const timer = window.setInterval(tick, 15000);
    const onVisible = () => {
      if (!document.hidden) void loadAll();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user, loadAll]);

  const refresh = useCallback(async () => {
    refreshing.current = false;
    await loadAll();
  }, [loadAll]);

  const mergeServer = useCallback((raw: any) => {
    const mapped = mapServerBase(raw);
    setState((prev) => ({
      ...prev,
      data: {
        ...prev.data,
        version: Date.now(),
        servers: prev.data.servers.map((s) => {
          if (s.id !== mapped.id) return s;
          return {
            ...mapped,
            backups: s.backups,
            subusers: s.subusers,
            players: s.players,
          };
        }),
      },
    }));
    return mapped;
  }, []);

  const refreshServerDetail = useCallback(async (serverId: string) => {
    const [serverRaw, backupsRaw, subusersRaw, playersRaw] = await Promise.all([
      api<any>(`/servers/${serverId}`).catch(() => null),
      api<any[]>(`/servers/${serverId}/backups`).catch(() => []),
      api<any[]>(`/servers/${serverId}/subusers`).catch(() => null),
      api<any>(`/servers/${serverId}/players/overview`).catch(() => null),
    ]);
    // Refresh the hosting node too so its online/offline status stays live.
    const nodeRaw = serverRaw?.nodeId ? await api<any>(`/nodes/${serverRaw.nodeId}`).catch(() => null) : null;
    const backups = backupsRaw.map(mapBackup);
    const subusers: Subuser[] | null = subusersRaw
      ? subusersRaw.map((s: any) => ({
          id: s.userId,
          username: s.user?.username || s.userId,
          email: s.user?.email || '',
          roleLabel: deriveRoleLabel(mapPermissions(s.permissions)),
          permissions: mapPermissions(s.permissions),
          addedAt: parseTime(s.createdAt, Date.now()),
        }))
      : null;
    const players = playersRaw
      ? { online: Number(playersRaw.online) || 0, max: Number(playersRaw.max) || 0 }
      : null;
    setState((prev) => {
      const mappedNode = nodeRaw ? mapNode(nodeRaw, prev.data.locations) : null;
      return {
        ...prev,
        data: {
          ...prev.data,
          version: Date.now(),
          nodes: mappedNode
            ? prev.data.nodes.some((n) => n.id === mappedNode.id)
              ? prev.data.nodes.map((n) => (n.id === mappedNode.id ? mappedNode : n))
              : [...prev.data.nodes, mappedNode]
            : prev.data.nodes,
          servers: prev.data.servers.map((s) => {
            if (s.id !== serverId) return s;
            const base = serverRaw ? mapServerBase(serverRaw) : s;
            return {
              ...s,
              ...base,
              backups,
              subusers: subusers ?? s.subusers,
              players: players ?? s.players,
            };
          }),
        },
      };
    });
  }, []);

  const callApi = useMemo<DataContextValue['api']>(
    () => ({
      createServer: async (input) => {
        const raw = await api<any>('/servers', {
          method: 'POST',
          body: {
            name: input.name,
            ownerId: input.ownerId || user?.id,
            nodeId: input.nodeId,
            software: input.software.toLowerCase(),
            version: input.version,
            javaVersion: input.javaVersion,
            memoryMb: input.memoryMb,
            cpuLimit: input.cpuCores,
            diskMb: input.diskGb * 1024,
            joinAddress: input.joinAddress || undefined,
            allocationId: input.allocationId || undefined,
          },
        });
        await refresh();
        return mapServerBase(raw);
      },
      updateServer: async (id, patch) => {
        const body: any = {};
        if (patch.name !== undefined) body.name = patch.name;
        if (patch.version !== undefined) body.version = patch.version;
        if (patch.software !== undefined) body.software = patch.software.toLowerCase();
        if (patch.joinAddress !== undefined) body.joinAddress = patch.joinAddress;
        if (patch.description !== undefined) body.description = patch.description;
        if (patch.iconUrl !== undefined) body.iconUrl = patch.iconUrl;
        if (patch.cover !== undefined) body.coverUrl = patch.cover;
        if (patch.memoryMb !== undefined) body.memoryMb = patch.memoryMb;
        if (patch.cpuCores !== undefined) body.cpuLimit = patch.cpuCores;
        if (patch.diskGb !== undefined) body.diskMb = patch.diskGb * 1024;
        if (patch.nodeId !== undefined) body.nodeId = patch.nodeId;
        if (patch.ownerId !== undefined) body.ownerId = patch.ownerId;
        if (patch.startup?.startupCommand !== undefined) body.startupCmd = patch.startup.startupCommand;
        if (patch.startup?.javaFlags !== undefined) body.javaFlags = patch.startup.javaFlags;
        if (patch.startup?.autoRestart !== undefined) body.autoRestart = patch.startup.autoRestart;
        if (patch.properties !== undefined) body.properties = patch.properties;
        await api<any>(`/servers/${id}/settings`, { method: 'PATCH', body });
        // Update only this server; do not refetch every server for one settings change.
        const fresh = await api<any>(`/servers/${id}`).catch(() => null);
        if (fresh) return mergeServer(fresh);
        return mapServerBase({ id, ...body });
      },
      setServerStatus: async (id, status, options) => {
        if (status === 'running') {
          await api(`/servers/${id}/start`, { method: 'POST' });
        } else if (status === 'stopped') {
          await api(`/servers/${id}/stop`, { method: 'POST' });
        } else {
          await api(`/servers/${id}/start`, { method: 'POST' });
        }
        await refresh();
      },
      restartServer: async (id) => {
        await api(`/servers/${id}/restart`, { method: 'POST' });
        await refresh();
      },
      killServer: async (id) => {
        await api(`/servers/${id}/kill`, { method: 'POST' });
        await refresh();
      },
      deleteServer: async (id) => {
        await api(`/servers/${id}`, { method: 'DELETE' });
        await refresh();
      },
      createBackup: async (serverId, name) => {
        const raw = await api<any>(`/servers/${serverId}/backups`, {
          method: 'POST',
          body: name ? { name } : {},
        });
        await refreshServerDetail(serverId);
        return mapBackup(raw);
      },
      restoreBackup: async (serverId, backupId) => {
        await api(`/servers/${serverId}/backups/${backupId}/restore`, { method: 'POST' });
        await refreshServerDetail(serverId);
      },
      deleteBackup: async (serverId, backupId) => {
        await api(`/servers/${serverId}/backups/${backupId}`, { method: 'DELETE' });
        await refreshServerDetail(serverId);
      },
      downloadBackup: async (serverId, backupId, name) => {
        await downloadFile(`/servers/${serverId}/backups/${backupId}/download`, `${name}.tar.gz`);
      },
      addSubuser: async (serverId, input) => {
        await api(`/servers/${serverId}/subusers`, {
          method: 'POST',
          body: { email: input.email, permissions: input.permissions },
        });
        await refreshServerDetail(serverId);
      },
      updateSubuser: async (serverId, userId, input) => {
        const permissions = Array.isArray(input) ? input : input.permissions;
        await api(`/servers/${serverId}/subusers/${userId}`, { method: 'PATCH', body: { permissions } });
        await refreshServerDetail(serverId);
      },
      removeSubuser: async (serverId, userId) => {
        await api(`/servers/${serverId}/subusers/${userId}`, { method: 'DELETE' });
        await refreshServerDetail(serverId);
      },
      createNode: async (input) => {
        const location = locationsRef.current.find((l) => l.id === input.locationId);
        const raw = await api<any>('/nodes', {
          method: 'POST',
          body: {
            name: input.name,
            description: input.description,
            location: location?.code || location?.name || input.locationId,
            connectionMode: input.connectionMode,
            hostname: input.hostname || undefined,
            privateAddress: input.bindAddress || undefined,
            cpuCores: input.cpuCores,
            memoryMb: input.memoryGb * 1024,
            diskMb: input.diskGb * 1024,
            diskType: input.diskType,
            sftpAddress: input.sftpAddress,
            sftpPort: input.sftpPort,
            servicePort: input.port,
          },
        });
        await refresh();
        const found = nodesRef.current.find((n) => n.id === raw.id);
        return found || (raw as Node);
      },
      updateNode: async (id, patch) => {
        const body: any = { ...patch };
        if (patch.locationId) {
          const location = locationsRef.current.find((l) => l.id === patch.locationId);
          body.location = location?.code || location?.name || patch.locationId;
          delete body.locationId;
        }
        if (patch.memoryGb !== undefined) {
          body.memoryMb = patch.memoryGb * 1024;
          delete body.memoryGb;
        }
        if (patch.diskGb !== undefined) {
          body.diskMb = patch.diskGb * 1024;
          delete body.diskGb;
        }
        if (patch.hostname !== undefined) {
          body.hostname = patch.hostname;
        }
        if (patch.bindAddress !== undefined) {
          body.privateAddress = patch.bindAddress;
          delete body.bindAddress;
        }
        if (patch.port !== undefined) {
          body.servicePort = patch.port;
          delete body.port;
        }
        const raw = await api<any>(`/nodes/${id}`, { method: 'PATCH', body });
        await refresh();
        return raw as Node;
      },
      deleteNode: async (id) => {
        await api(`/nodes/${id}`, { method: 'DELETE' });
        await refresh();
      },
      createEnrollmentToken: async (nodeId) => {
        const res = await api<any>(`/nodes/${nodeId}/enrollment-token`, { method: 'POST' });
        return res;
      },
      reconnectNode: async (id) => {
        await api(`/nodes/${id}/reconnect`, { method: 'POST' });
        await refresh();
      },
      createLocation: async (input) => {
        await api('/locations', { method: 'POST', body: input });
        await refresh();
      },
      updateLocation: async (id, patch) => {
        await api(`/locations/${id}`, { method: 'PATCH', body: patch });
        await refresh();
      },
      deleteLocation: async (id) => {
        await api(`/locations/${id}`, { method: 'DELETE' });
        await refresh();
      },
      createUser: async (input) => {
        const raw = await api<any>('/admin/users', {
          method: 'POST',
          body: { username: input.username, email: input.email, password: input.password, role: input.role },
        });
        await refresh();
        return mapUser({ ...raw, role: raw?.role?.name || raw?.role || input.role });
      },
      updateUser: async (id, patch) => {
        const raw = await api<any>(`/admin/users/${id}`, { method: 'PATCH', body: patch });
        await refresh();
        return mapUser({ ...raw, role: raw?.role?.name || raw?.role || patch.role });
      },
      deleteUser: async (id, reassignToId) => {
        const query = reassignToId ? `?reassignToId=${encodeURIComponent(reassignToId)}` : '';
        await api(`/admin/users/${id}${query}`, { method: 'DELETE' });
        await refresh();
      },
      updateProfile: async (patch) => {
        const raw = await api<any>('/auth/me', { method: 'PATCH', body: patch });
        window.dispatchEvent(new CustomEvent('sp:user-updated', { detail: raw }));
        return mapUser(raw);
      },
      updateSettings: async (patch) => {
        const body: any = {};
        for (const [key, value] of Object.entries(patch)) {
          if (value !== undefined) body[key] = value;
        }
        await api('/admin/settings', { method: 'PUT', body });
        await refresh();
      },
      markNotificationRead: async () => {
        // Notifications are derived from real activity; no server-side read state.
      },
      markAllNotificationsRead: async () => {
        // Notifications are derived from real activity; no server-side read state.
      },
    }),
    [user, refresh, refreshServerDetail, mergeServer],
  );

  const value = useMemo<DataContextValue>(
    () => ({ ...state, refresh, refreshServer: refreshServerDetail, api: callApi }),
    [state, refresh, refreshServerDetail, callApi],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const context = useContext(DataContext);
  if (!context) throw new Error('useData must be used inside DataProvider');
  return context;
}
