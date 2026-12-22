import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { prisma } from '../prisma';
import { AgentClientService } from '../agent/agent-client.service';

@Injectable()
export class ServersService {
  constructor(private readonly agent: AgentClientService) {}
  list(userId?: string, isAdmin?: boolean) {
    return prisma.server.findMany({
      where: isAdmin ? undefined : (userId ? { ownerId: userId } : undefined),
      orderBy: { createdAt: 'desc' },
    });
  }

  async get(id: string, userId?: string, isAdmin?: boolean) {
    const s = await prisma.server.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Server not found');
    if (!isAdmin && userId && s.ownerId !== userId) throw new ForbiddenException('Not allowed');
    return s;
  }

  create(data: {
    name: string; ownerId: string; nodeId: string; software: string; version: string;
    javaVersion: string; memoryMb: number; cpuLimit: number; diskMb: number;
  }) {
    return prisma.server.create({ data: { ...data, state: 'offline' } });
  }

  async updateState(id: string, state: any, userId?: string, isAdmin?: boolean) {
    await this.get(id, userId, isAdmin);
    return prisma.server.update({ where: { id }, data: { state } });
  }

  async start(id: string, userId?: string, isAdmin?: boolean) {
    const server = await this.get(id, userId, isAdmin);
    if (server.suspended) throw new BadRequestException('Server is suspended');
    await prisma.server.update({ where: { id }, data: { state: 'starting' } });
    try {
      if (!server.containerId) {
        const allocs = await prisma.allocation.findMany({ where: { serverId: id } });
        const ports: Record<string, string> = {};
        for (const a of allocs) ports['25565/tcp'] = String(a.port);
        const res: any = await this.agent.createContainer(server.nodeId, {
          serverId: id,
          image: 'itzg/minecraft-server:latest',
          env: ['EULA=TRUE', `TYPE=${String(server.software).toUpperCase()}`, `VERSION=${server.version}`, `MEMORY=${server.memoryMb}M`],
          memoryMb: server.memoryMb,
          cpuLimit: server.cpuLimit,
          ports,
          binds: [],
        });
        if (res?.containerId) {
          await prisma.server.update({ where: { id }, data: { containerId: res.containerId } });
        }
      }
      await this.agent.startServer(server.nodeId, id);
      return prisma.server.update({ where: { id }, data: { state: 'running' } });
    } catch (e) {
      await prisma.server.update({ where: { id }, data: { state: 'error' } });
      throw e;
    }
  }

  async stop(id: string, userId?: string, isAdmin?: boolean) {
    const server = await this.get(id, userId, isAdmin);
    await prisma.server.update({ where: { id }, data: { state: 'stopping' } });
    try {
      await this.agent.stopServer(server.nodeId, id);
      return prisma.server.update({ where: { id }, data: { state: 'offline' } });
    } catch (e) {
      await prisma.server.update({ where: { id }, data: { state: 'error' } });
      throw e;
    }
  }

  async restart(id: string, userId?: string, isAdmin?: boolean) {
    const server = await this.get(id, userId, isAdmin);
    await prisma.server.update({ where: { id }, data: { state: 'starting' } });
    try {
      await this.agent.restartServer(server.nodeId, id);
      return prisma.server.update({ where: { id }, data: { state: 'running' } });
    } catch (e) {
      await prisma.server.update({ where: { id }, data: { state: 'error' } });
      throw e;
    }
  }

  async kill(id: string, userId?: string, isAdmin?: boolean) {
    const server = await this.get(id, userId, isAdmin);
    try { await this.agent.killServer(server.nodeId, id); } catch {}
    return prisma.server.update({ where: { id }, data: { state: 'offline' } });
  }

  async suspend(id: string, userId?: string, isAdmin?: boolean) {
    await this.get(id, userId, isAdmin);
    return prisma.server.update({ where: { id }, data: { suspended: true, state: 'offline' } });
  }
  async unsuspend(id: string, userId?: string, isAdmin?: boolean) {
    await this.get(id, userId, isAdmin);
    return prisma.server.update({ where: { id }, data: { suspended: false } });
  }

  async resources(id: string, userId?: string, isAdmin?: boolean) {
    const s = await this.get(id, userId, isAdmin);
    return { serverId: s.id, state: s.state, memoryMb: s.memoryMb, cpuLimit: s.cpuLimit, diskMb: s.diskMb };
  }

  async allocations(id: string, userId?: string, isAdmin?: boolean) {
    await this.get(id, userId, isAdmin);
    return prisma.allocation.findMany({ where: { serverId: id } });
  }

  async clone(id: string, newName: string, ownerId: string, isAdmin?: boolean) {
    const s = await this.get(id, ownerId, isAdmin);
    return prisma.server.create({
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
        state: 'offline',
      },
    });
  }

  async remove(id: string, userId?: string, isAdmin?: boolean) {
    const server = await this.get(id, userId, isAdmin);
    try { await this.agent.removeServer(server.nodeId, id); } catch {}
    await prisma.allocation.updateMany({ where: { serverId: id }, data: { assigned: false, serverId: null } });
    return prisma.server.delete({ where: { id } });
  }
}