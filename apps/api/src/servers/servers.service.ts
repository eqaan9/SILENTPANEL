import { Injectable, NotFoundException, ForbiddenException, BadRequestException, ConflictException, OnModuleDestroy, OnModuleInit, Logger } from '@nestjs/common';
import { prisma } from '../prisma';
import { AgentClientService } from '../agent/agent-client.service';
import { MinecraftService } from '../minecraft/minecraft.service';
import { effectiveNodeStatus } from '../nodes/node-status';
import * as crypto from 'crypto';

const PROPERTY_ENV: Record<string, string> = {
  motd: 'MOTD',
  maxPlayers: 'MAX_PLAYERS',
  difficulty: 'DIFFICULTY',
  gamemode: 'GAMEMODE',
  viewDistance: 'VIEW_DISTANCE',
  onlineMode: 'ONLINE_MODE',
  pvp: 'PVP',
  hardcore: 'HARDCORE',
  simulationDistance: 'SIMULATION_DISTANCE',
  levelName: 'LEVEL',
  levelSeed: 'SEED',
  allowNether: 'ALLOW_NETHER',
  spawnProtection: 'SPAWN_PROTECTION',
};

const DEFAULT_PROPERTIES = {
  motd: 'A SILENTPANEL Minecraft Server',
  maxPlayers: 20,
  difficulty: 'normal',
  gamemode: 'survival',
  // Lower view and simulation distance keeps the server at 20 TPS on small plans.
  viewDistance: 6,
  simulationDistance: 5,
  spawnProtection: 0,
  syncChunkWrites: false,
  onlineMode: true,
  pvp: true,
  hardcore: false,
  whitelist: false,
};

const SOFTWARE_TYPES: Record<string, string> = {
  paper: 'PAPER',
  spigot: 'SPIGOT',
  purpur: 'PURPUR',
  fabric: 'FABRIC',
  forge: 'FORGE',
  neoforge: 'NEOFORGE',
  vanilla: 'VANILLA',
  velocity: 'VELOCITY',
  waterfall: 'WATERFALL',
};

const ALLOWED_SOFTWARE = ['paper', 'spigot', 'purpur', 'fabric', 'forge', 'neoforge', 'vanilla', 'velocity', 'waterfall'];
const BUILD_ENV: Record<string, string> = {
  paper: 'PAPER_BUILD',
  purpur: 'PURPUR_BUILD',
  fabric: 'FABRIC_LOADER_VERSION',
  forge: 'FORGE_VERSION',
  neoforge: 'NEOFORGE_VERSION',
};
const SOFTWARE_CLEAN_PATHS = ['server.jar', 'libraries', 'versions', 'cache', '.itzg', 'fabric-server-launch.jar', 'run.sh', 'unix_args.txt'];
const SOFTWARE_CLEAN_GLOBS = ['forge-*.jar', 'neoforge-*.jar', 'paper-*.jar', 'purpur-*.jar', 'quilt-server-launch.jar'];
const CONFIG_CLEAN_PATHS = ['server.properties', 'bukkit.yml', 'spigot.yml', 'paper.yml', 'commands.yml', 'permissions.yml', 'help.yml', 'ops.json', 'whitelist.json', 'banned-ips.json', 'banned-players.json', 'config'];

interface OpTracker {
  id: string;
  log: (message: string, progress?: number, step?: string, level?: 'info' | 'warn' | 'error') => Promise<void>;
}

interface OpLog { at: string; level: 'info' | 'warn' | 'error'; message: string }

function compareVersions(a: string, b: string): number {
  const pa = String(a).split('.').map((n) => Number(n) || 0);
  const pb = String(b).split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function softwareFamily(software: string): 'plugin' | 'mod' | 'vanilla' | 'proxy' {
  const s = String(software).toLowerCase();
  if (['paper', 'purpur', 'spigot'].includes(s)) return 'plugin';
  if (['fabric', 'forge', 'neoforge'].includes(s)) return 'mod';
  if (['velocity', 'waterfall'].includes(s)) return 'proxy';
  return 'vanilla';
}

@Injectable()
export class ServersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ServersService.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly agent: AgentClientService, private readonly minecraft: MinecraftService) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      this.syncRunning().catch(() => {});
    }, 5000);
    if (this.timer.unref) this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private isAdmin(role?: string) {
    return role === 'owner' || role === 'administrator';
  }

  private async canAccess(serverId: string, userId: string, role: string, write = false, permission?: string) {
    const server = await prisma.server.findUnique({ where: { id: serverId } });
    if (!server) throw new NotFoundException('Server not found');
    if (this.isAdmin(role) || server.ownerId === userId) return server;
    const sub = await prisma.serverSubuser.findUnique({ where: { serverId_userId: { serverId, userId } } });
    if (sub && sub.permissions.length) {
      if (!write) return server;
      const needed = permission ? [permission] : [];
      const allowed = sub.permissions.includes('*') || sub.permissions.includes('control') || needed.some((p) => sub.permissions.includes(p));
      if (allowed) return server;
    }
    throw new ForbiddenException('Not allowed');
  }

  private async canDo(serverId: string, userId: string, role: string, permission: string) {
    const server = await prisma.server.findUnique({ where: { id: serverId } });
    if (!server) throw new NotFoundException('Server not found');
    if (this.isAdmin(role) || server.ownerId === userId) return server;
    const sub = await prisma.serverSubuser.findUnique({ where: { serverId_userId: { serverId, userId } } });
    if (sub && (sub.permissions.includes('*') || sub.permissions.includes(permission) || (permission === 'power' && sub.permissions.includes('control')))) return server;
    throw new ForbiddenException('Not allowed');
  }

  async list(userId?: string, isAdmin?: boolean) {
    if (isAdmin) {
      return prisma.server.findMany({ orderBy: { createdAt: 'desc' }, include: { allocations: true, node: { select: { id: true, name: true, publicAddress: true } }, metrics: { orderBy: { recordedAt: 'desc' }, take: 1 } } });
    }
    if (!userId) return [];
    const subIds = (await prisma.serverSubuser.findMany({ where: { userId }, select: { serverId: true } })).map((s) => s.serverId);
    return prisma.server.findMany({
      where: { OR: [{ ownerId: userId }, { id: { in: subIds } }] },
      orderBy: { createdAt: 'desc' },
      include: { allocations: true, node: { select: { id: true, name: true, publicAddress: true } }, metrics: { orderBy: { recordedAt: 'desc' }, take: 1 } },
    });
  }

  async get(id: string, userId?: string, isAdmin?: boolean, role = 'customer') {
    if (isAdmin) {
      const s = await prisma.server.findUnique({ where: { id }, include: { allocations: true, node: true, metrics: { orderBy: { recordedAt: 'desc' }, take: 1 } } });
      if (!s) throw new NotFoundException('Server not found');
      return s;
    }
    if (!userId) throw new ForbiddenException('Not allowed');
    const s = await this.canAccess(id, userId, role);
    const full = await prisma.server.findUnique({ where: { id }, include: { allocations: true, node: true, metrics: { orderBy: { recordedAt: 'desc' }, take: 1 } } });
    return full ?? s;
  }

  isAdminRole(role: string) {
    return this.isAdmin(role);
  }

  async create(data: {
    name: string; ownerId: string; nodeId: string; software: string; version: string;
    javaVersion: string; memoryMb: number; cpuLimit: number; diskMb: number;
    allocationId?: string; startupCmd?: string;
  }) {
    const name = (data.name ?? '').trim();
    if (name.length < 2) throw new BadRequestException('Server name is too short');
    const software = (data.software ?? '').toLowerCase();
    if (!ALLOWED_SOFTWARE.includes(software)) throw new BadRequestException('Unsupported server software');
    const node = await prisma.node.findUnique({ where: { id: data.nodeId }, include: { servers: true } });
    if (!node) throw new BadRequestException('Node not found');
    const requestedMem = Math.max(128, Math.floor(Number(data.memoryMb) || 0));
    const requestedCpu = Math.max(0.1, Number(data.cpuLimit) || 0);
    const requestedDisk = Math.max(128, Math.floor(Number(data.diskMb) || 0));
    const usedMem = node.servers.reduce((sum, s) => sum + s.memoryMb, 0);
    const usedCpu = node.servers.reduce((sum, s) => sum + s.cpuLimit, 0);
    const usedDisk = node.servers.reduce((sum, s) => sum + s.diskMb, 0);
    if (node.memoryMb > 0 && usedMem + requestedMem > node.memoryMb) throw new BadRequestException('Node does not have enough free memory');
    if (node.cpuCores > 0 && usedCpu + requestedCpu > node.cpuCores) throw new BadRequestException('Node does not have enough free CPU');
    if (node.diskMb > 0 && usedDisk + requestedDisk > node.diskMb) throw new BadRequestException('Node does not have enough free disk');
    if (node.maintenance) throw new BadRequestException('Node is in maintenance mode');
    if (!node.agentSecret) throw new BadRequestException('Node is not enrolled');
    if (effectiveNodeStatus(node) !== 'online') {
      throw new BadRequestException('Node is offline');
    }

    const rconPassword = crypto.randomBytes(18).toString('base64url');
    const created = await prisma.$transaction(async (tx) => {
      let allocation: any = null;
      if (data.allocationId) {
        allocation = await tx.allocation.findUnique({ where: { id: data.allocationId } });
        if (!allocation || allocation.nodeId !== node.id) throw new BadRequestException('Allocation does not belong to this node');
        const reserved = await tx.allocation.updateMany({ where: { id: allocation.id, assigned: false }, data: { assigned: true, primary: true } });
        if (reserved.count === 0) throw new ConflictException('Allocation is already in use');
      } else {
        allocation = await tx.allocation.findFirst({ where: { nodeId: node.id, assigned: false }, orderBy: { port: 'asc' } });
        if (!allocation) throw new BadRequestException('No free allocation on this node. Add allocations first.');
        const reserved = await tx.allocation.updateMany({ where: { id: allocation.id, assigned: false }, data: { assigned: true, primary: true } });
        if (reserved.count === 0) throw new BadRequestException('No free allocation on this node. Add allocations first.');
      }
      const server = await tx.server.create({
        data: {
          name,
          ownerId: data.ownerId,
          nodeId: node.id,
          software,
          version: data.version,
          javaVersion: data.javaVersion,
          memoryMb: data.memoryMb,
          cpuLimit: data.cpuLimit,
          diskMb: data.diskMb,
          startupCmd: data.startupCmd,
          state: 'installing',
          lastStateChange: new Date(),
          settings: { properties: { ...DEFAULT_PROPERTIES }, rconPassword, ...(data as any).joinAddress ? { joinAddress: (data as any).joinAddress } : {}, ...(data as any).description ? { description: (data as any).description } : {} },
          primaryAllocationId: allocation.id,
          allocations: { connect: { id: allocation.id } },
        },
      });
      await tx.allocation.update({ where: { id: allocation.id }, data: { serverId: server.id } });
      return server;
    });

    const allocation = created.primaryAllocationId ? await prisma.allocation.findUnique({ where: { id: created.primaryAllocationId } }) : null;
    try {
      const res: any = await this.agent.createContainer(node.id, this.containerPayload(created, allocation));
      await prisma.server.update({ where: { id: created.id }, data: { containerId: res?.containerId ?? null, state: 'offline' } });
      return this.get(created.id, data.ownerId, true, 'owner');
    } catch (e: any) {
      // Roll back so a failed node action does not leave a broken server behind.
      if (created.primaryAllocationId) {
        await prisma.allocation.update({ where: { id: created.primaryAllocationId }, data: { assigned: false, serverId: null, primary: false } }).catch(() => {});
      }
      await prisma.server.delete({ where: { id: created.id } }).catch(() => {});
      throw new BadRequestException(`Node could not create the server container: ${e?.message ?? e}`);
    }
  }

  private containerPayload(server: any, allocation?: any) {
    const props = { ...DEFAULT_PROPERTIES, ...((server.settings as any)?.properties ?? {}) };
    const rconPassword = (server.settings as any)?.rconPassword || crypto.randomBytes(18).toString('base64url');
    const allocs = allocation ? [allocation] : [];
    const ports: Record<string, string> = {};
    if (allocs.length === 0) {
      // Caller loads allocations separately when restarting an existing container.
    }
    for (const a of allocs) ports['25565/tcp'] = String(a.port);
    // Give the JVM a moderate initial heap (half the limit, capped at 1024 MB).
    // A full-size initial heap makes the JVM reserve and touch all memory at
    // once, which can slow startup and cause OOM kills on small VPS plans.
    const initialMemory = Math.min(1024, Math.max(256, Math.floor(server.memoryMb / 2)));
    const env = [
      'EULA=TRUE',
      'OVERRIDE_SERVER_PROPERTIES=FALSE',
      `TYPE=${SOFTWARE_TYPES[String(server.software).toLowerCase()] ?? String(server.software).toUpperCase()}`,
      `VERSION=${server.version}`,
      `MEMORY=${server.memoryMb}M`,
      `INIT_MEMORY=${initialMemory}M`,
      // Aikar's flags are the standard G1GC profile for Paper/Spigot servers.
      'USE_AIKAR_FLAGS=true',
      'ENABLE_RCON=TRUE',
      `RCON_PASSWORD=${rconPassword}`,
      `RCON_PORT=25575`,
    ];
    for (const [key, envName] of Object.entries(PROPERTY_ENV)) {
      const v = (props as any)[key];
      if (v !== undefined && v !== null) env.push(`${envName}=${String(v)}`);
    }
    const sw = String(server.software).toLowerCase();
    const build = (server.settings as any)?.build;
    if (build && BUILD_ENV[sw]) env.push(`${BUILD_ENV[sw]}=${String(build)}`);
    return {
      serverId: server.id,
      image: `itzg/minecraft-server:java${server.javaVersion}`,
      env,
      memoryMb: server.memoryMb,
      cpuLimit: server.cpuLimit,
      diskMb: server.diskMb,
      ports,
      binds: [],
    };
  }

  private async fullContainerPayload(server: any) {
    const allocs = await prisma.allocation.findMany({ where: { serverId: server.id } });
    const primary = allocs.find((a) => a.id === server.primaryAllocationId) ?? allocs[0];
    const ordered = primary ? [primary, ...allocs.filter((a) => a.id !== primary.id)] : allocs;
    const payload = this.containerPayload(server, ordered[0]);
    ordered.slice(1).forEach((a, i) => { payload.ports[`255${66 + i}/tcp`] = String(a.port); });
    return payload;
  }

  async updateState(id: string, state: any) {
    return prisma.server.update({ where: { id }, data: { state, lastStateChange: new Date() } });
  }

  // Keep view and simulation distance inside a range that holds 20 TPS on small plans.
  private performanceProps(server: any) {
    const props: any = { ...DEFAULT_PROPERTIES, ...((server.settings as any)?.properties ?? {}) };
    if (!Number.isFinite(Number(props.viewDistance)) || Number(props.viewDistance) > 8) props.viewDistance = 6;
    if (!Number.isFinite(Number(props.simulationDistance)) || Number(props.simulationDistance) > 6) props.simulationDistance = 5;
    props.syncChunkWrites = false;
    return props;
  }

  async start(id: string, userId?: string, isAdmin?: boolean, role = 'customer') {
    const server = await this.canDo(id, userId as string, role, 'power');
    if (server.suspended) throw new BadRequestException('Server is suspended');
    if (server.state === 'running') return server;
    await this.updateState(id, 'starting');
    try {
      if (!server.containerId) {
        const payload = await this.fullContainerPayload(server);
        const res: any = await this.agent.createContainer(server.nodeId, payload);
        if (!res?.containerId) throw new Error('Node did not return a container id');
        await prisma.server.update({ where: { id }, data: { containerId: res.containerId } });
        server.containerId = res.containerId;
      }
      const props = this.performanceProps(server);
      await this.ensureServerProperties(server, props).catch(() => {});
      await this.agent.startServer(server.nodeId, id);
      const st = await this.agent.stateServer(server.nodeId, id);
      const state = st?.state === 'running' ? 'running' : 'starting';
      return this.updateState(id, state);
    } catch (e: any) {
      await this.updateState(id, 'error');
      throw new BadRequestException(`Node could not start the server: ${e?.message ?? e}`);
    }
  }

  async stop(id: string, userId?: string, isAdmin?: boolean, role = 'customer') {
    const server = await this.canDo(id, userId as string, role, 'power');
    await this.updateState(id, 'stopping');
    try {
      await this.agent.stopServer(server.nodeId, id);
      const st = await this.agent.stateServer(server.nodeId, id).catch(() => null);
      const state = st && st.state !== 'offline' ? 'stopping' : 'offline';
      return this.updateState(id, state);
    } catch (e: any) {
      await this.updateState(id, 'error');
      throw new BadRequestException(`Node could not stop the server: ${e?.message ?? e}`);
    }
  }

  async restart(id: string, userId?: string, isAdmin?: boolean, role = 'customer') {
    const server = await this.canDo(id, userId as string, role, 'power');
    await this.updateState(id, 'starting');
    try {
      const props = this.performanceProps(server);
      await this.ensureServerProperties(server, props).catch(() => {});
      await this.agent.restartServer(server.nodeId, id);
      const st = await this.agent.stateServer(server.nodeId, id);
      return this.updateState(id, st?.state === 'running' ? 'running' : 'starting');
    } catch (e: any) {
      await this.updateState(id, 'error');
      throw new BadRequestException(`Node could not restart the server: ${e?.message ?? e}`);
    }
  }

  async kill(id: string, userId?: string, isAdmin?: boolean, role = 'customer') {
    const server = await this.canDo(id, userId as string, role, 'power');
    try {
      await this.agent.killServer(server.nodeId, id);
      const st = await this.agent.stateServer(server.nodeId, id).catch(() => null);
      return this.updateState(id, st?.state ?? 'offline');
    } catch (e: any) {
      throw new BadRequestException(`Node could not kill the server: ${e?.message ?? e}`);
    }
  }

  async syncState(id: string, userId: string, isAdmin: boolean, role: string) {
    const server = await this.get(id, userId, isAdmin, role);
    if (!server.containerId) return server;
    try {
      const st = await this.agent.stateServer(server.nodeId, id);
      const map: Record<string, any> = { running: 'running', starting: 'starting', crashed: 'crashed', error: 'error', offline: 'offline' };
      const next = map[st?.state] ?? 'offline';
      if (next !== server.state) return this.updateState(id, next);
    } catch {
      // Node unreachable: leave the last confirmed state unchanged.
    }
    return server;
  }

  private async syncRunning() {
    // Also repair stale error/crashed states so a server recovers when its node is back online.
    const servers = await prisma.server.findMany({ where: { containerId: { not: null }, state: { in: ['running', 'starting', 'stopping', 'error', 'crashed'] } }, include: { node: true } });
    for (const s of servers) {
      if (effectiveNodeStatus(s.node) !== 'online') continue;
      try {
        const st = await this.agent.stateServer(s.nodeId, s.id);
        const next = st?.state === 'running' ? 'running' : st?.state === 'crashed' ? 'crashed' : 'offline';
        if (next !== s.state) await this.updateState(s.id, next);
        if (next === 'running') {
          const stats: any = await this.agent.statsServer(s.nodeId, s.id).catch(() => null);
          if (stats) {
            await prisma.serverMetric.create({
              data: {
                serverId: s.id,
                state: next,
                cpuPercent: Number(stats.cpuPercent ?? 0),
                memoryUsedMb: Math.round(Number(stats.memoryUsedMb ?? 0)),
                memoryLimitMb: Math.round(Number(stats.memoryLimitMb ?? s.memoryMb)),
                diskUsedMb: Math.round(Number(stats.diskUsedMb ?? 0)),
                networkRx: BigInt(Math.round(Number(stats.networkRx ?? 0))),
                networkTx: BigInt(Math.round(Number(stats.networkTx ?? 0))),
              },
            }).catch(() => {});
          }
        }
      } catch {
        // Keep last state when node cannot be reached.
      }
    }
  }

  async suspend(id: string, userId?: string, isAdmin?: boolean, role = 'customer') {
    const server = await this.get(id, userId, isAdmin, role);
    if (server.containerId) {
      await this.agent.stopServer(server.nodeId, id).catch(() => {});
    }
    const res = await prisma.server.update({ where: { id }, data: { suspended: true, state: 'offline', lastStateChange: new Date() } });
    this.broadcast(id, 'Server suspended');
    return res;
  }

  async unsuspend(id: string, userId?: string, isAdmin?: boolean, role = 'customer') {
    await this.get(id, userId, isAdmin, role);
    return prisma.server.update({ where: { id }, data: { suspended: false } });
  }

  private broadcast(_serverId: string, _line: string) {
    // Console gateway polls agent logs and state, so no direct coupling needed.
  }

  async tps(id: string, userId?: string, isAdmin?: boolean, role = 'customer') {
    const s = await this.get(id, userId, isAdmin, role);
    if (!s.containerId || !s.nodeId) return { available: false, reason: 'Server has no running container.' };
    try {
      const res: any = await this.agent.tpsServer(s.nodeId, id);
      return res ?? { available: false, reason: 'No response from agent.' };
    } catch (e: any) {
      return { available: false, reason: e?.message ?? 'Agent unreachable.' };
    }
  }

  async resources(id: string, userId?: string, isAdmin?: boolean, role = 'customer') {
    const s = await this.get(id, userId, isAdmin, role);
    const latest = await prisma.serverMetric.findFirst({ where: { serverId: id }, orderBy: { recordedAt: 'desc' } });
    let live: any = null;
    if (s.containerId) {
      live = await this.agent.statsServer(s.nodeId, id).catch(() => null);
    }
    return {
      serverId: s.id,
      state: s.state,
      memoryMb: s.memoryMb,
      cpuLimit: s.cpuLimit,
      diskMb: s.diskMb,
      live,
      latest,
    };
  }

  async metrics(id: string, userId: string, isAdmin: boolean, role: string, limit = 60, minutes?: number) {
    await this.get(id, userId, isAdmin, role);
    const range = minutes && minutes > 0 ? Math.min(minutes, 1440) : 0;
    const rows = await prisma.serverMetric.findMany({
      where: { serverId: id, ...(range ? { recordedAt: { gte: new Date(Date.now() - range * 60000) } } : {}) },
      orderBy: { recordedAt: 'desc' },
      take: Math.min(limit, 1000),
    });
    return rows.reverse().map((r) => ({ ...r, networkRx: Number(r.networkRx), networkTx: Number(r.networkTx) }));
  }

  async allocations(id: string, userId?: string, isAdmin?: boolean, role = 'customer') {
    await this.get(id, userId, isAdmin, role);
    return prisma.allocation.findMany({ where: { serverId: id }, orderBy: [{ primary: 'desc' }, { port: 'asc' }] });
  }

  async getSettings(id: string, userId: string, isAdmin: boolean, role: string) {
    const s = await this.get(id, userId, isAdmin, role);
    const settings: any = s.settings ?? {};
    return {
      serverId: s.id,
      name: s.name,
      software: s.software,
      version: s.version,
      javaVersion: s.javaVersion,
      memoryMb: s.memoryMb,
      cpuLimit: s.cpuLimit,
      diskMb: s.diskMb,
      startupCmd: s.startupCmd,
      properties: { ...DEFAULT_PROPERTIES, ...(settings.properties ?? {}) },
      restartRequired: false,
    };
  }

  async updateSettings(id: string, data: any, userId: string, isAdmin: boolean, role: string) {
    const s = await this.canDo(id, userId, role, 'settings');
    const current: any = s.settings ?? {};
    const incomingProps = { ...(data.properties ?? {}) };
    const props = { ...DEFAULT_PROPERTIES, ...(current.properties ?? {}), ...incomingProps };
    const nextSettings: any = { ...current, properties: props };
    if (data.joinAddress !== undefined) nextSettings.joinAddress = String(data.joinAddress).trim().toLowerCase().slice(0, 200);
    if (data.description !== undefined) nextSettings.description = String(data.description).slice(0, 300);
    if (data.javaFlags !== undefined) nextSettings.javaFlags = String(data.javaFlags).slice(0, 200);
    if (data.autoRestart !== undefined) nextSettings.autoRestart = Boolean(data.autoRestart);
    if (data.coverUrl !== undefined) {
      const rawCover = data.coverUrl === null ? '' : String(data.coverUrl).trim();
      if (!rawCover) {
        delete nextSettings.coverUrl;
      } else {
        const isDataImage = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i.test(rawCover);
        const isHttpsImage = /^https:\/\/[^\s]+$/i.test(rawCover);
        if (!isDataImage && !isHttpsImage) throw new BadRequestException('Logo must be a PNG, JPG or WebP image.');
        if (rawCover.length > 1_600_000) throw new BadRequestException('Logo image is too large. Choose a smaller image.');
        nextSettings.coverUrl = rawCover;
      }
    }
    const update: any = { settings: nextSettings };
    if (data.name !== undefined) {
      const name = String(data.name).trim();
      if (name.length < 2 || name.length > 48) throw new BadRequestException('Server name must be 2-48 characters');
      update.name = name;
    }
    if (data.startupCmd !== undefined) update.startupCmd = String(data.startupCmd).slice(0, 500);
    if (data.software !== undefined) update.software = String(data.software).toLowerCase();
    if (data.version !== undefined) update.version = String(data.version).trim();
    if (data.iconUrl !== undefined) update.iconUrl = data.iconUrl ? String(data.iconUrl).trim() : null;
    // Resource limits, ownership and node moves are administrative operations.
    if (isAdmin) {
      if (data.memoryMb !== undefined) update.memoryMb = Math.max(128, Math.floor(Number(data.memoryMb)));
      if (data.cpuLimit !== undefined) update.cpuLimit = Math.max(0.1, Number(data.cpuLimit));
      if (data.diskMb !== undefined) update.diskMb = Math.max(128, Math.floor(Number(data.diskMb)));
      if (data.ownerId !== undefined && data.ownerId) update.ownerId = String(data.ownerId);
      if (data.nodeId !== undefined && data.nodeId && data.nodeId !== s.nodeId) {
        const node = await prisma.node.findUnique({ where: { id: data.nodeId } });
        if (!node) throw new BadRequestException('Destination node not found');
        if (node.maintenance) throw new BadRequestException('Destination node is in maintenance');
        update.nodeId = node.id;
      }
    }
    const saved = await prisma.server.update({ where: { id }, data: update });
    // Best effort: write server.properties so changes apply on next server restart.
    if (s.containerId && Object.keys(incomingProps).length) {
      await this.ensureServerProperties(saved, props).catch(() => {});
    }
    return saved;
  }

  private propFileKey(key: string): string | null {
    const map: Record<string, string> = {
      motd: 'motd', maxPlayers: 'max-players', difficulty: 'difficulty', gamemode: 'gamemode',
      viewDistance: 'view-distance', onlineMode: 'online-mode', pvp: 'pvp', hardcore: 'hardcore',
      syncChunkWrites: 'sync-chunk-writes',
      whitelist: 'white-list', simulationDistance: 'simulation-distance', levelName: 'level-name',
      levelSeed: 'level-seed', allowNether: 'allow-nether', spawnProtection: 'spawn-protection',
    };
    return map[key] ?? null;
  }

  private propsHash(props: Record<string, any>) {
    return crypto.createHash('sha256').update(JSON.stringify(props)).digest('hex');
  }

  // Skip the file read/write round trip when the stored properties already
  // match the file, so start/restart does not wait on extra agent calls.
  private async ensureServerProperties(s: any, props: Record<string, any>) {
    const hash = this.propsHash(props);
    const settings: any = s.settings ?? {};
    if (s.containerId && settings.propsHash === hash) return;
    await this.writeServerProperties(s, props);
    await prisma.server.update({
      where: { id: s.id },
      data: { settings: { ...settings, propsHash: hash } },
    }).catch(() => {});
  }

  private async writeServerProperties(s: any, props: Record<string, any>) {
    let existing = '';
    try {
      const res: any = await this.agent.fileRead(s.nodeId, s.id, '/server.properties');
      existing = String(res?.content ?? '');
    } catch {}
    const lines = existing ? existing.split(/\r?\n/) : ['#Minecraft server properties'];
    const seen = new Set<string>();
    const updated = lines.map((line) => {
      const idx = line.indexOf('=');
      if (idx <= 0 || line.trim().startsWith('#')) return line;
      const k = line.slice(0, idx).trim();
      const propKey = Object.keys(props).find((pk) => this.propFileKey(pk) === k);
      if (!propKey) return line;
      seen.add(k);
      return `${k}=${String(props[propKey])}`;
    });
    for (const [pk, value] of Object.entries(props)) {
      const k = this.propFileKey(pk);
      if (!k || seen.has(k)) continue;
      updated.push(`${k}=${String(value)}`);
    }
    await this.agent.fileWrite(s.nodeId, s.id, '/server.properties', updated.join('\n') + '\n');
  }

  async logs(id: string, userId: string, isAdmin: boolean, role: string, tail = 300) {
    const s = await this.canDo(id, userId, role, 'console');
    if (!s.containerId) return { logs: '', state: s.state };
    try {
      const logs = await this.agent.logsServer(s.nodeId, id, Math.min(Math.max(tail, 20), 1000));
      return { logs: logs ?? '', state: s.state };
    } catch (e: any) {
      throw new BadRequestException(`Could not read console logs: ${e?.message ?? e}`);
    }
  }

  async uploadIcon(id: string, buffer: Buffer, userId: string, isAdmin: boolean, role: string) {
    const s = await this.get(id, userId, isAdmin, role);
    if (!buffer || buffer.length < 24) throw new BadRequestException('Icon file is empty');
    if (buffer.length > 256 * 1024) throw new BadRequestException('Icon must be 256 KB or smaller');
    const sig = buffer.subarray(0, 8).toString('hex');
    if (sig !== '89504e470d0a1a0a') throw new BadRequestException('Icon must be a PNG image');
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    if (width !== 64 || height !== 64) throw new BadRequestException(`Server icon must be 64x64 pixels (got ${width}x${height})`);
    if (s.containerId) {
      await this.agent.fileWrite(s.nodeId, id, '/server-icon.png', '', buffer.toString('base64'));
    }
    const dataUrl = `data:image/png;base64,${buffer.toString('base64')}`;
    const updated = await prisma.server.update({ where: { id }, data: { iconUrl: dataUrl } });
    return { ok: true, iconUrl: updated.iconUrl, restartRequired: true };
  }

  async removeIcon(id: string, userId: string, isAdmin: boolean, role: string) {
    const s = await this.get(id, userId, isAdmin, role);
    if (s.containerId) {
      await this.agent.fileDelete(s.nodeId, id, '/server-icon.png').catch(() => {});
    }
    await prisma.server.update({ where: { id }, data: { iconUrl: null } });
    return { ok: true };
  }

  private async createSafetyBackup(server: any, label: string, tracker: OpTracker) {
    if (!server.containerId) {
      await tracker.log('No container exists yet; skipping safety backup.', 18, 'backup');
      return null;
    }
    try {
      const name = `${label}-${new Date().toISOString().replace(/[:.]/g, '-')}`.slice(0, 70);
      await tracker.log(`Creating safety backup ${name}…`, 18, 'backup');
      const b: any = await this.agent.backupCreate(server.nodeId, server.id, name);
      const rec = await prisma.backup.create({
        data: {
          serverId: server.id, name, size: BigInt(Math.max(0, Math.round(Number(b?.size ?? 0)))), storage: 'local',
          location: b?.location ?? '', checksum: b?.checksum ?? null, status: 'completed', completedAt: new Date(),
        },
      });
      await tracker.log(`Backup completed (${rec.name}).`, 25, 'backup');
      return rec;
    } catch (e: any) {
      throw new Error(`Safety backup failed; no changes were made: ${e?.message ?? e}`);
    }
  }

  private async createOperation(serverId: string, type: string, initialMessage: string): Promise<OpTracker> {
    const logs: OpLog[] = [{ at: new Date().toISOString(), level: 'info', message: initialMessage }];
    const op = await prisma.serverOperation.create({
      data: { serverId, type, status: 'running', step: 'starting', progress: 5, logs: logs as any },
    });
    return {
      id: op.id,
      log: async (message, progress = 20, step = 'working', level = 'info') => {
        logs.push({ at: new Date().toISOString(), level, message });
        const safeLogs = logs.slice(-200);
        await prisma.serverOperation.update({
          where: { id: op.id },
          data: { step, progress: Math.max(0, Math.min(99, progress)), logs: safeLogs as any },
        }).catch(() => {});
      },
    };
  }

  private async finishOperation(id: string, status: 'succeeded' | 'failed', result?: any, error?: string, logs?: OpLog[]) {
    await prisma.serverOperation.update({
      where: { id },
      data: {
        status,
        progress: status === 'succeeded' ? 100 : undefined,
        step: status === 'succeeded' ? 'finished' : 'failed',
        result: result ?? undefined,
        error: error ? String(error).slice(0, 4000) : null,
        completedAt: new Date(),
        ...(logs ? { logs: logs.slice(-200) as any } : {}),
      },
    }).catch(() => {});
  }

  async listOperations(id: string, userId: string, isAdmin: boolean, role: string) {
    await this.get(id, userId, isAdmin, role);
    return prisma.serverOperation.findMany({ where: { serverId: id }, orderBy: { startedAt: 'desc' }, take: 25 });
  }

  async getOperation(id: string, opId: string, userId: string, isAdmin: boolean, role: string) {
    await this.get(id, userId, isAdmin, role);
    const op = await prisma.serverOperation.findFirst({ where: { id: opId, serverId: id } });
    if (!op) throw new NotFoundException('Operation not found');
    return op;
  }

  private async operationLogs(id: string): Promise<OpLog[]> {
    const op = await prisma.serverOperation.findUnique({ where: { id } });
    return Array.isArray(op?.logs) ? (op!.logs as unknown as OpLog[]) : [];
  }

  async softwareInfo(id: string, userId: string, isAdmin: boolean, role: string) {
    const s = await this.get(id, userId, isAdmin, role);
    const settings: any = s.settings ?? {};
    const [plugins, mods] = await Promise.all([
      prisma.installedPlugin.findMany({ where: { serverId: id }, select: { name: true } }),
      prisma.installedMod.findMany({ where: { serverId: id }, select: { name: true } }),
    ]);
    return {
      current: { software: s.software, version: s.version, javaVersion: s.javaVersion, build: settings.build ?? null },
      software: this.minecraft.software(),
      javaRuntimes: this.minecraft.javaRuntimes(s.software, s.version),
      installed: { plugins: plugins.map((p) => p.name), mods: mods.map((m) => m.name) },
      levelName: String((settings.properties ?? {}).levelName ?? 'world'),
    };
  }

  async previewSoftwareChange(id: string, dto: { software?: string; version?: string; javaVersion?: string; build?: string }, userId: string, isAdmin: boolean, role: string) {
    const s = await this.get(id, userId, isAdmin, role);
    const targetSoftware = String(dto.software ?? s.software).toLowerCase();
    const targetVersion = String(dto.version ?? s.version).trim();
    return this.buildSoftwarePreview(s, targetSoftware, targetVersion, dto.javaVersion, dto.build);
  }

  private async buildSoftwarePreview(s: any, targetSoftware: string, targetVersion: string, requestedJava?: string, requestedBuild?: string) {
    if (!ALLOWED_SOFTWARE.includes(targetSoftware)) throw new BadRequestException(`Unsupported server software: ${targetSoftware}`);
    if (!/^[0-9][A-Za-z0-9._+-]{0,30}$/.test(targetVersion)) throw new BadRequestException('Enter a valid Minecraft version, for example 1.21.1.');
    const [plugins, mods] = await Promise.all([
      prisma.installedPlugin.findMany({ where: { serverId: s.id }, select: { name: true } }),
      prisma.installedMod.findMany({ where: { serverId: s.id }, select: { name: true } }),
    ]);
    const warnings: string[] = [];
    const currentVersion = String(s.version ?? '');
    const currentSoftware = String(s.software ?? '').toLowerCase();
    const downgrade = compareVersions(targetVersion, currentVersion) < 0;
    if (downgrade) warnings.push(`Minecraft ${targetVersion} is older than the installed ${currentVersion}. World data may not load and can be damaged. A backup is recommended.`);
    if (currentSoftware !== targetSoftware) warnings.push(`Software changes from ${currentSoftware} to ${targetSoftware}. Server binaries are replaced.`);
    const fromFamily = softwareFamily(currentSoftware);
    const toFamily = softwareFamily(targetSoftware);
    if (fromFamily !== toFamily) {
      if (plugins.length && toFamily !== 'plugin') warnings.push(`This server has ${plugins.length} installed plugin(s). ${targetSoftware} does not load Bukkit/Paper plugins; they stay in the files but will be ignored until you return to a plugin platform.`);
      if (mods.length && toFamily !== 'mod') warnings.push(`This server has ${mods.length} installed mod(s). ${targetSoftware} does not load mods; they stay in the files but will be ignored until you return to a mod platform.`);
    }
    const runtimes = this.minecraft.javaRuntimes(targetSoftware, targetVersion);
    const requiredJava = runtimes[0]?.requiredJava ?? this.minecraft.requiredJava(targetSoftware, targetVersion);
    const compatible = runtimes.filter((r) => r.compatible);
    const requested = requestedJava ?? String(s.javaVersion ?? '');
    const requestedRuntime = runtimes.find((r) => r.id === requested);
    if (!requestedRuntime || !requestedRuntime.compatible) {
      warnings.push(`Java ${requested} is not compatible with ${targetSoftware} ${targetVersion}. Java ${requiredJava} or newer is required.`);
    }
    const pluginFamily = ['paper', 'purpur', 'spigot'].includes(targetSoftware);
    if (pluginFamily && plugins.length) warnings.push('Check that every installed plugin supports this software and Minecraft version before you start the server.');
    if ((toFamily === 'mod') && mods.length) warnings.push('Check that every installed mod supports this software and Minecraft version before you start the server. A mod loader mismatch can crash the server.');
    const destructive = downgrade || (fromFamily !== toFamily && (plugins.length > 0 || mods.length > 0) || (currentSoftware !== targetSoftware && (plugins.length > 0 || mods.length > 0)));
    return {
      from: { software: currentSoftware, version: currentVersion, javaVersion: s.javaVersion, build: (s.settings as any)?.build ?? null },
      to: {
        software: targetSoftware, version: targetVersion,
        javaVersion: requestedRuntime?.compatible ? requested : (compatible[0]?.id ?? null),
        build: requestedBuild ?? null,
      },
      downgrade,
      softwareChanged: currentSoftware !== targetSoftware,
      requiredJava,
      compatibleJava: compatible.map((r) => r.id),
      javaCompatible: Boolean(requestedRuntime?.compatible),
      image: compatible.length ? `itzg/minecraft-server:java${requestedRuntime?.compatible ? requested : compatible[0].id}` : null,
      warnings,
      requiresConfirmation: destructive,
      installed: { plugins: plugins.length, mods: mods.length },
      preserves: ['World files', 'Server configuration', 'Plugins and mods', 'Backups'],
      replaces: ['Server software binaries and libraries'],
    };
  }

  async changeSoftware(id: string, dto: { software?: string; version?: string; javaVersion?: string; build?: string; confirm?: boolean; backup?: boolean }, userId: string, isAdmin: boolean, role: string) {
    const s = await this.canDo(id, userId, role, 'settings');
    const targetSoftware = String(dto.software ?? s.software).toLowerCase();
    const targetVersion = String(dto.version ?? s.version).trim();
    if (!ALLOWED_SOFTWARE.includes(targetSoftware)) throw new BadRequestException(`Unsupported server software: ${targetSoftware}`);
    if (!targetVersion || targetVersion.length > 40) throw new BadRequestException('A Minecraft version is required.');
    const versions = await this.minecraft.versions(targetSoftware);
    if (!versions.includes(targetVersion)) {
      throw new BadRequestException(`${targetVersion} is not a supported ${targetSoftware} release. Choose a version from the supported releases list.`);
    }
    const preview = await this.buildSoftwarePreview(s, targetSoftware, targetVersion, dto.javaVersion, dto.build);
    if (preview.requiresConfirmation && !dto.confirm) {
      throw new BadRequestException(`Confirmation is required before changing this server: ${preview.warnings.join(' ')}`);
    }
    const targetJava = preview.javaCompatible ? String(dto.javaVersion ?? s.javaVersion) : preview.compatibleJava[0];
    if (!targetJava) throw new BadRequestException('No compatible Java runtime is available for the selected version.');
    const previous = { software: s.software, version: s.version, javaVersion: s.javaVersion, state: s.state, containerId: s.containerId, settings: s.settings as any };
    const tracker = await this.createOperation(id, 'software', `Changing software to ${targetSoftware} ${targetVersion} (Java ${targetJava}).`);
    const nextSettings = { ...(previous.settings ?? {}), ...(dto.build ? { build: String(dto.build).trim().slice(0, 80) } : { build: undefined }) };
    // Run the real node work in the background; the owner follows progress by operation id.
    void (async () => {
      try {
        if (dto.backup) await this.createSafetyBackup(s, 'pre-software-change', tracker);
        await prisma.server.update({ where: { id }, data: { software: targetSoftware, version: targetVersion, javaVersion: targetJava, settings: nextSettings as any, state: 'installing', lastStateChange: new Date() } });
        if (s.containerId) {
          await tracker.log('Stopping the old server container…', 30, 'stop');
          await this.agent.stopServer(s.nodeId, id).catch((e: any) => tracker.log(`Stop warning: ${e?.message ?? e}`, 32, 'stop', 'warn'));
        }
        await tracker.log('Removing old server software files (world, config and plugins/mods are kept)…', 40, 'clean');
        await this.agent.volumeClean(s.nodeId, id, { paths: SOFTWARE_CLEAN_PATHS, globs: SOFTWARE_CLEAN_GLOBS }).catch((e: any) => {
          if (s.containerId) throw e;
          tracker.log(`Volume clean warning: ${e?.message ?? e}`, 42, 'clean', 'warn');
        });
        if (s.containerId) {
          await tracker.log('Removing the old container (the persistent volume stays)…', 50, 'remove');
          await this.agent.removeServer(s.nodeId, id).catch((e: any) => tracker.log(`Container remove warning: ${e?.message ?? e}`, 52, 'remove', 'warn'));
        }
        const image = this.minecraft.imageForJava(targetJava);
        await tracker.log(`Pulling container image ${image}…`, 65, 'pull-image');
        await this.agent.pullImage(s.nodeId, image);
        await tracker.log('Image ready. Creating the new server container…', 80, 'create');
        const updated = await prisma.server.findUnique({ where: { id } });
        const payload = await this.fullContainerPayload(updated);
        const res: any = await this.agent.createContainer(s.nodeId, payload);
        if (!res?.containerId) throw new Error('Node did not return a container id');
        await prisma.server.update({ where: { id }, data: { containerId: res.containerId, state: 'offline', lastStateChange: new Date() } });
        await tracker.log(`Installed ${targetSoftware} ${targetVersion} on ${image}. Start the server to finish installation and load the new version.`, 99, 'finished');
        const logs = await this.operationLogs(tracker.id);
        await this.finishOperation(tracker.id, 'succeeded', { software: targetSoftware, version: targetVersion, javaVersion: targetJava, build: nextSettings.build ?? null, image, containerId: res.containerId }, undefined, logs);
      } catch (e: any) {
        await prisma.server.update({ where: { id }, data: { software: previous.software, version: previous.version, javaVersion: previous.javaVersion, settings: previous.settings as any, containerId: null, state: 'error', lastStateChange: new Date() } }).catch(() => {});
        await tracker.log(`Software change failed: ${e?.message ?? e}`, 99, 'failed', 'error');
        const logs = await this.operationLogs(tracker.id);
        await this.finishOperation(tracker.id, 'failed', undefined, e?.message ?? String(e), logs);
      }
    })();
    const operation = await prisma.serverOperation.findUnique({ where: { id: tracker.id } });
    return { operationId: tracker.id, operation };
  }

  async javaInfo(id: string, userId: string, isAdmin: boolean, role: string) {
    const s = await this.get(id, userId, isAdmin, role);
    const runtimes = this.minecraft.javaRuntimes(s.software, s.version);
    const current = runtimes.find((r) => r.id === s.javaVersion) ?? null;
    return {
      current: { javaVersion: s.javaVersion, image: `itzg/minecraft-server:java${s.javaVersion}`, compatible: Boolean(current?.compatible), requiredJava: runtimes[0]?.requiredJava ?? null },
      software: { name: s.software, version: s.version },
      runtimes,
    };
  }

  async changeJava(id: string, dto: { javaVersion?: string; confirm?: boolean }, userId: string, isAdmin: boolean, role: string) {
    const s = await this.canDo(id, userId, role, 'settings');
    const targetJava = String(dto.javaVersion ?? '').trim();
    const runtimes = this.minecraft.javaRuntimes(s.software, s.version);
    const runtime = runtimes.find((r) => r.id === targetJava);
    if (!runtime) throw new BadRequestException(`Unsupported Java runtime: ${targetJava || '(empty)'}. Supported runtimes: ${runtimes.map((r) => `Java ${r.id}`).join(', ')}.`);
    if (!runtime.compatible) {
      const compatible = runtimes.filter((r) => r.compatible).map((r) => r.id);
      throw new BadRequestException(`Java ${targetJava} is not compatible with ${s.software} ${s.version}. Java ${runtime.requiredJava} or newer is required (compatible: ${compatible.map((v) => `Java ${v}`).join(', ')}).`);
    }
    if (targetJava === s.javaVersion && s.containerId) {
      // Still allow an explicit runtime re-create to pull a missing image or refresh the container.
    }
    const image = this.minecraft.imageForJava(targetJava);
    const previous = { javaVersion: s.javaVersion, state: s.state, containerId: s.containerId };
    const tracker = await this.createOperation(id, 'java', `Switching Java runtime to Java ${targetJava} (${image}).`);
    void (async () => {
      try {
        await prisma.server.update({ where: { id }, data: { javaVersion: targetJava, state: 'installing', lastStateChange: new Date() } });
        if (s.containerId) {
          await tracker.log('Stopping the current server container…', 25, 'stop');
          await this.agent.stopServer(s.nodeId, id).catch((e: any) => tracker.log(`Stop warning: ${e?.message ?? e}`, 27, 'stop', 'warn'));
          await tracker.log('Removing the old container. The persistent server volume is preserved…', 40, 'remove');
          await this.agent.removeServer(s.nodeId, id).catch((e: any) => tracker.log(`Container remove warning: ${e?.message ?? e}`, 42, 'remove', 'warn'));
        }
        await tracker.log(`Pulling runtime image ${image} (skipped when already cached on the node)…`, 60, 'pull-image');
        await this.agent.pullImage(s.nodeId, image);
        await tracker.log('Image ready. Creating the container with Java ' + targetJava + '…', 80, 'create');
        const updated = await prisma.server.findUnique({ where: { id } });
        const payload = await this.fullContainerPayload(updated);
        const res: any = await this.agent.createContainer(s.nodeId, payload);
        if (!res?.containerId) throw new Error('Node did not return a container id');
        await prisma.server.update({ where: { id }, data: { containerId: res.containerId, state: 'offline', lastStateChange: new Date() } });
        await tracker.log(`Java ${targetJava} runtime updated. Server files were preserved. Start the server to use the new runtime.`, 99, 'finished');
        const logs = await this.operationLogs(tracker.id);
        await this.finishOperation(tracker.id, 'succeeded', { javaVersion: targetJava, image, containerId: res.containerId, preserved: ['World files', 'Configuration', 'Plugins and mods', 'Backups'] }, undefined, logs);
      } catch (e: any) {
        await prisma.server.update({ where: { id }, data: { javaVersion: previous.javaVersion, state: 'error', containerId: null, lastStateChange: new Date() } }).catch(() => {});
        await tracker.log(`Java runtime update failed: ${e?.message ?? e}`, 99, 'failed', 'error');
        const logs = await this.operationLogs(tracker.id);
        await this.finishOperation(tracker.id, 'failed', undefined, e?.message ?? String(e), logs);
      }
    })();
    const operation = await prisma.serverOperation.findUnique({ where: { id: tracker.id } });
    return { operationId: tracker.id, operation };
  }

  async reinstall(id: string, userId: string, isAdmin: boolean, role: string, data?: { mode?: string; software?: string; version?: string; javaVersion?: string; build?: string; confirm?: boolean; backup?: boolean }) {
    if (!data?.confirm) throw new BadRequestException('Explicit confirmation is required before reinstalling or resetting server files.');
    const mode = String(data?.mode ?? 'software').toLowerCase();
    if (!['software', 'config', 'world', 'full'].includes(mode)) throw new BadRequestException('Unsupported reinstall mode. Use software, config, world or full.');
    const s = await this.canDo(id, userId, role, 'settings');
    const targetSoftware = String(data?.software ?? s.software).toLowerCase();
    const targetVersion = String(data?.version ?? s.version).trim();
    if (!ALLOWED_SOFTWARE.includes(targetSoftware)) throw new BadRequestException(`Unsupported server software: ${targetSoftware}`);
    if (!/^[0-9][A-Za-z0-9._+-]{0,30}$/.test(targetVersion)) throw new BadRequestException('A valid Minecraft version is required.');
    if (mode === 'software' || targetSoftware !== s.software || targetVersion !== s.version) {
      const versions = await this.minecraft.versions(targetSoftware);
      if (!versions.includes(targetVersion)) throw new BadRequestException(`${targetVersion} is not a supported ${targetSoftware} release.`);
    }
    const preview = await this.buildSoftwarePreview(s, targetSoftware, targetVersion, data?.javaVersion, data?.build);
    const targetJava = preview.javaCompatible ? String(data?.javaVersion ?? s.javaVersion) : preview.compatibleJava[0];
    if (!targetJava) throw new BadRequestException('No compatible Java runtime is available for this server.');
    const previous = { software: s.software, version: s.version, javaVersion: s.javaVersion, state: s.state, settings: s.settings as any };
    const currentSettings: any = (s.settings as any) ?? {};
    const nextSettings: any = { ...currentSettings };
    let cleanPaths: string[] = [];
    let cleanGlobs: string[] = [];
    let allExceptBackups = false;
    const levelName = String((currentSettings.properties ?? {}).levelName ?? 'world').replace(/[^A-Za-z0-9._-]/g, '');
    if (mode === 'software') {
      cleanPaths = [...SOFTWARE_CLEAN_PATHS];
      cleanGlobs = [...SOFTWARE_CLEAN_GLOBS];
      if (data?.build !== undefined) nextSettings.build = data.build ? String(data.build).trim().slice(0, 80) : undefined;
    } else if (mode === 'config') {
      cleanPaths = [...CONFIG_CLEAN_PATHS];
      nextSettings.properties = { ...DEFAULT_PROPERTIES };
    } else if (mode === 'world') {
      cleanPaths = Array.from(new Set([levelName || 'world', `${levelName || 'world'}_nether`, `${levelName || 'world'}_the_end`, 'world', 'world_nether', 'world_the_end']));
    } else if (mode === 'full') {
      allExceptBackups = true;
      nextSettings.properties = { ...DEFAULT_PROPERTIES };
      nextSettings.build = undefined;
      delete nextSettings.javaFlags;
    }
    const tracker = await this.createOperation(id, `reinstall:${mode}`, `Reinstall started (${mode}). ` + (mode === 'full' ? 'Backups and server identity are kept; world, config, software, plugins and mods are deleted.' : mode === 'world' ? 'World folders are deleted; config, plugins, mods and backups are kept.' : mode === 'config' ? 'Server configuration is reset; world, plugin/mods files and backups are kept.' : 'Server software files are reinstalled; world, config, plugins/mods and backups are kept.'));
    void (async () => {
      try {
        if (data?.backup !== false) {
          await this.createSafetyBackup(s, `pre-reinstall-${mode}`, tracker);
        } else {
          await tracker.log('No backup requested.', 18, 'backup');
        }
        await tracker.log('Stopping the current server container…', 30, 'stop');
        if (s.containerId) await this.agent.stopServer(s.nodeId, id).catch((e: any) => tracker.log(`Stop warning: ${e?.message ?? e}`, 32, 'stop', 'warn'));
        await prisma.server.update({
          where: { id },
          data: {
            software: targetSoftware, version: targetVersion, javaVersion: targetJava, settings: nextSettings as any,
            state: 'installing', lastStateChange: new Date(),
          },
        });
        if (mode === 'full') {
          await prisma.installedPlugin.deleteMany({ where: { serverId: id } }).catch(() => {});
          await prisma.installedMod.deleteMany({ where: { serverId: id } }).catch(() => {});
          await prisma.installedModpack.deleteMany({ where: { serverId: id } }).catch(() => {});
        }
        await tracker.log(mode === 'full' ? 'Cleaning the server volume (backups are protected)…' : 'Deleting selected server files…', 42, 'clean');
        await this.agent.volumeClean(s.nodeId, id, { paths: cleanPaths, globs: cleanGlobs, allExceptBackups });
        if (s.containerId) {
          await tracker.log('Removing the old container. The persistent volume stays…', 55, 'remove');
          await this.agent.removeServer(s.nodeId, id).catch((e: any) => tracker.log(`Container remove warning: ${e?.message ?? e}`, 57, 'remove', 'warn'));
        }
        const image = this.minecraft.imageForJava(targetJava);
        await tracker.log(`Pulling container image ${image}…`, 68, 'pull-image');
        await this.agent.pullImage(s.nodeId, image);
        await tracker.log('Image ready. Creating a fresh server container…', 82, 'create');
        const updated = await prisma.server.findUnique({ where: { id } });
        const payload = await this.fullContainerPayload(updated);
        const res: any = await this.agent.createContainer(s.nodeId, payload);
        if (!res?.containerId) throw new Error('Node did not return a container id');
        await prisma.server.update({ where: { id }, data: { containerId: res.containerId, state: 'offline', lastStateChange: new Date() } });
        await tracker.log(`Reinstall (${mode}) complete. Start the server to finish installation.`, 99, 'finished');
        const logs = await this.operationLogs(tracker.id);
        await this.finishOperation(tracker.id, 'succeeded', {
          mode, software: targetSoftware, version: targetVersion, javaVersion: targetJava, image, containerId: res.containerId,
          kept: mode === 'full' ? ['Backups', 'Server identity, resources and network settings'] : mode === 'world' ? ['Configuration', 'Plugins and mods', 'Backups'] : mode === 'config' ? ['World files', 'Plugins and mods files', 'Backups'] : ['World files', 'Configuration', 'Plugins and mods', 'Backups'],
        }, undefined, logs);
      } catch (e: any) {
        await prisma.server.update({ where: { id }, data: { software: previous.software, version: previous.version, javaVersion: previous.javaVersion, settings: previous.settings as any, containerId: null, state: 'error', lastStateChange: new Date() } }).catch(() => {});
        await tracker.log(`Reinstall failed: ${e?.message ?? e}`, 99, 'failed', 'error');
        const logs = await this.operationLogs(tracker.id);
        await this.finishOperation(tracker.id, 'failed', undefined, e?.message ?? String(e), logs);
      }
    })();
    const operation = await prisma.serverOperation.findUnique({ where: { id: tracker.id } });
    return { operationId: tracker.id, operation };
  }

  async sendCommand(id: string, command: string, userId: string, isAdmin: boolean, role: string) {
    const s = await this.canDo(id, userId, role, 'console');
    const clean = (command ?? '').trim();
    if (!clean) throw new BadRequestException('Command is empty');
    if (clean.length > 1000) throw new BadRequestException('Command is too long');
    if (!s.containerId || !s.nodeId) throw new BadRequestException('Server container is not created yet');
    const out = await this.agent.commandServer(s.nodeId, id, clean);
    return { ok: true, output: out?.output ?? '' };
  }

  async players(id: string, userId: string, isAdmin: boolean, role: string) {
    const s = await this.get(id, userId, isAdmin, role);
    if (!s.containerId || s.state !== 'running') {
      return { online: 0, max: 0, players: [], state: s.state };
    }
    let output = '';
    try {
      const res = await this.agent.commandServer(s.nodeId, id, 'list');
      output = res?.output ?? '';
    } catch (e: any) {
      throw new BadRequestException(`Could not read player list: ${e?.message ?? e}`);
    }
    const m = output.match(/There are (\d+) of a max of (\d+) players online:?\s*(.*)/i);
    const players = m && m[3] ? m[3].split(',').map((p) => p.trim()).filter(Boolean) : [];
    return { online: m ? Number(m[1]) : players.length, max: m ? Number(m[2]) : 0, players, raw: output };
  }

  async playersOverview(id: string, userId: string, isAdmin: boolean, role: string) {
    const s = await this.canDo(id, userId, role, 'console');
    if (!s.containerId || s.state !== 'running') {
      return { state: s.state, online: 0, max: this.propertyInt(s, 'maxPlayers'), players: [], whitelist: [], bans: [], ops: [] };
    }
    const run = async (cmd: string) => {
      try { return String((await this.agent.commandServer(s.nodeId, id, cmd))?.output ?? ''); } catch { return ''; }
    };
    const readJson = async (path: string) => {
      try {
        const res: any = await this.agent.fileRead(s.nodeId, id, path);
        const parsed = JSON.parse(String(res?.content ?? '[]'));
        return Array.isArray(parsed) ? parsed : [];
      } catch { return []; }
    };
    const [listOut, whiteOut, banOut, whitelistJson, bansJson, opsJson] = await Promise.all([
      run('list'),
      run('whitelist list'),
      run('banlist'),
      readJson('/whitelist.json'),
      readJson('/banned-players.json'),
      readJson('/ops.json'),
    ]);
    const m = listOut.match(/There are (\d+) of a max of (\d+) players online:?\s*(.*)/i);
    const players = m && m[3] ? m[3].split(',').map((p) => p.trim()).filter(Boolean) : (m ? [] : []);
    const parseNames = (out: string) => out
      .replace(/^.*?(players|banned players):/i, '')
      .split(/,\s*/)
      .map((p) => p.trim())
      .filter((p) => p && !/^There are/i.test(p));
    const whitelist = whitelistJson.length ? whitelistJson.map((w: any) => w.name).filter(Boolean) : parseNames(whiteOut);
    const bans = bansJson.length
      ? bansJson.map((b: any) => ({ name: b.name, reason: b.reason || '', created: b.created || '' }))
      : parseNames(banOut).map((name) => ({ name, reason: '', created: '' }));
    const ops = opsJson.map((o: any) => o.name).filter(Boolean);
    return {
      state: s.state,
      online: m ? Number(m[1]) : players.length,
      max: m ? Number(m[2]) : this.propertyInt(s, 'maxPlayers'),
      players,
      whitelist,
      bans,
      ops,
    };
  }

  private propertyInt(s: any, key: string): number {
    const props = { ...DEFAULT_PROPERTIES, ...((s.settings as any)?.properties ?? {}) };
    return Number((props as any)[key]) || 0;
  }

  async playerAction(id: string, action: string, player: string | undefined, userId: string, isAdmin: boolean, role: string) {
    const s = await this.canDo(id, userId, role, 'console');
    if (!s.containerId || s.state !== 'running') throw new BadRequestException('Server is not running');
    const allowed: Record<string, (p: string) => string> = {
      kick: (p) => `kick ${p}`,
      op: (p) => `op ${p}`,
      deop: (p) => `deop ${p}`,
      ban: (p) => `ban ${p}`,
      unban: (p) => `pardon ${p}`,
      pardon: (p) => `pardon ${p}`,
      whitelist: (p) => `whitelist add ${p}`,
      whitelist_add: (p) => `whitelist add ${p}`,
      whitelist_remove: (p) => `whitelist remove ${p}`,
      say: (p) => `say ${p}`,
    };
    if (!allowed[action]) throw new BadRequestException('Unsupported player action');
    const target = (player ?? '').trim();
    if (!/^[A-Za-z0-9_ .-]{1,64}$/.test(target)) throw new BadRequestException('Invalid player name or message');
    const res = await this.agent.commandServer(s.nodeId, id, allowed[action](target));
    return { ok: true, output: res?.output ?? '' };
  }

  async clone(id: string, newName: string, ownerId: string, isAdmin?: boolean) {
    const s = await prisma.server.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Server not found');
    if (!isAdmin && s.ownerId !== ownerId) throw new ForbiddenException('Not allowed');
    const alloc = await prisma.allocation.findFirst({ where: { nodeId: s.nodeId, assigned: false }, orderBy: { port: 'asc' } });
    if (!alloc) throw new BadRequestException('No free allocation on this node');
    const reserved = await prisma.allocation.updateMany({ where: { id: alloc.id, assigned: false }, data: { assigned: true, primary: true } });
    if (reserved.count === 0) throw new BadRequestException('No free allocation on this node');
    const created = await prisma.server.create({
      data: {
        name: newName,
        ownerId,
        nodeId: s.nodeId,
        software: s.software,
        version: s.version,
        javaVersion: s.javaVersion,
        memoryMb: s.memoryMb,
        cpuLimit: s.cpuLimit,
        diskMb: s.diskMb,
        settings: (s.settings as any) ?? {},
        state: 'offline',
        primaryAllocationId: alloc.id,
        allocations: { connect: { id: alloc.id } },
      },
    });
    await prisma.allocation.update({ where: { id: alloc.id }, data: { serverId: created.id } }).catch(() => {});
    return created;
  }

  async remove(id: string, userId?: string, isAdmin?: boolean, role = 'customer') {
    const server = await this.get(id, userId, isAdmin, role);
    try { await this.agent.removeServer(server.nodeId, id); } catch {}
    // Remove this server's tunnel associations only. The shared Playit agent
    // and tunnels of other servers on the node are not touched.
    await prisma.tunnel.deleteMany({ where: { serverId: id } }).catch(() => {});
    await prisma.allocation.updateMany({ where: { serverId: id }, data: { assigned: false, serverId: null, primary: false } });
    return prisma.server.delete({ where: { id } });
  }
}
