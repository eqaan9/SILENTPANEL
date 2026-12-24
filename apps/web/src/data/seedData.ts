import {
  ActivityEvent,
  AllocationRecord,
  BackupEntry,
  ConsoleLine,
  DnsRecord,
  EggTemplate,
  FileEntry,
  MarketplaceProject,
  PanelLocation,
  PanelNode,
  PanelUser,
  PlayerRecord,
  ScheduleTask,
  ServerDimensionBackdrop,
  ServerInstance,
  ThemePreset,
  TunnelRoute,
  UserPreferences,
} from '../types/panel';

export const ASSETS = {
  authBastion: '/src/assets/images/hero_auth_bastion_1798097005410.jpg',
  overworldBg: '/src/assets/images/player_overworld_bg_1798097005543.jpg',
  netherBg: '/src/assets/images/player_nether_bg_1798097004940.jpg',
  enderBg: '/src/assets/images/player_ender_bg_1798097005221.jpg',
  adminAvatar: '/src/assets/images/admin_avatar_owner_1798097005428.jpg',
};

export function getBackdropImage(backdrop: ServerDimensionBackdrop): string {
  switch (backdrop) {
    case 'nether':
      return ASSETS.netherBg;
    case 'ender':
      return ASSETS.enderBg;
    default:
      return ASSETS.overworldBg;
  }
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'obsidian',
  customAccent: null,
  density: 'comfortable',
  motion: 'balanced',
  cursor: 'default',
  backgroundIntensity: 48,
  particlesEnabled: true,
  publicRegistrationEnabled: true,
};

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'obsidian',
    name: 'Obsidian',
    description: 'Deep charcoal slate with crisp emerald infrastructure accents.',
    mode: 'dark',
    swatches: { bg: '#090b0f', surface: '#131720', accent: '#10b981', secondary: '#22d3ee' },
  },
  {
    id: 'emerald',
    name: 'Emerald',
    description: 'Forest-tinted dark basalt inspired by overworld strongholds.',
    mode: 'dark',
    swatches: { bg: '#07100c', surface: '#101f18', accent: '#34d399', secondary: '#a3e635' },
  },
  {
    id: 'nether',
    name: 'Nether',
    description: 'Volcanic blackstone surfaces with restrained amber ember highlights.',
    mode: 'dark',
    swatches: { bg: '#100908', surface: '#1e1310', accent: '#f97316', secondary: '#eab308' },
  },
  {
    id: 'ender',
    name: 'Ender',
    description: 'Deep void charcoal paired with calm violet and ice-cyan tones.',
    mode: 'dark',
    swatches: { bg: '#0b0812', surface: '#171124', accent: '#8b5cf6', secondary: '#22d3ee' },
  },
  {
    id: 'diamond',
    name: 'Diamond',
    description: 'Cool slate obsidian highlighted by crystalline cyan accents.',
    mode: 'dark',
    swatches: { bg: '#070d12', surface: '#101b26', accent: '#06b6d4', secondary: '#60a5fa' },
  },
  {
    id: 'frost',
    name: 'Frost',
    description: 'Clean high-contrast daylight theme for bright operations desks.',
    mode: 'light',
    swatches: { bg: '#f4f6f9', surface: '#ffffff', accent: '#0284c7', secondary: '#059669' },
  },
  {
    id: 'minimal',
    name: 'Classic Minimal',
    description: 'Neutral matte graphite accented with muted brass gold.',
    mode: 'dark',
    swatches: { bg: '#111113', surface: '#1c1c20', accent: '#d4a843', secondary: '#a1a1aa' },
  },
];

export const INITIAL_LOCATIONS: PanelLocation[] = [
  { id: 'loc-eu', shortCode: 'eu-fra-1', name: 'Frankfurt Central', region: 'Europe · DE', latencyMs: 18, nodeCount: 2, serverCount: 14 },
  { id: 'loc-sg', shortCode: 'ap-sg-1', name: 'Singapore Core', region: 'Asia Pacific · SG', latencyMs: 42, nodeCount: 1, serverCount: 9 },
  { id: 'loc-us', shortCode: 'us-iad-1', name: 'Ashburn Edge', region: 'North America · US', latencyMs: 96, nodeCount: 1, serverCount: 6 },
];

export const INITIAL_NODES: PanelNode[] = [
  {
    id: 'node-fra-01',
    name: 'FRA-Ryzen-01',
    fqdn: 'fra01.node.silentpanel.net',
    locationId: 'loc-eu',
    locationName: 'eu-fra-1 · Frankfurt',
    status: 'online',
    agentVersion: 'v2.4.1',
    cpuCores: 16,
    cpuUsagePct: 48,
    ramTotalMb: 131072,
    ramUsedMb: 79872,
    diskTotalGb: 2000,
    diskUsedGb: 840,
    networkInMbps: 142.6,
    networkOutMbps: 268.4,
    uptime: '42d 11h 18m',
    lastHeartbeat: '2s ago',
    dockerVersion: '27.3.1',
    os: 'Ubuntu 24.04.1 LTS',
    tags: ['NVMe Gen4', 'Ryzen 9 7950X', 'Primary'],
    overAllocationPct: 10,
    sftpPort: 2022,
    bindAddress: '0.0.0.0',
    tlsEnabled: true,
  },
  {
    id: 'node-sg-01',
    name: 'SG-Epyc-01',
    fqdn: 'sg01.node.silentpanel.net',
    locationId: 'loc-sg',
    locationName: 'ap-sg-1 · Singapore',
    status: 'online',
    agentVersion: 'v2.4.1',
    cpuCores: 12,
    cpuUsagePct: 62,
    ramTotalMb: 65536,
    ramUsedMb: 46080,
    diskTotalGb: 1000,
    diskUsedGb: 615,
    networkInMbps: 94.1,
    networkOutMbps: 178.9,
    uptime: '19d 04h 52m',
    lastHeartbeat: '4s ago',
    dockerVersion: '27.3.1',
    os: 'Ubuntu 24.04.1 LTS',
    tags: ['Asia Low-Ping', 'DDoS Filtered'],
    overAllocationPct: 15,
    sftpPort: 2022,
    bindAddress: '0.0.0.0',
    tlsEnabled: true,
  },
  {
    id: 'node-us-01',
    name: 'IAD-Core-02',
    fqdn: 'iad02.node.silentpanel.net',
    locationId: 'loc-us',
    locationName: 'us-iad-1 · Ashburn',
    status: 'degraded',
    agentVersion: 'v2.3.9',
    cpuCores: 8,
    cpuUsagePct: 84,
    ramTotalMb: 32768,
    ramUsedMb: 28672,
    diskTotalGb: 800,
    diskUsedGb: 512,
    networkInMbps: 211.4,
    networkOutMbps: 344.2,
    uptime: '7d 16h 09m',
    lastHeartbeat: '18s ago',
    dockerVersion: '26.1.4',
    os: 'Debian 12',
    tags: ['Modded Pool', 'Upgrade Pending'],
    overAllocationPct: 0,
    sftpPort: 2022,
    bindAddress: '0.0.0.0',
    tlsEnabled: true,
  },
  {
    id: 'node-fra-02',
    name: 'FRA-Archive-02',
    fqdn: 'fra02.node.silentpanel.net',
    locationId: 'loc-eu',
    locationName: 'eu-fra-1 · Frankfurt',
    status: 'maintenance',
    agentVersion: 'v2.4.0',
    cpuCores: 8,
    cpuUsagePct: 12,
    ramTotalMb: 32768,
    ramUsedMb: 6144,
    diskTotalGb: 4000,
    diskUsedGb: 1940,
    networkInMbps: 14.2,
    networkOutMbps: 9.8,
    uptime: '2d 01h 40m',
    lastHeartbeat: '6s ago',
    dockerVersion: '27.3.1',
    os: 'Ubuntu 24.04.1 LTS',
    tags: ['Backup Mirror', 'Maintenance'],
    overAllocationPct: 0,
    sftpPort: 2022,
    bindAddress: '0.0.0.0',
    tlsEnabled: true,
  },
];

export const INITIAL_SERVERS: ServerInstance[] = [
  {
    id: 'srv-smp',
    identifier: 'sp-9a4f2c',
    name: 'SilentSMP Survival',
    description: 'Primary seasonal Paper survival realm with economy and land claims.',
    ownerName: 'Aarav Khan',
    ownerEmail: 'aarav@silentpanel.net',
    nodeId: 'node-fra-01',
    nodeName: 'FRA-Ryzen-01',
    address: 'play.silentsmp.net',
    port: 25565,
    edition: 'Java',
    software: 'Paper',
    version: '1.21.4',
    javaRuntime: 'Eclipse Temurin 21 LTS',
    startupCommand: 'java -Xms1024M -Xmx8192M -XX:+UseG1GC -XX:+ParallelRefProcEnabled -jar server.jar --nogui',
    state: 'running',
    backdrop: 'overworld',
    cpuLimitPct: 400,
    cpuUsagePct: 142,
    ramLimitMb: 8192,
    ramUsageMb: 5940,
    diskLimitGb: 80,
    diskUsageGb: 34.2,
    playersOnline: 24,
    playersMax: 80,
    tps: 19.9,
    mspt: 18.4,
    uptime: '4d 18h 22m',
    tags: ['Survival', 'Public', 'Economy'],
    properties: {
      motd: 'SilentSMP Season 4 — Fresh Overworld & Custom Dungeons',
      gamemode: 'survival',
      difficulty: 'hard',
      maxPlayers: 80,
      viewDistance: 10,
      simulationDistance: 6,
      onlineMode: true,
      whitelist: false,
      pvp: true,
      allowFlight: false,
      spawnProtection: 16,
    },
  },
  {
    id: 'srv-skyblock',
    identifier: 'sp-3c8e1d',
    name: 'SkyBlock Horizon',
    description: 'Competitive island progression server running Purpur optimizations.',
    ownerName: 'Maya Patel',
    ownerEmail: 'maya@silentpanel.net',
    nodeId: 'node-sg-01',
    nodeName: 'SG-Epyc-01',
    address: 'sky.silentsmp.net',
    port: 25566,
    edition: 'Java',
    software: 'Purpur',
    version: '1.21.1',
    javaRuntime: 'Eclipse Temurin 21 LTS',
    startupCommand: 'java -Xms2048M -Xmx6144M -XX:+UseG1GC -jar purpur.jar --nogui',
    state: 'running',
    backdrop: 'ender',
    cpuLimitPct: 300,
    cpuUsagePct: 96,
    ramLimitMb: 6144,
    ramUsageMb: 4280,
    diskLimitGb: 60,
    diskUsageGb: 22.8,
    playersOnline: 16,
    playersMax: 60,
    tps: 20.0,
    mspt: 14.1,
    uptime: '11d 03h 14m',
    tags: ['SkyBlock', 'Season 2'],
    properties: {
      motd: 'SkyBlock Horizon — Void Islands & Weekly Leaderboards',
      gamemode: 'survival',
      difficulty: 'normal',
      maxPlayers: 60,
      viewDistance: 8,
      simulationDistance: 5,
      onlineMode: true,
      whitelist: false,
      pvp: false,
      allowFlight: true,
      spawnProtection: 0,
    },
  },
  {
    id: 'srv-forge',
    identifier: 'sp-7b1a9f',
    name: 'Create Industrial SMP',
    description: 'Whitelisted NeoForge engineering pack with train networks and shaders.',
    ownerName: 'Noah Weber',
    ownerEmail: 'noah@silentpanel.net',
    nodeId: 'node-us-01',
    nodeName: 'IAD-Core-02',
    address: 'create.silentsmp.net',
    port: 25570,
    edition: 'Java',
    software: 'NeoForge',
    version: '1.21.1',
    javaRuntime: 'Eclipse Temurin 21 LTS',
    startupCommand: 'java @user_jvm_args.txt @libraries/net/neoforged/neoforge/unix_args.txt nogui',
    state: 'running',
    backdrop: 'nether',
    cpuLimitPct: 400,
    cpuUsagePct: 238,
    ramLimitMb: 12288,
    ramUsageMb: 10820,
    diskLimitGb: 120,
    diskUsageGb: 61.5,
    playersOnline: 9,
    playersMax: 24,
    tps: 18.7,
    mspt: 32.8,
    uptime: '1d 09h 47m',
    tags: ['Modded', 'Whitelist'],
    properties: {
      motd: 'Create Industrial — Automation & Rail Network',
      gamemode: 'survival',
      difficulty: 'normal',
      maxPlayers: 24,
      viewDistance: 9,
      simulationDistance: 6,
      onlineMode: true,
      whitelist: true,
      pvp: false,
      allowFlight: true,
      spawnProtection: 8,
    },
  },
  {
    id: 'srv-proxy',
    identifier: 'sp-1d5e8a',
    name: 'Edge Network Proxy',
    description: 'Velocity ingress proxy routing players across EU, SG, and US shards.',
    ownerName: 'Aarav Khan',
    ownerEmail: 'aarav@silentpanel.net',
    nodeId: 'node-fra-01',
    nodeName: 'FRA-Ryzen-01',
    address: 'mc.silentpanel.net',
    port: 25577,
    edition: 'Java',
    software: 'Velocity',
    version: '3.4.0',
    javaRuntime: 'Eclipse Temurin 21 LTS',
    startupCommand: 'java -Xms512M -Xmx2048M -XX:+UseG1GC -jar velocity.jar',
    state: 'running',
    backdrop: 'ender',
    cpuLimitPct: 200,
    cpuUsagePct: 22,
    ramLimitMb: 2048,
    ramUsageMb: 910,
    diskLimitGb: 15,
    diskUsageGb: 2.1,
    playersOnline: 49,
    playersMax: 500,
    tps: null,
    mspt: null,
    uptime: '38d 07h 55m',
    tags: ['Proxy', 'Edge'],
    properties: {
      motd: 'SilentPanel Network — EU / SG / US Multi-Realm',
      gamemode: 'adventure',
      difficulty: 'peaceful',
      maxPlayers: 500,
      viewDistance: 6,
      simulationDistance: 4,
      onlineMode: true,
      whitelist: false,
      pvp: false,
      allowFlight: false,
      spawnProtection: 0,
    },
  },
  {
    id: 'srv-staging',
    identifier: 'sp-5e2b4c',
    name: 'Event Arena Staging',
    description: 'Private testing arena for weekend PvP tournaments and map builds.',
    ownerName: 'Zainab Ali',
    ownerEmail: 'zainab@silentpanel.net',
    nodeId: 'node-fra-01',
    nodeName: 'FRA-Ryzen-01',
    address: '194.163.142.18',
    port: 25582,
    edition: 'Java',
    software: 'Paper',
    version: '1.21.4',
    javaRuntime: 'Eclipse Temurin 21 LTS',
    startupCommand: 'java -Xms1024M -Xmx4096M -jar server.jar --nogui',
    state: 'offline',
    backdrop: 'nether',
    cpuLimitPct: 200,
    cpuUsagePct: 0,
    ramLimitMb: 4096,
    ramUsageMb: 0,
    diskLimitGb: 40,
    diskUsageGb: 8.6,
    playersOnline: 0,
    playersMax: 32,
    tps: null,
    mspt: null,
    uptime: 'Offline',
    tags: ['Staging', 'PvP'],
    properties: {
      motd: 'Tournament Arena — Maintenance Window',
      gamemode: 'adventure',
      difficulty: 'hard',
      maxPlayers: 32,
      viewDistance: 8,
      simulationDistance: 5,
      onlineMode: true,
      whitelist: true,
      pvp: true,
      allowFlight: false,
      spawnProtection: 4,
    },
  },
];

export const INITIAL_ALLOCATIONS: AllocationRecord[] = [
  { id: 'alc-1', nodeId: 'node-fra-01', nodeName: 'FRA-Ryzen-01', ip: '194.163.142.18', ipVersion: 'IPv4', port: 25565, alias: 'play.silentsmp.net', assignedServerId: 'srv-smp', assignedServerName: 'SilentSMP Survival', isPrimary: true, status: 'in-use' },
  { id: 'alc-2', nodeId: 'node-fra-01', nodeName: 'FRA-Ryzen-01', ip: '194.163.142.18', ipVersion: 'IPv4', port: 25577, alias: 'mc.silentpanel.net', assignedServerId: 'srv-proxy', assignedServerName: 'Edge Network Proxy', isPrimary: true, status: 'in-use' },
  { id: 'alc-3', nodeId: 'node-fra-01', nodeName: 'FRA-Ryzen-01', ip: '194.163.142.18', ipVersion: 'IPv4', port: 25582, alias: 'arena-eu', assignedServerId: 'srv-staging', assignedServerName: 'Event Arena Staging', isPrimary: true, status: 'in-use' },
  { id: 'alc-4', nodeId: 'node-fra-01', nodeName: 'FRA-Ryzen-01', ip: '194.163.142.18', ipVersion: 'IPv4', port: 25583, alias: '', isPrimary: false, status: 'available' },
  { id: 'alc-5', nodeId: 'node-fra-01', nodeName: 'FRA-Ryzen-01', ip: '194.163.142.18', ipVersion: 'IPv4', port: 25584, alias: '', isPrimary: false, status: 'available' },
  { id: 'alc-6', nodeId: 'node-sg-01', nodeName: 'SG-Epyc-01', ip: '103.186.94.22', ipVersion: 'IPv4', port: 25566, alias: 'sky.silentsmp.net', assignedServerId: 'srv-skyblock', assignedServerName: 'SkyBlock Horizon', isPrimary: true, status: 'in-use' },
  { id: 'alc-7', nodeId: 'node-sg-01', nodeName: 'SG-Epyc-01', ip: '103.186.94.22', ipVersion: 'IPv4', port: 25567, alias: 'voice-udp', isPrimary: false, status: 'reserved' },
  { id: 'alc-8', nodeId: 'node-sg-01', nodeName: 'SG-Epyc-01', ip: '2400:8901::22', ipVersion: 'IPv6', port: 25566, alias: '', isPrimary: false, status: 'available' },
  { id: 'alc-9', nodeId: 'node-us-01', nodeName: 'IAD-Core-02', ip: '45.88.211.74', ipVersion: 'IPv4', port: 25570, alias: 'create.silentsmp.net', assignedServerId: 'srv-forge', assignedServerName: 'Create Industrial SMP', isPrimary: true, status: 'in-use' },
  { id: 'alc-10', nodeId: 'node-us-01', nodeName: 'IAD-Core-02', ip: '45.88.211.74', ipVersion: 'IPv4', port: 25571, alias: '', isPrimary: false, status: 'available' },
];

export const INITIAL_CONSOLE_LOGS: Record<string, ConsoleLine[]> = {
  'srv-smp': [
    { id: 'l1', timestamp: '14:21:03', level: 'INFO', source: 'ServerMain', message: 'Environment: Environment[sessionHost=https://sessionserver.mojang.com]' },
    { id: 'l2', timestamp: '14:21:05', level: 'INFO', source: 'Paper', message: 'Loaded 1,342 recipes and 1,411 advancements in 1,824ms' },
    { id: 'l3', timestamp: '14:21:07', level: 'INFO', source: 'Server thread', message: 'Starting minecraft server version 1.21.4 (Paper build #189)' },
    { id: 'l4', timestamp: '14:21:08', level: 'INFO', source: 'Spark', message: 'Background profiler enabled — monitoring tick health at 10s intervals' },
    { id: 'l5', timestamp: '14:21:10', level: 'INFO', source: 'LuckPerms', message: 'Storage initialized cleanly using MariaDB connection pool (4 active).' },
    { id: 'l6', timestamp: '14:21:11', level: 'WARN', source: 'Essentials', message: 'Version check skipped: update channel pinned to stable branch.' },
    { id: 'l7', timestamp: '14:21:12', level: 'INFO', source: 'Chunky', message: 'Pre-generation cache verified for world, world_nether, world_the_end.' },
    { id: 'l8', timestamp: '14:21:14', level: 'SYSTEM', source: 'SilentPanel', message: 'Done (9.412s)! Container healthy on 194.163.142.18:25565' },
    { id: 'l9', timestamp: '14:24:19', level: 'INFO', source: 'Server thread', message: 'Kairo_MC[/182.19.44.8:53214] logged in with entity id 412 at (184.5, 72.0, -91.2)' },
    { id: 'l10', timestamp: '14:25:02', level: 'INFO', source: 'Server thread', message: 'MiraBuilds joined the game' },
    { id: 'l11', timestamp: '14:26:41', level: 'WARN', source: 'Watchdog', message: 'Brief GC pause detected (84ms) during chunk unload burst in region r.2.-3' },
  ],
  'srv-skyblock': [
    { id: 'sb1', timestamp: '13:10:02', level: 'INFO', source: 'Purpur', message: 'Starting Purpur server version 1.21.1-2329 on port 25566' },
    { id: 'sb2', timestamp: '13:10:08', level: 'INFO', source: 'SuperiorSkyblock', message: 'Loaded 418 islands and 1,290 player profiles in 1,104ms' },
    { id: 'sb3', timestamp: '13:10:11', level: 'SYSTEM', source: 'SilentPanel', message: 'Done (8.91s)! TPS nominal at 20.0' },
  ],
  'srv-forge': [
    { id: 'fg1', timestamp: '11:02:14', level: 'INFO', source: 'NeoForge', message: 'Loading 94 mods across 16 parallel workers' },
    { id: 'fg2', timestamp: '11:02:38', level: 'WARN', source: 'Create', message: 'Flywheel contraption buffer nearing 78% allocation in chunk (14, -22)' },
    { id: 'fg3', timestamp: '11:02:45', level: 'ERROR', source: 'ModLoader', message: 'Optional dependency "jade-addons" missing — continuing without integration.' },
    { id: 'fg4', timestamp: '11:02:51', level: 'SYSTEM', source: 'SilentPanel', message: 'Done (37.2s)! Ready on 45.88.211.74:25570' },
  ],
};

export const INITIAL_FILES: FileEntry[] = [
  { id: 'f-world', name: 'world', path: '/world', type: 'folder', sizeBytes: 18421000000, modified: '2 mins ago' },
  { id: 'f-plugins', name: 'plugins', path: '/plugins', type: 'folder', sizeBytes: 248000000, modified: '18 mins ago' },
  { id: 'f-config', name: 'config', path: '/config', type: 'folder', sizeBytes: 420000, modified: '1 hour ago' },
  { id: 'f-logs', name: 'logs', path: '/logs', type: 'folder', sizeBytes: 14800000, modified: '1 min ago' },
  {
    id: 'f-props',
    name: 'server.properties',
    path: '/server.properties',
    type: 'file',
    sizeBytes: 1482,
    modified: '14 mins ago',
    language: 'properties',
    content: `# SilentSMP Survival — Minecraft 1.21.4
server-port=25565
motd=SilentSMP Season 4 \\u2014 Fresh Overworld & Custom Dungeons
gamemode=survival
difficulty=hard
max-players=80
view-distance=10
simulation-distance=6
online-mode=true
white-list=false
pvp=true
allow-flight=false
spawn-protection=16
enable-status=true
enforce-secure-profile=true
sync-chunk-writes=true
network-compression-threshold=256`,
  },
  {
    id: 'f-paper',
    name: 'config/paper-global.yml',
    path: '/config/paper-global.yml',
    type: 'file',
    sizeBytes: 3890,
    modified: '3 hours ago',
    language: 'yaml',
    content: `# Paper Global Configuration
_version: 29
chunk-loading-advanced:
  auto-config-send-distance: true
  player-max-concurrent-chunk-generates: 0
  player-max-concurrent-chunk-loads: 0
collisions:
  enable-player-collisions: true
  send-full-pos-for-hard-colliding-entities: true
misc:
  max-joins-per-tick: 5
  fix-entity-position-desync: true
proxies:
  velocity:
    enabled: true
    online-mode: true
    secret: "[REDACTED]"
timings:
  enabled: false`,
  },
  {
    id: 'f-ops',
    name: 'ops.json',
    path: '/ops.json',
    type: 'file',
    sizeBytes: 412,
    modified: '2 days ago',
    language: 'json',
    content: `[
  {
    "uuid": "5b7c82a0-41fd-4891-9e12-8b3f20c41d11",
    "name": "AaravDev",
    "level": 4,
    "bypassesPlayerLimit": true
  },
  {
    "uuid": "9c3d41e2-11ab-4f08-a224-5e7a19c30a88",
    "name": "MiraBuilds",
    "level": 3,
    "bypassesPlayerLimit": false
  }
]`,
  },
  {
    id: 'f-start',
    name: 'start.sh',
    path: '/start.sh',
    type: 'file',
    sizeBytes: 584,
    modified: '5 days ago',
    language: 'shell',
    content: `#!/usr/bin/env bash
set -euo pipefail

JAVA_BIN="/opt/temurin-21/bin/java"
MEMORY="8192M"

exec "$JAVA_BIN" \\
  -Xms1024M -Xmx"$MEMORY" \\
  -XX:+UseG1GC \\
  -XX:+ParallelRefProcEnabled \\
  -XX:MaxGCPauseMillis=200 \\
  -XX:+UnlockExperimentalVMOptions \\
  -XX:+DisableExplicitGC \\
  -jar server.jar --nogui`,
  },
  {
    id: 'f-eula',
    name: 'eula.txt',
    path: '/eula.txt',
    type: 'file',
    sizeBytes: 128,
    modified: '14 days ago',
    language: 'properties',
    content: `# By changing the setting below to TRUE you agree to Mojang EULA
eula=true`,
  },
  {
    id: 'f-readme',
    name: 'README.md',
    path: '/README.md',
    type: 'file',
    sizeBytes: 740,
    modified: '6 days ago',
    language: 'markdown',
    content: `# SilentSMP Operations Notes

- Backup window: Daily 04:00 UTC to FRA-Archive-02
- Proxy ingress: Velocity 3.4.0 via mc.silentpanel.net
- Plugin update policy: Verify compatibility on Event Arena Staging first.`,
  },
];

export const INITIAL_BACKUPS: BackupEntry[] = [
  { id: 'bk-1', serverId: 'srv-smp', serverName: 'SilentSMP Survival', name: 'nightly-2026-12-23-0400', sizeBytes: 4210000000, createdAt: 'Today, 04:00 UTC', storage: 'S3 Compatible', status: 'verified', type: 'scheduled', checksum: 'sha256:8f4e...2a91', locked: true },
  { id: 'bk-2', serverId: 'srv-smp', serverName: 'SilentSMP Survival', name: 'pre-paper-189-upgrade', sizeBytes: 4180000000, createdAt: 'Yesterday, 19:14 UTC', storage: 'Local NVMe', status: 'verified', type: 'manual', checksum: 'sha256:3b19...c7d4', locked: false },
  { id: 'bk-3', serverId: 'srv-skyblock', serverName: 'SkyBlock Horizon', name: 'nightly-skyblock-0400', sizeBytes: 1940000000, createdAt: 'Today, 04:05 UTC', storage: 'Local NVMe', status: 'verified', type: 'scheduled', checksum: 'sha256:9d0a...11f6', locked: false },
  { id: 'bk-4', serverId: 'srv-forge', serverName: 'Create Industrial SMP', name: 'modpack-snapshot-v12', sizeBytes: 6820000000, createdAt: '2 days ago', storage: 'S3 Compatible', status: 'verified', type: 'manual', checksum: 'sha256:4a21...88e0', locked: true },
];

export const INITIAL_SCHEDULES: ScheduleTask[] = [
  { id: 'sch-1', serverId: 'srv-smp', name: 'Daily Off-Peak Restart', action: 'restart', payload: 'say Server restarting in 60 seconds...', cron: '0 4 * * *', humanSchedule: 'Every day at 04:00 UTC', enabled: true, lastRun: 'Today, 04:00', nextRun: 'Tomorrow, 04:00' },
  { id: 'sch-2', serverId: 'srv-smp', name: 'Automated World Backup', action: 'backup', payload: 'Archive world + plugins to S3', cron: '30 4 * * *', humanSchedule: 'Every day at 04:30 UTC', enabled: true, lastRun: 'Today, 04:30', nextRun: 'Tomorrow, 04:30' },
  { id: 'sch-3', serverId: 'srv-smp', name: 'Hourly Save-All Check', action: 'command', payload: 'save-all flush', cron: '0 * * * *', humanSchedule: 'Every hour on the hour', enabled: true, lastRun: '14:00 UTC', nextRun: '15:00 UTC' },
  { id: 'sch-4', serverId: 'srv-smp', name: 'Weekend Maintenance Window', action: 'maintenance', payload: 'whitelist on', cron: '0 2 * * 0', humanSchedule: 'Sundays at 02:00 UTC', enabled: false, lastRun: 'Never', nextRun: 'Paused' },
];

export const INITIAL_PLAYERS: PlayerRecord[] = [
  { id: 'pl-1', username: 'AaravDev', uuid: '5b7c82a0-41fd-4891-9e12', role: 'op', pingMs: 24, playtime: '142h 18m', world: 'world', lastSeen: 'Online now' },
  { id: 'pl-2', username: 'MiraBuilds', uuid: '9c3d41e2-11ab-4f08-a224', role: 'online', pingMs: 38, playtime: '98h 44m', world: 'world', lastSeen: 'Online now' },
  { id: 'pl-3', username: 'Kairo_MC', uuid: '1f2e3d4c-5b6a-4789-9120', role: 'online', pingMs: 51, playtime: '64h 09m', world: 'world_nether', lastSeen: 'Online now' },
  { id: 'pl-4', username: 'NoxRedstone', uuid: 'a9b8c7d6-e5f4-4321-8765', role: 'online', pingMs: 62, playtime: '51h 30m', world: 'world', lastSeen: 'Online now' },
  { id: 'pl-5', username: 'SoraCraft', uuid: 'f0e1d2c3-b4a5-4968-7781', role: 'whitelisted', playtime: '28h 12m', lastSeen: '6 hours ago' },
  { id: 'pl-6', username: 'GriefBot99', uuid: '77aa88bb-99cc-44dd-eeff', role: 'banned', playtime: '0h 14m', lastSeen: '3 days ago', reason: 'Exploit attempt — automated anti-grief ban' },
];

export const INITIAL_MARKETPLACE: MarketplaceProject[] = [
  {
    id: 'mk-luckperms',
    name: 'LuckPerms',
    slug: 'luckperms',
    provider: 'Modrinth',
    category: 'plugins',
    author: 'Luck',
    summary: 'Advanced permissions management plugin with web editor and multi-server sync.',
    description: 'Industry-standard permissions platform supporting MariaDB, MySQL, PostgreSQL, and Velocity/BungeeCord synchronization.',
    downloads: '18.4M',
    version: '5.4.145',
    mcVersions: ['1.21.4', '1.21.1', '1.20.4'],
    loaders: ['Paper', 'Purpur', 'Velocity', 'Fabric'],
    updated: '2 weeks ago',
    installed: true,
    updateAvailable: '5.4.148',
    dependencies: [],
    accentColor: '#10b981',
  },
  {
    id: 'mk-spark',
    name: 'Spark Profiler',
    slug: 'spark',
    provider: 'Modrinth',
    category: 'plugins',
    author: 'Luck',
    summary: 'Lightweight CPU, memory, and TPS profiler for diagnosing server lag spikes.',
    description: 'Built-in tick health reporting, heap dumps, and interactive flamegraphs tailored for Paper and modded Minecraft servers.',
    downloads: '24.1M',
    version: '1.10.119',
    mcVersions: ['1.21.4', '1.21.1', '1.20.6'],
    loaders: ['Paper', 'Purpur', 'Fabric', 'NeoForge'],
    updated: '5 days ago',
    installed: true,
    dependencies: [],
    accentColor: '#f59e0b',
  },
  {
    id: 'mk-chunky',
    name: 'Chunky',
    slug: 'chunky',
    provider: 'Modrinth',
    category: 'plugins',
    author: 'pop4959',
    summary: 'Fast, safe chunk pre-generator to prevent exploration lag spikes.',
    description: 'Pre-generates Overworld, Nether, and End regions quietly in the background with customizable pause thresholds.',
    downloads: '12.7M',
    version: '1.4.28',
    mcVersions: ['1.21.4', '1.21.1', '1.20.4'],
    loaders: ['Paper', 'Purpur', 'Fabric', 'NeoForge'],
    updated: '1 month ago',
    installed: false,
    dependencies: [],
    accentColor: '#22d3ee',
  },
  {
    id: 'mk-worldedit',
    name: 'FastAsyncWorldEdit',
    slug: 'fawe',
    provider: 'Modrinth',
    category: 'plugins',
    author: 'IntellectualSites',
    summary: 'Blazing-fast asynchronous world editing and schematic pasting engine.',
    description: 'Reduces memory overhead and eliminates main-thread freezes during massive terrain operations and arena resets.',
    downloads: '9.8M',
    version: '2.12.2',
    mcVersions: ['1.21.4', '1.21.1'],
    loaders: ['Paper', 'Purpur'],
    updated: '9 days ago',
    installed: false,
    dependencies: [],
    accentColor: '#8b5cf6',
  },
  {
    id: 'mk-lithium',
    name: 'Lithium',
    slug: 'lithium',
    provider: 'Modrinth',
    category: 'mods',
    author: 'JellySquid',
    summary: 'General-purpose optimization mod improving physics, mob AI, and chunk ticking.',
    description: 'Preserves 100% vanilla gameplay mechanics while reducing average MSPT by up to 35% on busy survival servers.',
    downloads: '31.2M',
    version: '0.14.2',
    mcVersions: ['1.21.4', '1.21.1'],
    loaders: ['Fabric', 'NeoForge'],
    updated: '4 days ago',
    installed: false,
    dependencies: ['Fabric API (for Fabric)'],
    accentColor: '#34d399',
  },
  {
    id: 'mk-create',
    name: 'Create: Engineering Core',
    slug: 'create-core',
    provider: 'CurseForge',
    category: 'modpacks',
    author: 'simibubi',
    summary: 'Curated kinetic automation, rail transit, and industrial building pack.',
    description: 'Pre-tuned server pack with balanced chunk loading limits and clean memory profiles for 16–32 player SMP communities.',
    downloads: '4.6M',
    version: '6.0.2',
    mcVersions: ['1.21.1'],
    loaders: ['NeoForge'],
    updated: '3 weeks ago',
    installed: false,
    dependencies: ['NeoForge 21.1.x', 'Flywheel'],
    accentColor: '#f97316',
  },
  {
    id: 'mk-paper',
    name: 'Paper 1.21.4',
    slug: 'paper-mc',
    provider: 'Modrinth',
    category: 'software',
    author: 'PaperMC',
    summary: 'High-performance Minecraft Java server software with full Bukkit/Spigot compatibility.',
    description: 'Recommended production engine for public SMPs, lobbies, and minigame networks with asynchronous chunk I/O.',
    downloads: '52.0M',
    version: 'Build #189',
    mcVersions: ['1.21.4'],
    loaders: ['Paper'],
    updated: 'Today',
    installed: true,
    dependencies: ['Java 21 LTS'],
    accentColor: '#06b6d4',
  },
  {
    id: 'mk-faith',
    name: 'Obsidian UI Pack',
    slug: 'obsidian-ui-pack',
    provider: 'Modrinth',
    category: 'resourcepacks',
    author: 'SilentStudio',
    summary: 'Minimalist dark server resource pack for custom menus and clean bitmap glyphs.',
    description: 'Lightweight 1.8 MB server resource pack offering crisp dark GUI plates with zero framerate penalty.',
    downloads: '412K',
    version: '2.1.0',
    mcVersions: ['1.21.4', '1.21.1', '1.20.4'],
    loaders: ['Paper', 'Purpur', 'Vanilla'],
    updated: '12 days ago',
    installed: false,
    dependencies: [],
    accentColor: '#d4a843',
  },
];

export const INITIAL_USERS: PanelUser[] = [
  { id: 'u-1', username: 'Aarav Khan', email: 'aarav@silentpanel.net', role: 'Full Administrator', twoFactorEnabled: true, serversOwned: 2, status: 'active', lastLogin: 'Just now' },
  { id: 'u-2', username: 'Maya Patel', email: 'maya@silentpanel.net', role: 'Server Owner', twoFactorEnabled: true, serversOwned: 1, status: 'active', lastLogin: '14 mins ago' },
  { id: 'u-3', username: 'Noah Weber', email: 'noah@silentpanel.net', role: 'Infrastructure Admin', twoFactorEnabled: true, serversOwned: 1, status: 'active', lastLogin: '2 hours ago' },
  { id: 'u-4', username: 'Zainab Ali', email: 'zainab@silentpanel.net', role: 'Support Staff', twoFactorEnabled: false, serversOwned: 1, status: 'active', lastLogin: 'Yesterday' },
  { id: 'u-5', username: 'Lucas Meyer', email: 'lucas@community.gg', role: 'Moderator', twoFactorEnabled: false, serversOwned: 0, status: 'invited', lastLogin: 'Pending invite' },
];

export const INITIAL_DNS: DnsRecord[] = [
  { id: 'dns-1', type: 'A', name: 'panel.silentpanel.net', content: '194.163.142.18', proxied: true, ttl: 'Auto', status: 'verified' },
  { id: 'dns-2', type: 'A', name: 'play.silentsmp.net', content: '194.163.142.18', proxied: false, ttl: '300s', status: 'verified' },
  { id: 'dns-3', type: 'SRV', name: '_minecraft._tcp.play', content: '0 5 25565 play.silentsmp.net', proxied: false, ttl: '300s', status: 'verified' },
  { id: 'dns-4', type: 'CNAME', name: 'sky.silentsmp.net', content: 'sg01.node.silentpanel.net', proxied: false, ttl: 'Auto', status: 'pending' },
  { id: 'dns-5', type: 'TXT', name: '_silentpanel-verify', content: 'sp-verify=9c84e1b0f2', proxied: false, ttl: '3600s', status: 'mismatch' },
];

export const INITIAL_TUNNELS: TunnelRoute[] = [
  { id: 'tun-1', hostname: 'panel.silentpanel.net', service: 'https://127.0.0.1:3000', tunnelName: 'eu-prod-ingress', protocol: 'HTTPS', status: 'healthy', originTls: true },
  { id: 'tun-2', hostname: 'api.silentpanel.net', service: 'http://127.0.0.1:4000', tunnelName: 'eu-prod-ingress', protocol: 'HTTPS', status: 'healthy', originTls: false },
  { id: 'tun-3', hostname: 'sftp.fra01.silentpanel.net', service: 'ssh://10.20.0.12:2022', tunnelName: 'eu-prod-ingress', protocol: 'SSH', status: 'healthy', originTls: false },
  { id: 'tun-4', hostname: 'metrics.iad02.silentpanel.net', service: 'http://10.40.1.9:9100', tunnelName: 'us-edge-tunnel', protocol: 'HTTPS', status: 'degraded', originTls: true },
];

export const INITIAL_EGGS: EggTemplate[] = [
  { id: 'egg-paper', name: 'Paper MC (Java 21)', category: 'Minecraft Java', dockerImage: 'ghcr.io/silentpanel/java:21-alpine', defaultJava: 'Temurin 21 LTS', startup: 'java -Xms1024M -Xmx{{MEMORY}}M -XX:+UseG1GC -jar {{JAR_FILE}} --nogui', variables: 6, serversUsing: 12 },
  { id: 'egg-purpur', name: 'Purpur Optimized', category: 'Minecraft Java', dockerImage: 'ghcr.io/silentpanel/java:21-alpine', defaultJava: 'Temurin 21 LTS', startup: 'java -Xms2048M -Xmx{{MEMORY}}M -XX:+UseG1GC -jar purpur.jar --nogui', variables: 7, serversUsing: 5 },
  { id: 'egg-neoforge', name: 'NeoForge Modded', category: 'Modded Java', dockerImage: 'ghcr.io/silentpanel/java:21-modded', defaultJava: 'Temurin 21 LTS', startup: 'java @user_jvm_args.txt @unix_args.txt nogui', variables: 8, serversUsing: 4 },
  { id: 'egg-fabric', name: 'Fabric Loader', category: 'Modded Java', dockerImage: 'ghcr.io/silentpanel/java:21-alpine', defaultJava: 'Temurin 21 LTS', startup: 'java -Xms1024M -Xmx{{MEMORY}}M -jar fabric-server-launch.jar nogui', variables: 5, serversUsing: 3 },
  { id: 'egg-velocity', name: 'Velocity Proxy', category: 'Proxies', dockerImage: 'ghcr.io/silentpanel/java:21-alpine', defaultJava: 'Temurin 21 LTS', startup: 'java -Xms512M -Xmx{{MEMORY}}M -jar velocity.jar', variables: 4, serversUsing: 2 },
  { id: 'egg-bedrock', name: 'Bedrock Dedicated', category: 'Minecraft Bedrock', dockerImage: 'ghcr.io/silentpanel/bedrock:latest', defaultJava: 'Native Binary', startup: './bedrock_server', variables: 6, serversUsing: 1 },
];

export const INITIAL_ACTIVITY: ActivityEvent[] = [
  { id: 'act-1', actor: 'Aarav Khan', action: 'Saved configuration', target: 'SilentSMP Survival / server.properties', category: 'server', severity: 'info', timestamp: '14 mins ago' },
  { id: 'act-2', actor: 'System', action: 'Backup verified', target: 'nightly-2026-12-23-0400 (S3)', category: 'backup', severity: 'info', timestamp: '38 mins ago' },
  { id: 'act-3', actor: 'Watchdog', action: 'High CPU load warning', target: 'IAD-Core-02 (84% utilization)', category: 'node', severity: 'warning', timestamp: '1 hour ago' },
  { id: 'act-4', actor: 'Noah Weber', action: 'Updated firewall allocation', target: '103.186.94.22:25567 (reserved)', category: 'network', severity: 'info', timestamp: '3 hours ago' },
  { id: 'act-5', actor: 'Auth Guard', action: 'Blocked failed 2FA login', target: 'unknown-ip · 185.220.101.4', category: 'security', severity: 'error', timestamp: '5 hours ago' },
  { id: 'act-6', actor: 'Maya Patel', action: 'Installed plugin Spark v1.10.119', target: 'SkyBlock Horizon', category: 'server', severity: 'info', timestamp: '6 hours ago' },
];

export const TELEMETRY_SERIES: Record<'1h' | '6h' | '24h' | '7d', { label: string; cpu: number; ram: number; net: number; tps: number }[]> = {
  '1h': [
    { label: '13:30', cpu: 41, ram: 64, net: 185, tps: 20.0 },
    { label: '13:40', cpu: 46, ram: 66, net: 210, tps: 19.9 },
    { label: '13:50', cpu: 52, ram: 67, net: 248, tps: 19.8 },
    { label: '14:00', cpu: 49, ram: 68, net: 226, tps: 20.0 },
    { label: '14:10', cpu: 58, ram: 70, net: 292, tps: 19.7 },
    { label: '14:20', cpu: 53, ram: 69, net: 264, tps: 19.9 },
    { label: '14:30', cpu: 48, ram: 68, net: 242, tps: 20.0 },
  ],
  '6h': [
    { label: '09:00', cpu: 28, ram: 56, net: 96, tps: 20.0 },
    { label: '10:00', cpu: 34, ram: 58, net: 132, tps: 20.0 },
    { label: '11:00', cpu: 44, ram: 62, net: 178, tps: 19.9 },
    { label: '12:00', cpu: 56, ram: 67, net: 244, tps: 19.8 },
    { label: '13:00', cpu: 62, ram: 71, net: 288, tps: 19.6 },
    { label: '14:00', cpu: 49, ram: 68, net: 240, tps: 19.9 },
  ],
  '24h': [
    { label: '00:00', cpu: 39, ram: 63, net: 162, tps: 19.9 },
    { label: '04:00', cpu: 22, ram: 51, net: 74, tps: 20.0 },
    { label: '08:00', cpu: 31, ram: 56, net: 118, tps: 20.0 },
    { label: '12:00', cpu: 54, ram: 66, net: 238, tps: 19.8 },
    { label: '16:00', cpu: 68, ram: 74, net: 334, tps: 19.5 },
    { label: '20:00', cpu: 72, ram: 76, net: 368, tps: 19.4 },
    { label: '23:00', cpu: 48, ram: 68, net: 242, tps: 19.9 },
  ],
  '7d': [
    { label: 'Mon', cpu: 44, ram: 62, net: 190, tps: 19.9 },
    { label: 'Tue', cpu: 49, ram: 64, net: 218, tps: 19.9 },
    { label: 'Wed', cpu: 52, ram: 66, net: 236, tps: 19.8 },
    { label: 'Thu', cpu: 47, ram: 65, net: 208, tps: 19.9 },
    { label: 'Fri', cpu: 64, ram: 72, net: 312, tps: 19.6 },
    { label: 'Sat', cpu: 76, ram: 79, net: 404, tps: 19.3 },
    { label: 'Sun', cpu: 71, ram: 76, net: 372, tps: 19.5 },
  ],
};

export const ROLE_MATRIX: {
  role: string;
  description: string;
  permissions: Record<string, boolean>;
}[] = [
  {
    role: 'Full Administrator',
    description: 'Unrestricted infrastructure, billing, security, and server access.',
    permissions: { servers: true, console: true, files: true, marketplace: true, backups: true, nodes: true, allocations: true, users: true, domains: true },
  },
  {
    role: 'Infrastructure Admin',
    description: 'Manages cluster nodes, allocations, networking, and Cloudflare tunnels.',
    permissions: { servers: true, console: true, files: false, marketplace: false, backups: true, nodes: true, allocations: true, users: false, domains: true },
  },
  {
    role: 'Server Owner',
    description: 'Full control over assigned Minecraft servers, plugins, and subusers.',
    permissions: { servers: true, console: true, files: true, marketplace: true, backups: true, nodes: false, allocations: false, users: false, domains: false },
  },
  {
    role: 'Support Staff',
    description: 'Assists players with console diagnostics, restarts, and backups.',
    permissions: { servers: true, console: true, files: false, marketplace: false, backups: true, nodes: false, allocations: false, users: false, domains: false },
  },
  {
    role: 'Moderator',
    description: 'View server state, moderate players, and run approved commands.',
    permissions: { servers: true, console: true, files: false, marketplace: false, backups: false, nodes: false, allocations: false, users: false, domains: false },
  },
  {
    role: 'Read Only',
    description: 'Auditor access to telemetry, activity feeds, and configuration views.',
    permissions: { servers: true, console: false, files: false, marketplace: false, backups: false, nodes: false, allocations: false, users: false, domains: false },
  },
];

export const MC_COMMAND_SUGGESTIONS = [
  'say Hello everyone! Welcome to SilentSMP',
  'tps',
  'list',
  'save-all flush',
  'whitelist on',
  'whitelist off',
  'spark profiler start --timeout 30',
  'time set day',
  'weather clear',
  'op AaravDev',
  'gamerule keepInventory true',
];
