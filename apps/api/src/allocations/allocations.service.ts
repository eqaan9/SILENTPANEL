import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { prisma } from '../prisma';
import { normalizeHostAddress } from '../nodes/node-status';

@Injectable()
export class AllocationsService {
  list(userId?: string, isAdmin?: boolean, filters: { nodeId?: string; serverId?: string; assigned?: boolean } = {}) {
    const where: any = {
      nodeId: filters.nodeId,
      serverId: filters.serverId,
      assigned: filters.assigned,
    };
    if (!isAdmin && userId) {
      where.server = { ownerId: userId };
    }
    return prisma.allocation.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
  }

  async get(id: string, userId?: string, isAdmin?: boolean) {
    const a = await prisma.allocation.findUnique({ where: { id }, include: { server: { select: { ownerId: true, name: true } } } });
    if (!a) throw new NotFoundException('Allocation not found');
    if (!isAdmin && userId && a.server && a.server.ownerId !== userId) throw new NotFoundException('Allocation not found');
    if (!isAdmin && userId && !a.server) throw new NotFoundException('Allocation not found');
    const { server, ...rest } = a;
    return { ...rest, serverName: server?.name ?? null };
  }

  async setPrimary(id: string) {
    const alloc = await prisma.allocation.findUnique({ where: { id } });
    if (!alloc || !alloc.serverId) throw new BadRequestException('Allocation is not assigned');
    await prisma.allocation.updateMany({ where: { serverId: alloc.serverId }, data: { primary: false } });
    const updated = await prisma.allocation.update({ where: { id }, data: { primary: true } });
    await prisma.server.update({ where: { id: alloc.serverId }, data: { primaryAllocationId: id } });
    return updated;
  }

  async update(id: string, data: { alias?: string | null; primary?: boolean }) {
    const alloc = await this.get(id);
    if (data.primary) return this.setPrimary(id);
    return prisma.allocation.update({ where: { id: alloc.id }, data: { ...(data.alias !== undefined ? { alias: data.alias } : {}) } });
  }

  private normalizeAddress(ip: string): string {
    const parsed = normalizeHostAddress(ip);
    if (!parsed) throw new BadRequestException('Enter a valid address: a name, subdomain or IPv4 address.');
    return parsed.host;
  }

  async create(data: { nodeId: string; ip: string; port: number; alias?: string | null }) {
    const node = await prisma.node.findUnique({ where: { id: data.nodeId } });
    if (!node) throw new NotFoundException('Node not found');
    const ip = this.normalizeAddress(data.ip);
    const exists = await prisma.allocation.findUnique({
      where: { nodeId_ip_port: { nodeId: data.nodeId, ip, port: data.port } },
    }).catch(() => null);
    if (exists) throw new ConflictException('Allocation already exists');
    return prisma.allocation.create({ data: { nodeId: data.nodeId, ip, port: data.port, alias: data.alias ?? null } });
  }

  async createRange(data: { nodeId: string; ip: string; startPort: number; endPort: number; alias?: string | null }) {
    if (data.endPort < data.startPort) throw new BadRequestException('Invalid port range');
    if (data.endPort - data.startPort > 1000) throw new BadRequestException('Range too large');
    const node = await prisma.node.findUnique({ where: { id: data.nodeId } });
    if (!node) throw new NotFoundException('Node not found');
    const ip = this.normalizeAddress(data.ip);
    const ports: number[] = [];
    for (let p = data.startPort; p <= data.endPort; p++) ports.push(p);
    const existing = await prisma.allocation.findMany({
      where: { nodeId: data.nodeId, ip, port: { in: ports } },
      select: { port: true },
    });
    if (existing.length > 0) {
      throw new ConflictException(`Allocation already exists for port(s): ${existing.map((e) => e.port).join(', ')}`);
    }
    return prisma.$transaction(
      ports.map((port) => prisma.allocation.create({ data: { nodeId: data.nodeId, ip, port, alias: data.alias ?? null } })),
    );
  }

  async assign(id: string, serverId: string) {
    const alloc = await this.get(id);
    if (alloc.assigned && alloc.serverId && alloc.serverId !== serverId) {
      throw new ConflictException('Allocation already assigned');
    }
    const server = await prisma.server.findUnique({ where: { id: serverId } });
    if (!server) throw new NotFoundException('Server not found');
    if (server.nodeId !== alloc.nodeId) throw new BadRequestException('Allocation and server must be on the same node');
    const isFirst = (await prisma.allocation.count({ where: { serverId } })) === 0;
    const updated = await prisma.allocation.update({
      where: { id },
      data: { assigned: true, serverId, primary: isFirst },
    });
    if (isFirst) await prisma.server.update({ where: { id: serverId }, data: { primaryAllocationId: id } });
    return updated;
  }

  async unassign(id: string) {
    const alloc = await this.get(id);
    if (!alloc.serverId) return alloc;
    const others = await prisma.allocation.count({ where: { serverId: alloc.serverId, id: { not: id } } });
    if (others === 0) throw new BadRequestException('A server needs at least one allocation');
    const updated = await prisma.allocation.update({
      where: { id },
      data: { assigned: false, serverId: null, primary: false },
    });
    if (alloc.primary) {
      const next = await prisma.allocation.findFirst({ where: { serverId: alloc.serverId }, orderBy: { port: 'asc' } });
      if (next) {
        await prisma.allocation.update({ where: { id: next.id }, data: { primary: true } });
        await prisma.server.update({ where: { id: alloc.serverId }, data: { primaryAllocationId: next.id } });
      }
    }
    return updated;
  }

  async remove(id: string) {
    const alloc = await prisma.allocation.findUnique({ where: { id }, include: { server: { select: { id: true, name: true } } } });
    if (!alloc) throw new NotFoundException('Allocation not found');
    if (alloc.assigned || alloc.serverId) {
      const serverName = alloc.server?.name ?? alloc.serverId;
      throw new ConflictException(`Cannot delete an allocation assigned to server "${serverName}". Remove or move that server first.`);
    }
    return prisma.allocation.delete({ where: { id } });
  }
}
