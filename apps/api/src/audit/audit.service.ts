import { Injectable } from '@nestjs/common';
import { prisma } from '../prisma';

@Injectable()
export class AuditService {
  log(params: {
    userId?: string | null;
    action: string;
    resource: string;
    resourceId?: string | null;
    metadata?: any;
    ipAddress?: string | null;
  }) {
    return prisma.auditLog.create({
      data: {
        userId: params.userId ?? null,
        action: params.action,
        resource: params.resource,
        resourceId: params.resourceId ?? null,
        metadata: params.metadata ?? undefined,
        ipAddress: params.ipAddress ?? null,
      },
    });
  }

  async activity(user: { sub: string; role: string }) {
    const isAdmin = user.role === 'owner' || user.role === 'administrator';
    const serverIds = isAdmin ? [] : (await prisma.server.findMany({ where: { ownerId: user.sub }, select: { id: true } })).map((s) => s.id);
    const where: any = isAdmin ? {} : { OR: [{ userId: user.sub }, ...(serverIds.length ? [{ resourceId: { in: serverIds } }] : [])] };
    const rows = await prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { user: { select: { username: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      actorId: r.userId ?? 'system',
      actorName: r.user?.username ?? 'System',
      action: r.action,
      resource: r.resource,
      resourceId: r.resourceId,
      metadata: r.metadata,
      createdAt: r.createdAt,
    }));
  }

  list(filters: { userId?: string; action?: string; resource?: string; limit?: number; offset?: number }) {
    return prisma.auditLog.findMany({
      where: {
        ...(filters.userId ? { userId: filters.userId } : {}),
        ...(filters.action ? { action: { contains: filters.action, mode: 'insensitive' } } : {}),
        ...(filters.resource ? { resource: filters.resource } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(filters.limit ?? 50, 200),
      skip: filters.offset ?? 0,
      include: { user: { select: { username: true, email: true } } },
    });
  }
}
