import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { prisma } from '../prisma';
import { AgentClientService } from '../agent/agent-client.service';

@Injectable()
export class BackupsService {
  constructor(private readonly agent: AgentClientService) {}

  private async server(serverId: string, userId?: string, isAdmin?: boolean) {
    const s = await prisma.server.findUnique({ where: { id: serverId } });
    if (!s) throw new NotFoundException('Server not found');
    if (!isAdmin && userId && s.ownerId !== userId) throw new ForbiddenException('Not allowed');
    return s;
  }

  async list(serverId: string, userId?: string, isAdmin?: boolean) {
    await this.server(serverId, userId, isAdmin);
    return prisma.backup.findMany({ where: { serverId }, orderBy: { createdAt: 'desc' } });
  }

  async create(serverId: string, userId: string, isAdmin: boolean, name?: string) {
    const s = await this.server(serverId, userId, isAdmin);
    const backup = await prisma.backup.create({
      data: { serverId, name: name || `backup-${Date.now()}`, size: BigInt(0), storage: 'local', location: `/backups/pending`, status: 'pending' },
    });
    const location = `/backups/${backup.id}.tar.gz`;
    await prisma.backup.update({ where: { id: backup.id }, data: { location, status: 'running' } });
    try {
      await this.agent.execServer(s.nodeId, serverId, ['sh', '-c', `mkdir -p /backups && tar czf ${location} -C /data . 2>/dev/null || tar czf ${location} -C / .`]);
      const updated = await prisma.backup.update({ where: { id: backup.id }, data: { status: 'completed', completedAt: new Date() } });
      return updated;
    } catch (e: any) {
      await prisma.backup.update({ where: { id: backup.id }, data: { status: 'failed' } });
      throw new BadRequestException(e?.message || 'Backup failed');
    }
  }

  async get(id: string, userId?: string, isAdmin?: boolean) {
    const b = await prisma.backup.findUnique({ where: { id } });
    if (!b) throw new NotFoundException('Backup not found');
    await this.server(b.serverId, userId, isAdmin);
    return b;
  }

  async restore(id: string, userId: string, isAdmin: boolean) {
    const b = await this.get(id, userId, isAdmin);
    const s = await this.server(b.serverId, userId, isAdmin);
    if (b.status !== 'completed') throw new BadRequestException('Backup not ready');
    try {
      await this.agent.execServer(s.nodeId, b.serverId, ['sh', '-c', `tar xzf ${b.location} -C /data`]);
      return { restored: true, backupId: b.id };
    } catch (e: any) {
      throw new BadRequestException(e?.message || 'Restore failed');
    }
  }

  async remove(id: string, userId: string, isAdmin: boolean) {
    const b = await this.get(id, userId, isAdmin);
    const s = await this.server(b.serverId, userId, isAdmin);
    try { await this.agent.execServer(s.nodeId, b.serverId, ['rm', '-f', b.location]); } catch {}
    return prisma.backup.delete({ where: { id } });
  }
}