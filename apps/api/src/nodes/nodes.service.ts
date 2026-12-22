import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { prisma } from '../prisma';

@Injectable()
export class NodesService {
  list(userId?: string, isAdmin?: boolean) {
    const where = isAdmin ? undefined : { servers: { some: { ownerId: userId } } };
    return prisma.node.findMany({ where, orderBy: { createdAt: 'desc' } });
  }

  async get(id: string, userId?: string, isAdmin?: boolean) {
    const node = await prisma.node.findUnique({ where: { id }, include: { servers: { select: { ownerId: true } } } });
    if (!node) throw new NotFoundException('Node not found');
    if (!isAdmin && userId) {
      const owns = node.servers.some((s: any) => s.ownerId === userId);
      if (!owns) throw new ForbiddenException('Not allowed');
    }
    return node;
  }

  create(data: { name: string; publicAddress: string; location?: string }) {
    return prisma.node.create({ data: { ...data, status: 'offline' } });
  }

  async update(id: string, input: any) {
    await this.get(id);
    const allowed = ['name', 'location', 'maintenance', 'publicAddress', 'privateAddress', 'agentVersion'];
    const data: any = {};
    for (const k of allowed) if (input?.[k] !== undefined) data[k] = input[k];
    return prisma.node.update({ where: { id }, data });
  }

  async remove(id: string) {
    await this.get(id);
    return prisma.node.delete({ where: { id } });
  }

  async maintenance(id: string, value: boolean) {
    await this.get(id);
    return prisma.node.update({ where: { id }, data: { maintenance: value, status: value ? 'maintenance' : 'offline' } });
  }

  async reconnect(id: string) {
    const node = await this.get(id);
    // mark offline; agent must re-establish
    return prisma.node.update({ where: { id }, data: { status: 'offline', lastHeartbeat: null } });
  }

  async health(id: string, userId?: string, isAdmin?: boolean) {
    const node = await this.get(id, userId, isAdmin);
    const metrics = await prisma.nodeMetric.findFirst({ where: { nodeId: id }, orderBy: { recordedAt: 'desc' } });
    return { node, latestMetric: metrics };
  }

  async listAllocations(id: string, userId?: string, isAdmin?: boolean) {
    await this.get(id, userId, isAdmin);
    return prisma.allocation.findMany({ where: { nodeId: id }, orderBy: { port: 'asc' } });
  }

  async recordMetric(nodeId: string, data: { cpuPercent: number; ramUsedMb: number; ramTotalMb: number; diskUsedGb: number; diskTotalGb: number; networkRx: number; networkTx: number }) {
    await this.get(nodeId);
    return prisma.nodeMetric.create({ data: { nodeId, ...data, networkRx: BigInt(data.networkRx), networkTx: BigInt(data.networkTx) } });
  }
}