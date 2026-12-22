import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { prisma } from '../prisma';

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

  async get(id: string) {
    const a = await prisma.allocation.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Allocation not found');
    return a;
  }

  async create(data: { nodeId: string; ip: string; port: number }) {
    const node = await prisma.node.findUnique({ where: { id: data.nodeId } });
    if (!node) throw new NotFoundException('Node not found');
    const exists = await prisma.allocation.findUnique({
      where: { nodeId_ip_port: { nodeId: data.nodeId, ip: data.ip, port: data.port } },
    }).catch(() => null);
    if (exists) throw new ConflictException('Allocation already exists');
    return prisma.allocation.create({ data: { nodeId: data.nodeId, ip: data.ip, port: data.port } });
  }

  async createRange(data: { nodeId: string; ip: string; startPort: number; endPort: number }) {
    if (data.endPort < data.startPort) throw new BadRequestException('Invalid port range');
    if (data.endPort - data.startPort > 1000) throw new BadRequestException('Range too large');
    const node = await prisma.node.findUnique({ where: { id: data.nodeId } });
    if (!node) throw new NotFoundException('Node not found');
    const rows: any[] = [];
    for (let p = data.startPort; p <= data.endPort; p++) {
      try {
        const r = await prisma.allocation.create({ data: { nodeId: data.nodeId, ip: data.ip, port: p } });
        rows.push(r);
      } catch {
        // skip duplicates
      }
    }
    return rows;
  }

  async assign(id: string, serverId: string) {
    const alloc = await this.get(id);
    if (alloc.assigned && alloc.serverId && alloc.serverId !== serverId) {
      throw new ConflictException('Allocation already assigned');
    }
    const server = await prisma.server.findUnique({ where: { id: serverId } });
    if (!server) throw new NotFoundException('Server not found');
    return prisma.allocation.update({
      where: { id },
      data: { assigned: true, serverId },
    });
  }

  async unassign(id: string) {
    await this.get(id);
    return prisma.allocation.update({
      where: { id },
      data: { assigned: false, serverId: null },
    });
  }

  async remove(id: string) {
    const alloc = await this.get(id);
    if (alloc.assigned) throw new ConflictException('Cannot delete assigned allocation');
    return prisma.allocation.delete({ where: { id } });
  }
}
