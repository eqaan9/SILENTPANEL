import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { prisma } from '../prisma';

const DEFAULT_LOCATIONS = [
  { shortCode: 'eu-fra-1', name: 'Frankfurt Central', region: 'Europe · DE', latencyMs: 18 },
  { shortCode: 'ap-sg-1', name: 'Singapore Core', region: 'Asia Pacific · SG', latencyMs: 42 },
  { shortCode: 'us-iad-1', name: 'Ashburn Edge', region: 'North America · US', latencyMs: 96 },
];

@Injectable()
export class LocationsService {
  private async ensureDefaults() {
    const count = await prisma.location.count();
    if (count === 0) {
      await prisma.location.createMany({ data: DEFAULT_LOCATIONS });
    }
  }

  async list() {
    await this.ensureDefaults();
    const [locations, nodes] = await Promise.all([
      prisma.location.findMany({ orderBy: { name: 'asc' } }),
      prisma.node.findMany({ select: { location: true, _count: { select: { servers: true } } } }),
    ]);
    return locations.map((loc) => {
      const matched = nodes.filter((n) => {
        const value = (n.location ?? '').toLowerCase();
        return value.includes(loc.shortCode.toLowerCase()) || value.includes(loc.name.toLowerCase());
      });
      return {
        ...loc,
        nodeCount: matched.length,
        serverCount: matched.reduce((sum, n) => sum + (n._count?.servers ?? 0), 0),
      };
    });
  }

  async create(data: any) {
    data = {
      shortCode: data?.shortCode ?? data?.code,
      name: data?.name,
      region: data?.region ?? data?.country,
      latencyMs: data?.latencyMs,
    };
    if (!data?.shortCode || !data?.name || !data?.region) {
      throw new BadRequestException('Location code, name and country/region are required');
    }
    const exists = await prisma.location.findUnique({ where: { shortCode: data.shortCode } });
    if (exists) throw new BadRequestException('Location shortCode already exists');
    return prisma.location.create({
      data: {
        shortCode: data.shortCode.slice(0, 40),
        name: data.name.slice(0, 120),
        region: data.region.slice(0, 120),
        latencyMs: Math.max(0, Math.round(Number(data.latencyMs) || 0)),
      },
    });
  }

  async update(id: string, data: any) {
    const loc = await prisma.location.findUnique({ where: { id } });
    if (!loc) throw new NotFoundException('Location not found');
    const patch: any = {};
    const shortCode = data.shortCode ?? data.code;
    const region = data.region ?? data.country;
    if (shortCode !== undefined) patch.shortCode = String(shortCode).slice(0, 40);
    if (data.name !== undefined) patch.name = String(data.name).slice(0, 120);
    if (region !== undefined) patch.region = String(region).slice(0, 120);
    if (data.latencyMs !== undefined) patch.latencyMs = Math.max(0, Math.round(Number(data.latencyMs) || 0));
    return prisma.location.update({ where: { id }, data: patch });
  }

  async remove(id: string) {
    const loc = await prisma.location.findUnique({ where: { id } });
    if (!loc) throw new NotFoundException('Location not found');
    const nodeCount = await prisma.node.count({ where: { OR: [{ location: { contains: loc.shortCode, mode: 'insensitive' } }, { location: { contains: loc.name, mode: 'insensitive' } }] } });
    if (nodeCount > 0) throw new BadRequestException(`This location is used by ${nodeCount} node${nodeCount === 1 ? '' : 's'}. Move them first.`);
    await prisma.location.delete({ where: { id } });
    return { ok: true };
  }
}
