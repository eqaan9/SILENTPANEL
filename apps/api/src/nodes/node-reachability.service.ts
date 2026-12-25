import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { prisma } from '../prisma';

const PROBE_INTERVAL_MS = 30000;
const PROBE_TIMEOUT_MS = 3000;

@Injectable()
export class NodeReachabilityService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  onModuleInit() {
    void this.probeAll();
    this.timer = setInterval(() => this.probeAll().catch(() => {}), PROBE_INTERVAL_MS);
    if (this.timer.unref) this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private probeHost(host: string): boolean {
    const h = (host || '').trim().toLowerCase();
    if (!h) return false;
    if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return false;
    return true;
  }

  private async probe(node: any) {
    const host = (node.privateAddress || node.publicAddress || node.hostname || '').trim();
    if (!this.probeHost(host)) return; // outbound/unreachable nodes rely on heartbeat
    const port = Number(node.servicePort) || 8443;
    const url = `http://${host}:${port}/health`;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      clearTimeout(t);
      if (res.ok) {
        await prisma.node.update({
          where: { id: node.id },
          data: { lastHeartbeat: new Date(), status: 'online' },
        });
      } else {
        await prisma.node.update({ where: { id: node.id }, data: { status: 'offline' } }).catch(() => {});
      }
    } catch {
      clearTimeout(t);
      await prisma.node.update({ where: { id: node.id }, data: { status: 'offline' } }).catch(() => {});
    }
  }

  private async probeAll() {
    const nodes = await prisma.node.findMany({ where: { agentSecret: { not: null } } });
    for (const node of nodes) {
      await this.probe(node).catch(() => {});
    }
  }
}