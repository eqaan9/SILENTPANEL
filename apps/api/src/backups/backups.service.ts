import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { prisma } from '../prisma';
import { AgentClientService } from '../agent/agent-client.service';
import { AuditService } from '../audit/audit.service';
import * as crypto from 'crypto';

@Injectable()
export class BackupsService {
  constructor(private readonly agent: AgentClientService, private readonly audit: AuditService) {}

  private async server(serverId: string, userId?: string, isAdmin?: boolean) {
    const s = await prisma.server.findUnique({ where: { id: serverId } });
    if (!s) throw new NotFoundException('Server not found');
    if (!isAdmin && userId && s.ownerId !== userId) {
      const sub = await prisma.serverSubuser.findUnique({ where: { serverId_userId: { serverId, userId } } });
      if (!sub || (!sub.permissions.includes('backups') && !sub.permissions.includes('*') && !sub.permissions.includes('control'))) throw new ForbiddenException('Not allowed');
    }
    return s;
  }

  async list(serverId: string, userId?: string, isAdmin?: boolean) {
    await this.server(serverId, userId, isAdmin);
    const rows = await prisma.backup.findMany({ where: { serverId }, orderBy: { createdAt: 'desc' } });
    return rows.map((b) => ({ ...b, size: Number(b.size) }));
  }

  async create(serverId: string, userId: string, isAdmin: boolean, name?: string) {
    const s = await this.server(serverId, userId, isAdmin);
    const cleanName = (name ?? `backup-${new Date().toISOString().replace(/[:.]/g, '-')}`).replace(/[^A-Za-z0-9_.-]/g, '-').slice(0, 80);
    const backup = await prisma.backup.create({
      data: { serverId, name: cleanName, size: BigInt(0), storage: 'local', location: 'pending', status: 'running' },
    });
    try {
      if (!s.containerId) throw new Error('Server container is not created yet');
      const res = await this.agent.backupCreate(s.nodeId, serverId, `${backup.id}-${cleanName}`);
      const checksum = res?.checksum || crypto.createHash('sha256').update(String(res?.location)).digest('hex');
      const updated = await prisma.backup.update({
        where: { id: backup.id },
        data: { location: res.location, checksum, size: BigInt(Math.max(0, Math.round(res.size ?? 0))), status: 'completed', completedAt: new Date() },
      });
      await this.audit.log({ userId, action: 'backup.create', resource: 'backup', resourceId: backup.id, metadata: { serverId } }).catch(() => {});
      return { ...updated, size: Number(updated.size) };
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

  async verify(id: string, userId: string, isAdmin: boolean) {
    const b = await this.get(id, userId, isAdmin);
    const s = await this.server(b.serverId, userId, isAdmin);
    if (b.status !== 'completed') throw new BadRequestException('Backup is not ready');
    const res = await this.agent.backupVerify(s.nodeId, b.serverId, b.location, b.checksum ?? '').catch((e: any) => {
      throw new BadRequestException(e?.message || 'Verification failed');
    });
    if (!res?.ok) throw new BadRequestException('Backup checksum does not match');
    return { ok: true, checksum: res.checksum };
  }

  async restore(id: string, userId: string, isAdmin: boolean) {
    const b = await this.get(id, userId, isAdmin);
    const s = await this.server(b.serverId, userId, isAdmin);
    if (b.status !== 'completed') throw new BadRequestException('Backup not ready');
    if (!s.containerId) throw new BadRequestException('Server container is not created yet');
    // Verify the archive before replacing server files.
    const verify = await this.agent.backupVerify(s.nodeId, b.serverId, b.location, b.checksum ?? '').catch(() => ({ ok: false }));
    if (b.checksum && !verify?.ok) throw new BadRequestException('Backup checksum check failed; restore cancelled');
    try {
      await this.agent.backupRestore(s.nodeId, b.serverId, b.location);
      await this.audit.log({ userId, action: 'backup.restore', resource: 'backup', resourceId: b.id, metadata: { serverId: b.serverId } }).catch(() => {});
      return { restored: true, backupId: b.id };
    } catch (e: any) {
      throw new BadRequestException(e?.message || 'Restore failed');
    }
  }

  async download(id: string, userId: string, isAdmin: boolean) {
    const b = await this.get(id, userId, isAdmin);
    const s = await this.server(b.serverId, userId, isAdmin);
    if (b.status !== 'completed') throw new BadRequestException('Backup is not ready');
    if (!s.containerId) throw new BadRequestException('Server container is not created yet');
    const logical = b.location.replace(/^\/data/, '') || b.location;
    try {
      const buffer = await this.agent.fileDownload(s.nodeId, s.id, logical);
      const filename = `${b.name}.tar.gz`;
      return { buffer, filename };
    } catch (e: any) {
      throw new BadRequestException(e?.message || 'Could not download backup');
    }
  }

  async remove(id: string, userId: string, isAdmin: boolean) {
    const b = await this.get(id, userId, isAdmin);
    const s = await this.server(b.serverId, userId, isAdmin);
    try { await this.agent.backupDelete(s.nodeId, b.serverId, b.location); } catch {}
    await prisma.backup.delete({ where: { id } });
    return { ok: true };
  }
}
