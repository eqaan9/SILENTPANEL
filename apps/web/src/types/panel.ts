export type ThemeId =
  | 'obsidian'
  | 'emerald'
  | 'nether'
  | 'ender'
  | 'diamond'
  | 'frost'
  | 'minimal';

export type DensityMode = 'comfortable' | 'compact';
export type MotionMode = 'high' | 'balanced' | 'reduced';
export type CursorMode = 'default' | 'sword';
export type AppWorkspace = 'auth' | 'admin' | 'player';

export type AdminRoute =
  | 'dashboard'
  | 'activity'
  | 'health'
  | 'nodes'
  | 'locations'
  | 'allocations'
  | 'node-monitoring'
  | 'network-config'
  | 'servers'
  | 'create-server'
  | 'templates'
  | 'eggs'
  | 'migration'
  | 'users'
  | 'roles'
  | 'subusers'
  | 'invitations'
  | 'audit-logs'
  | 'domains'
  | 'dns'
  | 'cloudflare'
  | 'tunnels'
  | 'reverse-proxy'
  | 'ssl'
  | 'marketplace'
  | 'plugins'
  | 'themes'
  | 'backups'
  | 'schedules'
  | 'settings-general'
  | 'settings-database'
  | 'settings-storage'
  | 'settings-api'
  | 'settings-ai'
  | 'settings-email'
  | 'settings-auth'
  | 'settings-logs'
  | 'settings-maintenance';

export type PlayerTab =
  | 'console'
  | 'files'
  | 'marketplace'
  | 'backups'
  | 'schedules'
  | 'players'
  | 'settings'
  | 'assistant';

export type ServerPowerState = 'running' | 'offline' | 'starting' | 'stopping' | 'installing';
export type ServerDimensionBackdrop = 'overworld' | 'nether' | 'ender';

export interface ThemePreset {
  id: ThemeId;
  name: string;
  description: string;
  mode: 'dark' | 'light';
  swatches: {
    bg: string;
    surface: string;
    accent: string;
    secondary: string;
  };
}

export interface UserPreferences {
  theme: ThemeId;
  customAccent: string | null;
  density: DensityMode;
  motion: MotionMode;
  cursor: CursorMode;
  backgroundIntensity: number; // 0 to 100
  particlesEnabled: boolean;
  publicRegistrationEnabled: boolean;
}

export interface PanelNode {
  id: string;
  name: string;
  fqdn: string;
  locationId: string;
  locationName: string;
  status: 'pending' | 'online' | 'degraded' | 'offline' | 'maintenance' | 'reconnecting';
  agentVersion: string;
  cpuCores: number;
  cpuUsagePct: number;
  ramTotalMb: number;
  ramUsedMb: number;
  diskTotalGb: number;
  diskUsedGb: number;
  networkInMbps: number;
  networkOutMbps: number;
  uptime: string;
  lastHeartbeat: string;
  dockerVersion: string;
  os: string;
  tags: string[];
  overAllocationPct: number;
  sftpPort: number;
  bindAddress: string;
  tlsEnabled: boolean;
  connectionMode?: 'outbound' | 'direct';
  publicAddress?: string;
}

export interface PanelLocation {
  id: string;
  shortCode: string;
  name: string;
  region: string;
  latencyMs: number;
  nodeCount: number;
  serverCount: number;
}

export interface AllocationRecord {
  id: string;
  nodeId: string;
  nodeName: string;
  ip: string;
  ipVersion: 'IPv4' | 'IPv6';
  port: number;
  alias?: string;
  assignedServerId?: string;
  assignedServerName?: string;
  isPrimary: boolean;
  status: 'in-use' | 'available' | 'reserved';
}

export interface ConsoleLine {
  id: string;
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR' | 'CMD' | 'SYSTEM';
  source: string;
  message: string;
}

export interface FileEntry {
  id: string;
  name: string;
  path: string;
  type: 'folder' | 'file';
  sizeBytes: number;
  modified: string;
  language?: 'properties' | 'yaml' | 'json' | 'shell' | 'markdown' | 'toml' | 'java';
  content?: string;
}

export interface BackupEntry {
  id: string;
  serverId: string;
  serverName: string;
  name: string;
  sizeBytes: number;
  createdAt: string;
  storage: 'Local NVMe' | 'S3 Compatible';
  status: 'verified' | 'in-progress' | 'failed';
  type: 'manual' | 'scheduled';
  checksum: string;
  locked: boolean;
}

export interface ScheduleTask {
  id: string;
  serverId: string;
  name: string;
  action: 'restart' | 'backup' | 'command' | 'maintenance';
  payload: string;
  cron: string;
  humanSchedule: string;
  enabled: boolean;
  lastRun: string;
  nextRun: string;
}

export interface PlayerRecord {
  id: string;
  username: string;
  uuid: string;
  role: 'online' | 'op' | 'whitelisted' | 'banned';
  pingMs?: number;
  playtime: string;
  world?: string;
  lastSeen: string;
  reason?: string;
}

export interface MarketplaceProject {
  id: string;
  name: string;
  slug: string;
  provider: 'Modrinth' | 'CurseForge';
  category: 'plugins' | 'mods' | 'modpacks' | 'software' | 'resourcepacks';
  author: string;
  summary: string;
  description: string;
  downloads: string;
  version: string;
  mcVersions: string[];
  loaders: string[];
  updated: string;
  installed: boolean;
  updateAvailable?: string;
  dependencies: string[];
  accentColor: string;
}

export interface ServerInstance {
  id: string;
  identifier: string;
  name: string;
  description: string;
  ownerName: string;
  ownerEmail: string;
  nodeId: string;
  nodeName: string;
  address: string;
  port: number;
  edition: 'Java' | 'Bedrock';
  software: 'Paper' | 'Purpur' | 'Vanilla' | 'Fabric' | 'NeoForge' | 'Velocity';
  version: string;
  javaRuntime: string;
  startupCommand: string;
  state: ServerPowerState;
  backdrop: ServerDimensionBackdrop;
  iconUrl?: string;
  cpuLimitPct: number;
  cpuUsagePct: number;
  ramLimitMb: number;
  ramUsageMb: number;
  diskLimitGb: number;
  diskUsageGb: number;
  playersOnline: number;
  playersMax: number;
  tps: number | null;
  mspt: number | null;
  uptime: string;
  tags: string[];
  properties: {
    motd: string;
    gamemode: 'survival' | 'creative' | 'adventure' | 'spectator';
    difficulty: 'peaceful' | 'easy' | 'normal' | 'hard';
    maxPlayers: number;
    viewDistance: number;
    simulationDistance: number;
    onlineMode: boolean;
    whitelist: boolean;
    pvp: boolean;
    allowFlight: boolean;
    spawnProtection: number;
  };
}

export interface PanelUser {
  id: string;
  username: string;
  email: string;
  role: 'Full Administrator' | 'Infrastructure Admin' | 'Server Admin' | 'Support Staff' | 'Server Owner' | 'Moderator' | 'Read Only';
  twoFactorEnabled: boolean;
  serversOwned: number;
  status: 'active' | 'invited' | 'suspended';
  lastLogin: string;
}

export interface DnsRecord {
  id: string;
  type: 'A' | 'CNAME' | 'SRV' | 'TXT';
  name: string;
  content: string;
  proxied: boolean;
  ttl: string;
  status: 'verified' | 'pending' | 'mismatch';
}

export interface TunnelRoute {
  id: string;
  hostname: string;
  service: string;
  tunnelName: string;
  protocol: 'HTTPS' | 'TCP' | 'SSH';
  status: 'healthy' | 'degraded' | 'offline';
  originTls: boolean;
}

export interface ActivityEvent {
  id: string;
  actor: string;
  action: string;
  target: string;
  category: 'server' | 'node' | 'user' | 'security' | 'backup' | 'network';
  severity: 'info' | 'warning' | 'error';
  timestamp: string;
}

export interface EggTemplate {
  id: string;
  name: string;
  category: string;
  dockerImage: string;
  defaultJava: string;
  startup: string;
  variables: number;
  serversUsing: number;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'success' | 'info' | 'warning' | 'error';
}
