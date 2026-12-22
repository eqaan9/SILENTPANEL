import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { prisma } from '../prisma';
import { PlayitService } from './playit.service';

@Injectable()
export class TunnelsService {
  constructor(private readonly playit: PlayitService) {}

  private async server(serverId: string, userId?: string, isAdmin?: boolean) {
    const s = await prisma.server.findUnique({ where: { id: serverId } });
    if (!s) throw new NotFoundException('Server not found');
    if (!isAdmin && userId && s.ownerId !== userId) throw new ForbiddenException('Not allowed');
    return s;
  }

  async list(serverId: string, userId?: string, isAdmin?: boolean) {
    await this.server(serverId, userId, isAdmin);
    return prisma.tunnel.findMany({ where: { serverId }, orderBy: { createdAt: 'desc' } });
  }

  async create(serverId: string, userId: string, isAdmin: boolean, data: { name: string; localPort: number; protocol?: 'tcp' | 'udp' | 'both' }) {
    const s = await this.server(serverId, userId, isAdmin);
    const secret = await this.playit.getSecret(userId);
    const result = await this.playit.createTunnel(secret, data.name, data.localPort, data.protocol ?? 'tcp');
    return prisma.tunnel.create({
      data: {
        serverId,
        provider: 'playit',
        externalId: result.externalId,
        hostname: result.hostname,
        port: result.port,
        localPort: data.localPort,
        status: 'active',
      },
    });
  }

  async remove(id: string, userId: string, isAdmin: boolean) {
    const t = await prisma.tunnel.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('Tunnel not found');
    const s = await this.server(t.serverId, userId, isAdmin);
    const secret = await this.playit.getSecret(s.ownerId);
    if (t.externalId) await this.playit.deleteTunnel(secret, t.externalId);
    return prisma.tunnel.update({ where: { id }, data: { status: 'deleted' } });
  }
}