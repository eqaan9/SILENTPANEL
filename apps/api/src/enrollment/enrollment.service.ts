import { Injectable, UnauthorizedException, NotFoundException } from '@nestjs/common';
import { prisma } from '../prisma';
import * as crypto from 'crypto';

const HEARTBEAT_TIMEOUT_MS = 120000;

function effectiveStatus(node: any): string {
  if (node.maintenance) return 'maintenance';
  if (node.status === 'pending') return 'pending';
  if (node.status === 'reconnecting') return 'reconnecting';
  if (node.status === 'error') return 'error';
  if (node.status === 'offline') return 'offline';
  if (node.agentSecret && node.lastHeartbeat && Date.now() - new Date(node.lastHeartbeat).getTime() <= HEARTBEAT_TIMEOUT_MS) return 'online';
  return 'offline';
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

  async complete(rawToken: string, info: { name: string; publicAddress?: string; hostname?: string; location?: string; agentVersion?: string }) {
    if (!rawToken) throw new UnauthorizedException('Invalid enrollment request');
    const hash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const rec = await prisma.enrollmentToken.findFirst({ where: { tokenHash: hash } });
    if (!rec) throw new UnauthorizedException('Invalid enrollment token');
    if (rec.usedAt) throw new UnauthorizedException('Token already used');
    if (rec.expiresAt < new Date()) throw new UnauthorizedException('Token expired');

    const secret = crypto.randomBytes(32).toString('hex');
    const reportedHostname = (info?.hostname || '').trim();
    if (reportedHostname) {
      if (!/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,253}[a-zA-Z0-9]$/.test(reportedHostname) || reportedHostname.toLowerCase() === 'localhost') {
        throw new UnauthorizedException('Invalid hostname');
      }
    }
    let node: any;
    if (rec.nodeId) {
      const existing = await prisma.node.findUnique({ where: { id: rec.nodeId } });
      if (!existing) throw new UnauthorizedException('Enrollment node no longer exists');
      const isDirect = existing.connectionMode === 'direct';
      const reported = (info?.publicAddress || '').trim();
      const usableAddress = reported && reported !== '127.0.0.1' && reported !== 'localhost' ? reported : '';
      if (isDirect && !usableAddress && !existing.publicAddress) throw new UnauthorizedException('Public address required for direct nodes');
      node = await prisma.node.update({
        where: { id: existing.id },
        data: {
          privateAddress: usableAddress || existing.privateAddress,
          hostname: reportedHostname || existing.hostname,
          location: info.location || existing.location,
          agentVersion: info.agentVersion,
          status: 'online',
          lastHeartbeat: new Date(),
          agentSecret: secret,
          tlsStatus: 'verified',
        },
      });
    } else {
      if (!info?.publicAddress || info.publicAddress === '127.0.0.1' || info.publicAddress === 'localhost') throw new UnauthorizedException('Invalid enrollment request');
      node = await prisma.node.create({
        data: {
          name: (info.name || 'Node').slice(0, 80),
          privateAddress: info.publicAddress,
          hostname: reportedHostname || null,
          location: info.location,
          agentVersion: info.agentVersion,
          status: 'online',
          lastHeartbeat: new Date(),
          agentSecret: secret,
        },
      });
    }

    await prisma.enrollmentToken.update({
      where: { id: rec.id },
      data: { usedAt: new Date(), usedByNodeId: node.id },
    });

    return { nodeId: node.id, agentSecret: secret };
  }

  async summary() {
    const nodes = await prisma.node.findMany({ select: { status: true, maintenance: true, agentSecret: true, lastHeartbeat: true } });
    const counts = { total: nodes.length, online: 0, offline: 0, pending: 0, reconnecting: 0, maintenance: 0 };
    for (const n of nodes) {
      const s = effectiveStatus(n);
      if (s === 'online') counts.online++;
      else if (s === 'offline') counts.offline++;
      else if (s === 'pending') counts.pending++;
      else if (s === 'reconnecting') counts.reconnecting++;
      else if (s === 'maintenance') counts.maintenance++;
    }
    return counts;
  }

  async nodeStatus(nodeId: string) {
    const node = await prisma.node.findUnique({ where: { id: nodeId }, select: { id: true, name: true, status: true, maintenance: true, agentSecret: true, lastHeartbeat: true } });
    if (!node) throw new NotFoundException('Node not found');
    return { id: node.id, name: node.name, status: effectiveStatus(node) };
  }

  async heartbeat(nodeId: string, secret: string, data: any) {
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    if (!node || !node.agentSecret || node.agentSecret !== secret) {
      throw new UnauthorizedException('Invalid node credentials');
    }
    const m = data ?? {};
    const num = (v: any) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    await prisma.node.update({
      where: { id: nodeId },
      data: {
        status: node.maintenance ? 'maintenance' : 'online',
        lastHeartbeat: new Date(),
        agentVersion: m.agentVersion ?? node.agentVersion,
        tlsStatus: 'verified',
      },
    });
    await prisma.nodeMetric.create({
      data: {
        nodeId,
        cpuPercent: num(m.cpuPercent),
        ramUsedMb: Math.round(num(m.ramUsedMb)),
        ramTotalMb: Math.round(num(m.ramTotalMb)),
        diskUsedGb: num(m.diskUsedGb),
        diskTotalGb: num(m.diskTotalGb),
        networkRx: BigInt(Math.round(num(m.networkRx))),
        networkTx: BigInt(Math.round(num(m.networkTx))),
      },
    });
    // Keep only two days of node samples to bound growth.
    if (Math.random() < 0.05) {
      const cutoff = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      await prisma.nodeMetric.deleteMany({ where: { nodeId, recordedAt: { lt: cutoff } } }).catch(() => {});
    }
    return { ok: true };
  }
}
