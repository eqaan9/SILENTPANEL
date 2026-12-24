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
