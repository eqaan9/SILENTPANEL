import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { prisma } from '../prisma';

const PROBE_INTERVAL_MS = 30000;
const PROBE_TIMEOUT_MS = 3000;

// Lightweight health probe for enrolled nodes. It only refreshes the "last seen"
// timestamp when the agent's /health endpoint answers. A failed probe never
// marks a node offline: offline comes from heartbeat/probe staleness, so a node
// behind NAT/firewall that still polls the panel stays online.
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
    const h = (host || '').trim();
    if (!h || /[\s/\\]/.test(h)) return false;
    const lower = h.toLowerCase();
    if (lower === 'localhost' || lower === '127.0.0.1' || lower === '::1' || lower === '[::1]') return false;
    return true;
  }

  private async probe(node: any) {
    const host = String(node.privateAddress || node.publicAddress || node.hostname || '').trim();
    if (!this.probeHost(host)) return;
    const port = Number(node.servicePort) || 8443;
    const hostPart = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
    const url = `http://${hostPart}:${port}/health`;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (res.ok) {
        // Only a real SilentAgent health answer proves the agent process is up.
        // Any other 200 response (proxy page, unrelated service) is ignored.
        const body: any = await res.json().catch(() => null);
        if (body && body.service === 'SilentAgent') {
          await prisma.node
            .update({ where: { id: node.id }, data: { lastHeartbeat: new Date(), agentAddressSuspect: false } })
            .catch(() => {});
        }
      }
    } catch {
      // Unreachable from the panel (NAT/firewall) or agent down. Do not flip
      // status here; heartbeat staleness makes the node offline.
    } finally {
      clearTimeout(t);
    }
  }

  private async probeAll() {
    const nodes = await prisma.node.findMany({ where: { agentSecret: { not: null }, maintenance: false } });
    for (const node of nodes) {
      await this.probe(node).catch(() => {});
    }
  }
}
