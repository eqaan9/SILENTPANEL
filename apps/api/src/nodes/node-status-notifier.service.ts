import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { prisma } from '../prisma';
import { AuditService } from '../audit/audit.service';

const HEARTBEAT_TIMEOUT_MS = 120000;

@Injectable()
export class NodeStatusNotifierService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private last = new Map<string, string>();

  constructor(private readonly audit: AuditService) {}

  onModuleInit() {
    void this.check();
    this.timer = setInterval(() => this.check().catch(() => {}), 30000);
    if (this.timer.unref) this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private effectiveStatus(node: any): string {
    if (node.maintenance) return 'maintenance';
    if (node.status === 'pending') return 'pending';
    if (node.status === 'reconnecting') return 'reconnecting';
    if (node.status === 'error') return 'error';
    if (node.status === 'offline') return 'offline';
    if (node.agentSecret && node.lastHeartbeat && Date.now() - new Date(node.lastHeartbeat).getTime() <= HEARTBEAT_TIMEOUT_MS) return 'online';
    return 'offline';
  }

  private async check() {
    const nodes = await prisma.node.findMany({ select: { id: true, name: true, status: true, maintenance: true, lastHeartbeat: true, agentSecret: true } });
    for (const node of nodes) {
      const status = this.effectiveStatus(node);
      const prev = this.last.get(node.id);
      if (prev && prev !== status && (status === 'offline' || status === 'online')) {
        const action = status === 'offline' ? 'node.offline' : 'node.online';
        await this.audit.log({
          userId: null,
          action,
          resource: 'node',
          resourceId: node.id,
          metadata: { name: node.name, from: prev, to: status },
        }).catch(() => {});
      }
      this.last.set(node.id, status);
    }
  }
}
