export type Role = 'admin' | 'user'

export type ServerStatus = 'running' | 'stopped' | 'starting' | 'offline'

export type NodeStatus = 'online' | 'offline' | 'pending' | 'reconnecting'

export type ThemePreset = 'silent' | 'prism' | 'nexus' | 'ember' | 'frost'

export type AccentColor = 'teal' | 'mint' | 'sky' | 'amber' | 'rose'

export type AppearanceMode = 'dark' | 'light'

export type AnimationIntensity = 'subtle' | 'balanced' | 'expressive'

export type ServerSoftware = 'Paper' | 'Purpur' | 'Fabric' | 'Forge' | 'NeoForge' | 'Vanilla'

export type PermissionId =
  | 'console'
  | 'files'
  | 'backups'
  | 'power'
  | 'settings'
  | 'subusers'

export interface User {
  id: string
  username: string
  email: string
  role: Role
  createdAt: number
  lastLoginAt: number | null
}

export interface Location {
  id: string
  name: string
  code: string
  country: string
  createdAt: number
  nodeCount?: number
  serverCount?: number
}

export interface Node {
  id: string
  name: string
  locationId: string
  status: NodeStatus
  description: string
  cpuCores: number
  memoryGb: number
  diskGb: number
  diskType: 'nvme' | 'ssd'
  cpuUsage: number
  ramUsageGb: number
  diskUsedGb: number
  connectionMode: 'outbound' | 'direct'
  enrollment: 'enrolled' | 'pending' | 'failed'
  hostname: string
  bindAddress: string
  port: number
  sftpAddress: string
  sftpPort: number
  tls: 'verified' | 'pending' | 'not-configured'
  lastSeen: number
  createdAt: number
  agentVersion?: string
  location?: string
  serverCount?: number
  allocationCount?: number
  hasMetric?: boolean
  maintenance?: boolean
  addressSuspect?: boolean
}

export interface Backup {
  id: string
  serverId: string
  name: string
  createdAt: number
  sizeMb: number
  status: 'completed' | 'creating' | 'failed'
}

export interface Subuser {
  id: string
  username: string
  email: string
  roleLabel: string
  permissions: PermissionId[]
  addedAt: number
}

export interface FileNode {
  id: string
  name: string
  type: 'file' | 'folder'
  content?: string
  sizeKb: number
  updatedAt: number
  children?: FileNode[]
}

export interface Server {
  id: string
  name: string
  ownerId: string
  nodeId: string
  status: ServerStatus
  software: ServerSoftware
  version: string
  javaVersion?: string
  memoryMb: number
  cpuCores: number
  diskGb: number
  joinAddress: string
  port: number
  cover: string | null
  coverUrl?: string | null
  iconUrl?: string | null
  description?: string
  backendState?: string
  nodeName?: string
  properties?: Record<string, any>
  latestMetric?: {
    cpuPercent: number
    memoryUsedMb: number
    memoryLimitMb: number
    diskUsedMb: number
    networkRx: number
    networkTx: number
    recordedAt: number
  } | null
  createdAt: number
  startedAt: number | null
  players: { online: number; max: number }
  files: FileNode[]
  backups: Backup[]
  subusers: Subuser[]
  startup: {
    javaFlags: string
    autoRestart: boolean
    startupCommand: string
  }
}

export interface ActivityItem {
  id: string
  actorId: string
  actorName: string
  action: string
  target: string
  targetType: 'server' | 'node' | 'user' | 'location' | 'backup' | 'subuser' | 'settings' | 'auth'
  tone: 'info' | 'success' | 'warning' | 'danger'
  createdAt: number
  ownerId?: string
}

export interface NotificationItem {
  id: string
  title: string
  body: string
  createdAt: number
  read: boolean
  tone: 'info' | 'success' | 'warning' | 'danger'
}

export interface PanelSettings {
  panelName: string
  supportEmail: string
  registrationEnabled: boolean
  requireEmailVerification: boolean
  defaultTheme: ThemePreset
  defaultAccent: AccentColor
  defaultMode: AppearanceMode
  defaultConnectionMode: 'outbound' | 'direct'
  heartbeatIntervalSec: number
  enrollmentTimeoutMin: number
  maintenanceBannerEnabled: boolean
  maintenanceBannerText: string
  discordAlertsEnabled: boolean
  emailProviderEnabled: boolean
}

export interface PanelData {
  version: number
  users: User[]
  locations: Location[]
  nodes: Node[]
  servers: Server[]
  activity: ActivityItem[]
  notifications: NotificationItem[]
  settings: PanelSettings
}

export interface ThemePreferences {
  theme: ThemePreset
  accent: AccentColor
  mode: AppearanceMode
  animation: AnimationIntensity
  particles: boolean
  reducedMotion: boolean
  lowPerformance: boolean
}

export interface Session {
  userId: string
  adminVerified: boolean
}

export interface RegisterInput {
  username: string
  email: string
  password: string
}

export interface CreateServerInput {
  name: string
  ownerId: string
  nodeId: string
  software: ServerSoftware
  version: string
  javaVersion: string
  memoryMb: number
  cpuCores: number
  diskGb: number
  joinAddress?: string
  cover?: string | null
  allocationId?: string
}

export interface UpdateServerInput {
  name?: string
  joinAddress?: string
  software?: ServerSoftware
  version?: string
  memoryMb?: number
  cpuCores?: number
  diskGb?: number
  nodeId?: string
  ownerId?: string
  cover?: string | null
  startup?: Server['startup']
  files?: FileNode[]
  players?: Server['players']
  backups?: Backup[]
  subusers?: Subuser[]
}

export interface CreateNodeInput {
  name: string
  locationId: string
  description: string
  cpuCores: number
  memoryGb: number
  diskGb: number
  diskType?: 'nvme' | 'ssd'
  connectionMode: 'outbound' | 'direct'
  hostname?: string
  bindAddress?: string
  port?: number
  sftpAddress?: string
  sftpPort?: number
}

export interface TelemetryPoint {
  t: number
  cpu: number
  ramUsedGb: number
  netInKbps: number
  netOutKbps: number
  diskUsedGb: number
  players: number
}

export type TelemetryRange = 5 | 15 | 60

export interface TelemetryConfig {
  kind?: 'server' | 'node' | 'aggregate'
  targetId?: string
  seed: string | number
  active: boolean
  offline?: boolean
  cpuBase: number
  cpuVariance: number
  ramBaseGb: number
  ramMaxGb: number
  diskBaseGb: number
  diskMaxGb: number
  netBaseKbps: number
  maxPlayers: number
}

export const SOFTWARE_VERSIONS: Record<ServerSoftware, string[]> = {
  Paper: ['1.21.4', '1.21.1', '1.20.6', '1.20.4'],
  Purpur: ['1.21.4', '1.21.1', '1.20.6'],
  Fabric: ['1.21.4', '1.21.1', '1.20.6'],
  Forge: ['1.21.1', '1.20.6', '1.20.4'],
  NeoForge: ['1.21.1', '1.20.6'],
  Vanilla: ['1.21.4', '1.21.1', '1.20.6'],
}

export const SOFTWARE_META: Record<
  ServerSoftware,
  { tagline: string; recommended: boolean; tint: string }
> = {
  Paper: { tagline: 'High-performance, plugin-friendly', recommended: true, tint: 'teal' },
  Purpur: { tagline: 'Paper fork with customisation', recommended: false, tint: 'violet' },
  Fabric: { tagline: 'Lightweight, fast-updating mod loader', recommended: false, tint: 'amber' },
  Forge: { tagline: 'The classic modded ecosystem', recommended: false, tint: 'rose' },
  NeoForge: { tagline: 'Modern Forge-compatible modding platform', recommended: false, tint: 'orange' },
  Vanilla: { tagline: 'Unmodified Minecraft, straight from Mojang', recommended: false, tint: 'slate' },
}

export const SOFTWARE_LIST: ServerSoftware[] = ['Paper', 'Purpur', 'Fabric', 'Forge', 'NeoForge', 'Vanilla']

export const MEMORY_OPTIONS_MB = [2048, 4096, 6144, 8192, 12288, 16384]
export const CPU_OPTIONS = [1, 2, 3, 4, 6, 8]
export const DISK_OPTIONS_GB = [15, 25, 40, 60, 80, 120, 200]

export const PERMISSION_OPTIONS: { id: PermissionId; label: string; description: string }[] = [
  { id: 'console', label: 'Console', description: 'View logs and send commands' },
  { id: 'files', label: 'File manager', description: 'Browse, edit, upload and delete files' },
  { id: 'backups', label: 'Backups', description: 'Create, download, restore and delete backups' },
  { id: 'power', label: 'Power controls', description: 'Start, stop and restart the server' },
  { id: 'settings', label: 'Settings', description: 'Change startup settings and server name' },
  { id: 'subusers', label: 'Subusers', description: 'Invite and manage other subusers' },
]

export const ACCENT_OPTIONS: { id: AccentColor; label: string; swatch: string }[] = [
  { id: 'teal', label: 'Teal', swatch: '#2de2c4' },
  { id: 'mint', label: 'Mint', swatch: '#7bf1a8' },
  { id: 'sky', label: 'Sky', swatch: '#5cb8ff' },
  { id: 'amber', label: 'Amber', swatch: '#ffbf5a' },
  { id: 'rose', label: 'Rose', swatch: '#ff7d9c' },
]

export const STATUS_META: Record<
  ServerStatus | NodeStatus,
  { label: string; tone: 'success' | 'muted' | 'warning' | 'danger' }
> = {
  running: { label: 'Running', tone: 'success' },
  stopped: { label: 'Stopped', tone: 'muted' },
  starting: { label: 'Starting', tone: 'warning' },
  offline: { label: 'Offline', tone: 'danger' },
  online: { label: 'Online', tone: 'success' },
  pending: { label: 'Pending', tone: 'warning' },
  reconnecting: { label: 'Reconnecting', tone: 'warning' },
}
