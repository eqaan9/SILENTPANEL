import { Injectable, NotFoundException, ForbiddenException, BadRequestException, ConflictException, OnModuleDestroy, OnModuleInit, Logger } from '@nestjs/common';
import { prisma } from '../prisma';
import { AgentClientService } from '../agent/agent-client.service';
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
  whitelist: 'WHITELIST',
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
  viewDistance: 10,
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
  vanilla: 'VANILLA',
  velocity: 'VELOCITY',
  waterfall: 'WATERFALL',
};

@Injectable()
export class ServersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ServersService.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly agent: AgentClientService) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      this.syncRunning().catch(() => {});
    }, 30000);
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
    const ALLOWED_SOFTWARE = ['paper', 'spigot', 'purpur', 'fabric', 'forge', 'vanilla', 'velocity', 'waterfall'];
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
    if (node.status !== 'online' || !node.lastHeartbeat || Date.now() - node.lastHeartbeat.getTime() > 120000) {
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
    const env = [
      'EULA=TRUE',
      `TYPE=${SOFTWARE_TYPES[String(server.software).toLowerCase()] ?? String(server.software).toUpperCase()}`,
      `VERSION=${server.version}`,
      `MEMORY=${server.memoryMb}M`,
      'ENABLE_RCON=TRUE',
      `RCON_PASSWORD=${rconPassword}`,
      `RCON_PORT=25575`,
    ];
    for (const [key, envName] of Object.entries(PROPERTY_ENV)) {
      const v = (props as any)[key];
      if (v !== undefined && v !== null) env.push(`${envName}=${String(v)}`);
    }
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
      }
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
    const servers = await prisma.server.findMany({ where: { containerId: { not: null }, state: { in: ['running', 'starting', 'stopping'] } }, include: { node: true } });
    for (const s of servers) {
      if (!s.node.lastHeartbeat || Date.now() - s.node.lastHeartbeat.getTime() > 120000) continue;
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
      await this.writeServerProperties(s, props).catch(() => {});
    }
    return saved;
  }

  private propFileKey(key: string): string | null {
    const map: Record<string, string> = {
      motd: 'motd', maxPlayers: 'max-players', difficulty: 'difficulty', gamemode: 'gamemode',
      viewDistance: 'view-distance', onlineMode: 'online-mode', pvp: 'pvp', hardcore: 'hardcore',
      whitelist: 'white-list', simulationDistance: 'simulation-distance', levelName: 'level-name',
      levelSeed: 'level-seed', allowNether: 'allow-nether', spawnProtection: 'spawn-protection',
    };
    return map[key] ?? null;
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

  async reinstall(id: string, userId: string, isAdmin: boolean, role: string, data?: { software?: string; version?: string; confirm?: boolean; backup?: boolean }) {
    if (!data?.confirm) throw new BadRequestException('Confirmation is required to reinstall server software.');
    const s = await this.get(id, userId, isAdmin, role);
    const update: any = { state: 'installing', containerId: null, lastStateChange: new Date() };
    if (data?.software) update.software = String(data.software).toLowerCase();
    if (data?.version) update.version = String(data.version).trim();
    await prisma.server.update({ where: { id }, data: update });

    // Create a safety backup before touching the container (best effort).
    if (data?.backup !== false && s.containerId) {
      try {
        const name = `pre-reinstall-${new Date().toISOString().replace(/[:.]/g, '-')}`;
        const b: any = await this.agent.backupCreate(s.nodeId, id, name);
        await prisma.backup.create({
          data: { serverId: id, name, size: BigInt(b?.size ?? 0), storage: 'local', location: b?.location ?? '', checksum: b?.checksum ?? null, status: 'completed', completedAt: new Date() },
        }).catch(() => {});
      } catch {}
    }

    // Stop and remove the old container; the volume is preserved so world data survives.
    if (s.containerId) {
      try { await this.agent.stopServer(s.nodeId, id); } catch {}
      try { await this.agent.removeServer(s.nodeId, id); } catch {}
    }

    const server = await this.get(id, userId, isAdmin, role);
    try {
      const payload = await this.fullContainerPayload(server);
      const res: any = await this.agent.createContainer(server.nodeId, payload);
      if (!res?.containerId) throw new Error('Node did not return a container id');
      await prisma.server.update({ where: { id }, data: { containerId: res.containerId, state: 'offline' } });
      return this.get(id, userId, isAdmin, role);
    } catch (e: any) {
      await prisma.server.update({ where: { id }, data: { state: 'error' } }).catch(() => {});
      throw new BadRequestException(`Reinstall failed: ${e?.message ?? e}`);
    }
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
