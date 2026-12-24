import { Injectable, UnauthorizedException, NotFoundException } from '@nestjs/common';
import { prisma } from '../prisma';
import * as crypto from 'crypto';

@Injectable()
export class EnrollmentService {
  async createToken(createdBy: string, expiresInMinutes = 60, nodeId?: string) {
    const raw = crypto.randomBytes(32).toString('hex');
    const hash = crypto.createHash('sha256').update(raw).digest('hex');
    const minutes = Math.min(Math.max(Number(expiresInMinutes) || 60, 5), 1440);
    const rec = await prisma.enrollmentToken.create({
      data: {
        tokenHash: hash,
        createdBy,
        expiresAt: new Date(Date.now() + minutes * 60 * 1000),
      },
    });
    return { id: rec.id, token: raw, expiresAt: rec.expiresAt, nodeId };
  }

  async complete(rawToken: string, info: { name: string; publicAddress: string; location?: string; agentVersion?: string }) {
    if (!rawToken || !info?.publicAddress) throw new UnauthorizedException('Invalid enrollment request');
    const hash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const rec = await prisma.enrollmentToken.findFirst({ where: { tokenHash: hash } });
    if (!rec) throw new UnauthorizedException('Invalid enrollment token');
    if (rec.usedAt) throw new UnauthorizedException('Token already used');
    if (rec.expiresAt < new Date()) throw new UnauthorizedException('Token expired');

    const secret = crypto.randomBytes(32).toString('hex');
    const node = await prisma.node.create({
      data: {
        name: (info.name || 'Node').slice(0, 80),
        publicAddress: info.publicAddress,
        location: info.location,
        agentVersion: info.agentVersion,
        status: 'online',
        lastHeartbeat: new Date(),
        agentSecret: secret,
      },
    });

    await prisma.enrollmentToken.update({
      where: { id: rec.id },
      data: { usedAt: new Date(), usedByNodeId: node.id },
    });

    return { nodeId: node.id, agentSecret: secret };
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
