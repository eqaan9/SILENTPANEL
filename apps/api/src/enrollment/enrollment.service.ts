import { Injectable, UnauthorizedException, NotFoundException, BadRequestException } from '@nestjs/common';
import { prisma } from '../prisma';
import * as crypto from 'crypto';
import { effectiveNodeStatus, normalizeAgentHostname } from '../nodes/node-status';

// How long one agent poll request waits for a pending command before returning.
const POLL_HOLD_MS = (() => {
  const raw = Number(process.env.NODE_POLL_HOLD_MS);
  return Number.isFinite(raw) && raw >= 1000 ? Math.min(raw, 30000) : 15000;
})();
const COMMAND_RETENTION_MS = 2 * 24 * 60 * 60 * 1000;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

@Injectable()
export class EnrollmentService {
  async createToken(createdBy: string, expiresInMinutes = 60, nodeId?: string) {
    const raw = crypto.randomBytes(32).toString('hex');
    const hash = crypto.createHash('sha256').update(raw).digest('hex');
    const minutes = Math.min(Math.max(Number(expiresInMinutes) || 60, 5), 1440);
    let targetNodeId = nodeId || null;
    if (targetNodeId) {
      const node = await prisma.node.findUnique({ where: { id: targetNodeId } });
      if (!node) throw new NotFoundException('Node not found');
    }
    const rec = await prisma.enrollmentToken.create({
      data: {
        tokenHash: hash,
        createdBy,
        expiresAt: new Date(Date.now() + minutes * 60 * 1000),
        nodeId: targetNodeId,
      },
    });
    return { id: rec.id, token: raw, expiresAt: rec.expiresAt, nodeId: targetNodeId };
  }

  // Validate an enrollment token before installation and return the node
  // settings that belong to it, so the installer can auto-detect the node
  // name, connection mode, location and address from the pasted token.
  async preview(rawToken: string) {
    if (!rawToken) throw new BadRequestException('Enrollment token is required');
    const hash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const rec = await prisma.enrollmentToken.findFirst({ where: { tokenHash: hash } });
    if (!rec) throw new UnauthorizedException('Invalid enrollment token');
    if (rec.usedAt) throw new UnauthorizedException('Token already used');
    if (rec.expiresAt < new Date()) throw new UnauthorizedException('Token expired');
    if (!rec.nodeId) {
      return { valid: true, bound: false, name: null, location: null, connectionMode: 'outbound', publicAddress: null, hostname: null, servicePort: 8443, expiresAt: rec.expiresAt };
    }
    const node = await prisma.node.findUnique({
      where: { id: rec.nodeId },
      select: { id: true, name: true, location: true, connectionMode: true, publicAddress: true, hostname: true, servicePort: true, agentSecret: true },
    });
    if (!node) throw new UnauthorizedException('Enrollment node no longer exists');
    return {
      valid: true,
      bound: true,
      nodeId: node.id,
      name: node.name,
      location: node.location,
      connectionMode: node.connectionMode || 'outbound',
      publicAddress: node.publicAddress || node.hostname || null,
      hostname: node.hostname,
      servicePort: node.servicePort || 8443,
      alreadyEnrolled: Boolean(node.agentSecret),
      expiresAt: rec.expiresAt,
    };
  }

  async complete(rawToken: string, info: { name?: string; publicAddress?: string; hostname?: string; location?: string; agentVersion?: string }) {
    if (!rawToken) throw new UnauthorizedException('Invalid enrollment request');
    const hash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const rec = await prisma.enrollmentToken.findFirst({ where: { tokenHash: hash } });
    if (!rec) throw new UnauthorizedException('Invalid enrollment token');
    if (rec.usedAt) throw new UnauthorizedException('Token already used');
    if (rec.expiresAt < new Date()) throw new UnauthorizedException('Token expired');

    const secret = crypto.randomBytes(32).toString('hex');

    const reportedHostnameRaw = (info?.hostname || '').trim();
    let reportedHostname: string | null = null;
    if (reportedHostnameRaw) {
      reportedHostname = normalizeAgentHostname(reportedHostnameRaw);
      if (!reportedHostname) throw new BadRequestException('Invalid hostname reported by the agent');
    }

    const reportedAddress = (info?.publicAddress || '').trim();
    const usableAddress =
      reportedAddress && reportedAddress !== '127.0.0.1' && reportedAddress !== 'localhost' ? reportedAddress : '';
    const now = new Date();
    let node: any;

    if (rec.nodeId) {
      const existing = await prisma.node.findUnique({ where: { id: rec.nodeId } });
      if (!existing) throw new UnauthorizedException('Enrollment node no longer exists');
      const isDirect = existing.connectionMode === 'direct';
      const address = usableAddress || existing.publicAddress || existing.privateAddress || existing.hostname || '';
      if (isDirect && !address) throw new BadRequestException('Public address is required for direct nodes');
      node = await prisma.node.update({
        where: { id: existing.id },
        data: {
          publicAddress: existing.publicAddress || usableAddress || existing.hostname || null,
          privateAddress: address || null,
          // Keep the address configured in the panel; the OS hostname must not
          // replace an operator-defined FQDN.
          hostname: existing.hostname || reportedHostname,
          location: info.location || existing.location,
          agentVersion: info.agentVersion || existing.agentVersion,
          status: 'online',
          lastHeartbeat: now,
          agentSecret: secret,
          tlsStatus: 'verified',
          agentAddressSuspect: false,
        },
      });
    } else {
      if (!usableAddress) throw new BadRequestException('Public address is required for enrollment');
      node = await prisma.node.create({
        data: {
          name: (info.name || 'Node').slice(0, 80),
          connectionMode: 'outbound',
          publicAddress: usableAddress,
          privateAddress: usableAddress,
          hostname: reportedHostname || null,
          location: info.location || null,
          agentVersion: info.agentVersion || null,
          status: 'online',
          lastHeartbeat: now,
          agentSecret: secret,
          tlsStatus: 'verified',
        },
      });
    }

    await prisma.enrollmentToken.update({
      where: { id: rec.id },
      data: { usedAt: now, usedByNodeId: node.id },
    });

    return { nodeId: node.id, agentSecret: secret, heartbeatIntervalSec: 15 };
  }

  async summary() {
    const nodes = await prisma.node.findMany({ select: { status: true, maintenance: true, agentSecret: true, lastHeartbeat: true } });
    const counts: Record<string, number> = { total: nodes.length, online: 0, offline: 0, pending: 0, reconnecting: 0, maintenance: 0, error: 0 };
    for (const n of nodes) {
      const s = effectiveNodeStatus(n);
      counts[s] = (counts[s] ?? 0) + 1;
    }
    return { total: counts.total, online: counts.online, offline: counts.offline, pending: counts.pending, reconnecting: counts.reconnecting, maintenance: counts.maintenance, error: counts.error };
  }

  async nodeStatus(nodeId: string) {
    const node = await prisma.node.findUnique({
      where: { id: nodeId },
      select: { id: true, name: true, status: true, maintenance: true, agentSecret: true, lastHeartbeat: true, hostname: true, agentVersion: true, connectionMode: true },
    });
    if (!node) throw new NotFoundException('Node not found');
    return {
      id: node.id,
      name: node.name,
      status: effectiveNodeStatus(node),
      hostname: node.hostname,
      agentVersion: node.agentVersion,
      connectionMode: node.connectionMode,
      lastHeartbeat: node.lastHeartbeat,
    };
  }

  private async validateNodeSecret(nodeId: string, secret: unknown) {
    if (!nodeId || typeof secret !== 'string' || !secret) throw new UnauthorizedException('Invalid node credentials');
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    if (!node || !node.agentSecret || node.agentSecret !== secret) {
      throw new UnauthorizedException('Invalid node credentials');
    }
    return node;
  }

  // Backwards-compatible heartbeat endpoint (used by older agents and tests).
  async heartbeat(nodeId: string, secret: string, data: any) {
    const node = await this.validateNodeSecret(nodeId, secret);
    await this.recordHeartbeat(node, data ?? {}, undefined);
    return { ok: true };
  }

  // Reverse channel: agent polls this endpoint. The same request refreshes the
  // heartbeat and waits briefly for queued commands, so the panel can control
  // nodes that have no inbound public port (outbound mode).
  async poll(nodeId: string, secret: string, payload: any) {
    const node = await this.validateNodeSecret(nodeId, secret);
    const metrics = payload?.metrics ?? payload ?? {};
    const agentVersion = typeof payload?.agentVersion === 'string' ? payload.agentVersion : undefined;
    await this.recordHeartbeat(node, metrics, agentVersion);
    const commands = await this.waitForCommands(nodeId, POLL_HOLD_MS);
    return { ok: true, commands };
  }

  async results(nodeId: string, secret: string, items: any[]) {
    await this.validateNodeSecret(nodeId, secret);
    const now = new Date();
    for (const item of Array.isArray(items) ? items : []) {
      const id = typeof item?.id === 'string' ? item.id : '';
      if (!id) continue;
      const statusNum = Number(item?.status);
      await prisma.nodeCommand
        .updateMany({
          where: { id, nodeId, status: { in: ['pending', 'running'] } },
          data: {
            status: 'done',
            httpStatus: Number.isFinite(statusNum) ? statusNum : 0,
            response: typeof item?.body === 'string' ? item.body : '',
            encoding: typeof item?.encoding === 'string' ? item.encoding : 'utf8',
            error: item?.error ? String(item.error).slice(0, 4000) : null,
            completedAt: now,
          },
        })
        .catch(() => {});
    }
    return { ok: true };
  }

  private async recordHeartbeat(node: any, metrics: any, agentVersion?: string) {
    const m = metrics ?? {};
    const num = (v: any) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    await prisma.node.update({
      where: { id: node.id },
      data: {
        status: node.maintenance ? 'maintenance' : 'online',
        lastHeartbeat: new Date(),
        agentVersion: agentVersion ?? node.agentVersion,
        tlsStatus: 'verified',
        agentAddressSuspect: false,
      },
    });
    const hasMetrics =
      m && typeof m === 'object' && ['cpuPercent', 'ramUsedMb', 'ramTotalMb', 'diskUsedGb', 'diskTotalGb', 'networkRx', 'networkTx'].some((k) => m[k] !== undefined);
    if (hasMetrics) {
      await prisma.nodeMetric
        .create({
          data: {
            nodeId: node.id,
            cpuPercent: num(m.cpuPercent),
            ramUsedMb: Math.round(num(m.ramUsedMb)),
            ramTotalMb: Math.round(num(m.ramTotalMb)),
            diskUsedGb: num(m.diskUsedGb),
            diskTotalGb: num(m.diskTotalGb),
            networkRx: BigInt(Math.round(num(m.networkRx))),
            networkTx: BigInt(Math.round(num(m.networkTx))),
          },
        })
        .catch(() => {});
    }
    // Occasional cleanup keeps tables bounded without requiring a cron job.
    if (Math.random() < 0.05) {
      const cutoff = new Date(Date.now() - COMMAND_RETENTION_MS);
      await prisma.nodeMetric.deleteMany({ where: { nodeId: node.id, recordedAt: { lt: cutoff } } }).catch(() => {});
      await prisma.nodeCommand.deleteMany({ where: { nodeId: node.id, status: { in: ['done', 'failed'] }, createdAt: { lt: cutoff } } }).catch(() => {});
    }
  }

  private async waitForCommands(nodeId: string, holdMs: number) {
    const deadline = Date.now() + holdMs;
    while (true) {
      const pending = await prisma.nodeCommand.findMany({
        where: { nodeId, status: 'pending' },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 8,
      });
      if (pending.length > 0) {
        const ids = pending.map((c) => c.id);
        await prisma.nodeCommand.updateMany({ where: { id: { in: ids }, status: 'pending' }, data: { status: 'running' } });
        return pending.map((c) => ({ id: c.id, method: c.method, path: c.path, body: c.body }));
      }
      if (Date.now() >= deadline) return [];
      await sleep(350);
    }
  }
}
