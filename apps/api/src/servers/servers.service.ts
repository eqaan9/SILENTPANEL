import { Injectable, NotFoundException, ForbiddenException, BadRequestException, OnModuleDestroy, OnModuleInit, Logger } from '@nestjs/common';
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

  private async canAccess(serverId: string, userId: string, role: string, write = false) {
    const server = await prisma.server.findUnique({ where: { id: serverId } });
    if (!server) throw new NotFoundException('Server not found');
    if (this.isAdmin(role) || server.ownerId === userId) return server;
    const sub = await prisma.serverSubuser.findUnique({ where: { serverId_userId: { serverId, userId } } });
    if (sub && sub.permissions.length) {
      if (!write || sub.permissions.includes('control') || sub.permissions.includes('*')) return server;
    }
    throw new ForbiddenException('Not allowed');
  }

  async list(userId?: string, isAdmin?: boolean) {
    if (isAdmin) {
      return prisma.server.findMany({ orderBy: { createdAt: 'desc' }, include: { allocations: true, node: { select: { id: true, name: true } } } });
    }
    if (!userId) return [];
    const subIds = (await prisma.serverSubuser.findMany({ where: { userId }, select: { serverId: true } })).map((s) => s.serverId);
    return prisma.server.findMany({
      where: { OR: [{ ownerId: userId }, { id: { in: subIds } }] },
      orderBy: { createdAt: 'desc' },
      include: { allocations: true, node: { select: { id: true, name: true } } },
    });
  }

  async get(id: string, userId?: string, isAdmin?: boolean, role = 'customer') {
    if (isAdmin) {
      const s = await prisma.server.findUnique({ where: { id }, include: { allocations: true, node: true } });
      if (!s) throw new NotFoundException('Server not found');
      return s;
    }
    if (!userId) throw new ForbiddenException('Not allowed');
    const s = await this.canAccess(id, userId, role);
    const full = await prisma.server.findUnique({ where: { id }, include: { allocations: true, node: true } });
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
    const node = await prisma.node.findUnique({ where: { id: data.nodeId } });
    if (!node) throw new BadRequestException('Node not found');
    if (node.maintenance) throw new BadRequestException('Node is in maintenance mode');
    if (!node.agentSecret) throw new BadRequestException('Node is not enrolled');
    if (node.status !== 'online' || !node.lastHeartbeat || Date.now() - node.lastHeartbeat.getTime() > 120000) {
      throw new BadRequestException('Node is offline');
    }

    let allocation: any = null;
    if (data.allocationId) {
      allocation = await prisma.allocation.findUnique({ where: { id: data.allocationId } });
      if (!allocation || allocation.nodeId !== node.id) throw new BadRequestException('Allocation does not belong to this node');
      if (allocation.assigned) throw new BadRequestException('Allocation is already in use');
    } else {
      allocation = await prisma.allocation.findFirst({ where: { nodeId: node.id, assigned: false }, orderBy: { port: 'asc' } });
      if (!allocation) throw new BadRequestException('No free allocation on this node. Add allocations first.');
    }

    const rconPassword = crypto.randomBytes(18).toString('base64url');
    const created = await prisma.server.create({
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
        settings: { properties: { ...DEFAULT_PROPERTIES }, rconPassword },
        primaryAllocationId: allocation.id,
        allocations: { connect: { id: allocation.id } },
      },
    });
    await prisma.allocation.update({ where: { id: allocation.id }, data: { assigned: true, primary: true } });

    try {
      const res: any = await this.agent.createContainer(node.id, this.containerPayload(created, allocation));
      await prisma.server.update({ where: { id: created.id }, data: { containerId: res?.containerId ?? null, state: 'offline' } });
      return this.get(created.id, data.ownerId, true, 'owner');
    } catch (e: any) {
      // Roll back so a failed node action does not leave a broken server behind.
      await prisma.allocation.update({ where: { id: allocation.id }, data: { assigned: false, serverId: null, primary: false } }).catch(() => {});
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
    const server = await this.get(id, userId, isAdmin, role);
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
    const server = await this.get(id, userId, isAdmin, role);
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
    const server = await this.get(id, userId, isAdmin, role);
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
    const server = await this.get(id, userId, isAdmin, role);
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

  async metrics(id: string, userId: string, isAdmin: boolean, role: string, limit = 60) {
    await this.get(id, userId, isAdmin, role);
    const rows = await prisma.serverMetric.findMany({ where: { serverId: id }, orderBy: { recordedAt: 'desc' }, take: Math.min(limit, 500) });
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
    const s = await this.get(id, userId, isAdmin, role);
    const current: any = s.settings ?? {};
    const props = { ...DEFAULT_PROPERTIES, ...(current.properties ?? {}), ...(data.properties ?? {}) };
    const update: any = {
      settings: { ...current, properties: props },
    };
    if (data.name !== undefined) update.name = String(data.name).trim().slice(0, 80);
    if (data.memoryMb !== undefined) update.memoryMb = Math.max(128, Math.floor(Number(data.memoryMb)));
    if (data.cpuLimit !== undefined) update.cpuLimit = Math.max(0.1, Number(data.cpuLimit));
    if (data.diskMb !== undefined) update.diskMb = Math.max(128, Math.floor(Number(data.diskMb)));
    if (data.startupCmd !== undefined) update.startupCmd = String(data.startupCmd).slice(0, 500);
    if (data.software !== undefined) update.software = String(data.software).toLowerCase();
    if (data.version !== undefined) update.version = String(data.version).trim();
    if (data.iconUrl !== undefined) update.iconUrl = data.iconUrl ? String(data.iconUrl).trim() : null;
    return prisma.server.update({ where: { id }, data: update });
  }

  async reinstall(id: string, userId: string, isAdmin: boolean, role: string, data?: { software?: string; version?: string }) {
    const s = await this.get(id, userId, isAdmin, role);
    const update: any = { state: 'installing', containerId: null, lastStateChange: new Date() };
    if (data?.software) update.software = String(data.software).toLowerCase();
    if (data?.version) update.version = String(data.version).trim();
    await prisma.server.update({ where: { id }, data: update });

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
    const s = await this.get(id, userId, isAdmin, role);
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

  async playerAction(id: string, action: string, player: string | undefined, userId: string, isAdmin: boolean, role: string) {
    const s = await this.get(id, userId, isAdmin, role);
    if (!s.containerId || s.state !== 'running') throw new BadRequestException('Server is not running');
    const allowed: Record<string, (p: string) => string> = {
      kick: (p) => `kick ${p}`,
      op: (p) => `op ${p}`,
      deop: (p) => `deop ${p}`,
      ban: (p) => `ban ${p}`,
      pardon: (p) => `pardon ${p}`,
      whitelist: (p) => `whitelist add ${p}`,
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
    const alloc = await prisma.allocation.findFirst({ where: { nodeId: s.nodeId, assigned: false } });
    if (!alloc) throw new BadRequestException('No free allocation on this node');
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
    await prisma.allocation.update({ where: { id: alloc.id }, data: { assigned: true, primary: true } });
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
