import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { prisma } from '../prisma';
import { effectiveNodeStatus, normalizeHostname, normalizeHostAddress } from './node-status';

@Injectable()
export class NodesService {
  private shape(node: any) {
    const { agentSecret, ...rest } = node;
    return { ...rest, status: effectiveNodeStatus(node), hasSecret: Boolean(agentSecret) };
  }

  async list(userId?: string, isAdmin?: boolean, filters: { location?: string; status?: string } = {}) {
    const where: any = isAdmin
      ? {}
      : {
          OR: [
            { servers: { some: { ownerId: userId } } },
            { status: 'online', maintenance: false, agentSecret: { not: null } },
          ],
        };
    const nodes = await prisma.node.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { servers: true, allocations: true } },
        nodeMetrics: { orderBy: { recordedAt: 'desc' }, take: 1 },
      },
    });
    return nodes
      .map((n) => {
        const metric = n.nodeMetrics[0];
        const latestMetric = metric ? { ...metric, networkRx: Number(metric.networkRx), networkTx: Number(metric.networkTx) } : null;
        return { ...this.shape(n), latestMetric, _count: n._count, nodeMetrics: undefined };
      })
      .filter((n) => (!filters.location || n.location === filters.location) && (!filters.status || n.status === filters.status));
  }

  async get(id: string, userId?: string, isAdmin?: boolean) {
    const node = await prisma.node.findUnique({ where: { id }, include: { servers: { select: { ownerId: true, id: true, name: true, state: true } }, allocations: true } });
    if (!node) throw new NotFoundException('Node not found');
    if (!isAdmin && userId) {
      const owns = node.servers.some((s: any) => s.ownerId === userId);
      if (!owns) throw new ForbiddenException('Not allowed');
    }
    return this.shape(node);
  }

  async create(data: any) {
    if (!data?.name) throw new BadRequestException('Name is required');
    const mode = data.connectionMode === 'direct' ? 'direct' : 'outbound';
    let hostname: string | null = null;
    if (data.hostname) {
      hostname = normalizeHostname(data.hostname);
      if (!hostname) throw new BadRequestException('Enter a valid name, subdomain or IPv4 address.');
    }
    const publicAddress = (data.publicAddress || hostname || '').trim() || null;
    const rawBind = String(data.privateAddress ?? '').trim();
    const parsedBind = rawBind ? normalizeHostAddress(rawBind) : null;
    if (rawBind && !parsedBind) throw new BadRequestException('Enter a valid bind address (name, subdomain, IPv4 or host:port).');
    const privateAddress = parsedBind ? parsedBind.host : publicAddress;
    const servicePort = parsedBind?.port ?? data.servicePort ?? 8443;
    if (mode === 'direct' && !publicAddress) throw new BadRequestException('Public address or hostname is required for direct nodes');
    const node = await prisma.node.create({
      data: {
        name: data.name,
        description: data.description,
        location: data.location,
        connectionMode: mode,
        publicAddress: publicAddress,
        privateAddress: privateAddress,
        hostname,
        cpuCores: data.cpuCores ?? 0,
        memoryMb: data.memoryMb ?? 0,
        diskMb: data.diskMb ?? 0,
        diskType: data.diskType || 'nvme',
        sftpAddress: data.sftpAddress || null,
        sftpPort: data.sftpPort ?? 2022,
        servicePort,
        status: 'pending',
      },
    });
    return this.shape(node);
  }

  async update(id: string, input: any) {
    const node = await prisma.node.findUnique({ where: { id } });
    if (!node) throw new NotFoundException('Node not found');
    const allowed = ['name', 'description', 'location', 'connectionMode', 'maintenance', 'publicAddress', 'privateAddress', 'hostname', 'agentVersion', 'cpuCores', 'memoryMb', 'diskMb', 'diskType', 'sftpAddress', 'sftpPort', 'servicePort', 'tlsStatus'];
    const data: any = {};
    for (const k of allowed) if (input?.[k] !== undefined) data[k] = input[k];
    if (input?.hostname !== undefined) {
      if (input.hostname === '' || input.hostname === null) {
        data.hostname = null;
      } else {
        const host = normalizeHostname(input.hostname);
        if (!host) throw new BadRequestException('Enter a valid name, subdomain or IPv4 address.');
        data.hostname = host;
      }
    }
    if (input?.privateAddress !== undefined) {
      const rawBind = String(input.privateAddress ?? '').trim();
      if (!rawBind) {
        data.privateAddress = null;
      } else {
        const parsedBind = normalizeHostAddress(rawBind);
        if (!parsedBind) throw new BadRequestException('Enter a valid bind address (name, subdomain, IPv4 or host:port).');
        data.privateAddress = parsedBind.host;
        if (parsedBind.port && input.servicePort === undefined) data.servicePort = parsedBind.port;
      }
    }
    const mode = data.connectionMode ?? node.connectionMode;
    // The panel form edits hostname only. Keep publicAddress and the address the
    // panel calls (privateAddress) in sync so status, install commands,
    // enrollment and direct agent calls use the latest address.
    if (data.hostname !== undefined && input?.publicAddress === undefined) {
      const previous = node.publicAddress || node.hostname || null;
      const nextAddress = data.hostname || null;
      data.publicAddress = nextAddress;
      if (input?.privateAddress === undefined && (!node.privateAddress || node.privateAddress === previous)) {
        data.privateAddress = nextAddress;
      }
    }
    if (data.hostname !== undefined || data.publicAddress !== undefined || data.privateAddress !== undefined) {
      data.agentAddressSuspect = false;
    }
    const address = data.publicAddress ?? data.hostname ?? node.publicAddress ?? node.hostname;
    if (mode === 'direct' && !address) throw new BadRequestException('Public address or hostname is required for direct nodes');
    const updated = await prisma.node.update({ where: { id }, data });
    return this.shape(updated);
  }

  async remove(id: string) {
    const node = await prisma.node.findUnique({ where: { id }, include: { _count: { select: { servers: true } } } });
    if (!node) throw new NotFoundException('Node not found');
    if (node._count.servers > 0) throw new BadRequestException('Move or delete servers on this node first');
    await prisma.node.delete({ where: { id } });
    return { ok: true };
  }

  async maintenance(id: string, value: boolean) {
    const node = await prisma.node.findUnique({ where: { id } });
    if (!node) throw new NotFoundException('Node not found');
    // Only the maintenance flag is stored. Effective status derives from it.
    const updated = await prisma.node.update({ where: { id }, data: { maintenance: value } });
    return this.shape(updated);
  }

  async reconnect(id: string) {
    const node = await prisma.node.findUnique({ where: { id } });
    if (!node) throw new NotFoundException('Node not found');
    return this.shape(node);
  }

  async health(id: string, userId?: string, isAdmin?: boolean, minutes?: number) {
    const node = await this.get(id, userId, isAdmin);
    const range = minutes && minutes > 0 ? Math.min(minutes, 1440) : 0;
    const metrics = await prisma.nodeMetric.findMany({
      where: { nodeId: id, ...(range ? { recordedAt: { gte: new Date(Date.now() - range * 60000) } } : {}) },
      orderBy: { recordedAt: 'desc' },
      take: 720,
    });
    const mapMetric = (m: any) => ({ ...m, networkRx: Number(m.networkRx), networkTx: Number(m.networkTx) });
    return {
      node,
      latestMetric: metrics[0] ? mapMetric(metrics[0]) : null,
      metrics: metrics.reverse().map(mapMetric),
    };
  }

  async listAllocations(id: string, userId?: string, isAdmin?: boolean) {
    const node = await prisma.node.findUnique({
      where: { id },
      include: { servers: { select: { ownerId: true } } },
    });
    if (!node) throw new NotFoundException('Node not found');
    if (!isAdmin && userId) {
      const ownsServerOnNode = node.servers.some((server) => server.ownerId === userId);
      const canDeployToNode = effectiveNodeStatus(node) === 'online' && Boolean(node.agentSecret);
      if (!ownsServerOnNode && !canDeployToNode) {
        throw new ForbiddenException('Not allowed');
      }
    }
    return prisma.allocation.findMany({ where: { nodeId: id }, orderBy: [{ primary: 'desc' }, { port: 'asc' }] });
  }

  async recordMetric(nodeId: string, data: { cpuPercent: number; ramUsedMb: number; ramTotalMb: number; diskUsedGb: number; diskTotalGb: number; networkRx: number; networkTx: number }) {
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    if (!node) throw new NotFoundException('Node not found');
    return prisma.nodeMetric.create({ data: { nodeId, ...data, networkRx: BigInt(data.networkRx), networkTx: BigInt(data.networkTx) } });
  }
}
