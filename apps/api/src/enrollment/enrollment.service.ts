import { Injectable, UnauthorizedException, BadRequestException, NotFoundException } from '@nestjs/common';
import { prisma } from '../prisma';
import * as crypto from 'crypto';

@Injectable()
export class EnrollmentService {
  async createToken(createdBy: string, expiresInMinutes = 60, nodeId?: string) {
    const raw = crypto.randomBytes(32).toString('hex');
    const hash = crypto.createHash('sha256').update(raw).digest('hex');
    const rec = await prisma.enrollmentToken.create({
      data: {
        tokenHash: hash,
        createdBy,
        expiresAt: new Date(Date.now() + expiresInMinutes * 60 * 1000),
      },
    });
    return { id: rec.id, token: raw, expiresAt: rec.expiresAt, nodeId };
  }

  async complete(rawToken: string, info: { name: string; publicAddress: string; location?: string; agentVersion?: string }) {
    const hash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const rec = await prisma.enrollmentToken.findFirst({ where: { tokenHash: hash } });
    if (!rec) throw new UnauthorizedException('Invalid enrollment token');
    if (rec.usedAt) throw new UnauthorizedException('Token already used');
    if (rec.expiresAt < new Date()) throw new UnauthorizedException('Token expired');

    const secret = crypto.randomBytes(32).toString('hex');
    const node = await prisma.node.create({
      data: {
        name: info.name,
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

  async heartbeat(nodeId: string, secret: string, data: { cpuPercent: number; ramUsedMb: number; ramTotalMb: number; diskUsedGb: number; diskTotalGb: number; networkRx: number; networkTx: number; agentVersion?: string }) {
    const node = await prisma.node.findUnique({ where: { id: nodeId } });
    if (!node || !node.agentSecret || node.agentSecret !== secret) {
      throw new UnauthorizedException('Invalid node credentials');
    }
    await prisma.node.update({
      where: { id: nodeId },
      data: { status: 'online', lastHeartbeat: new Date(), agentVersion: data.agentVersion ?? node.agentVersion },
    });
    await prisma.nodeMetric.create({
      data: {
        nodeId,
        cpuPercent: data.cpuPercent,
        ramUsedMb: data.ramUsedMb,
        ramTotalMb: data.ramTotalMb,
        diskUsedGb: data.diskUsedGb,
        diskTotalGb: data.diskTotalGb,
        networkRx: BigInt(data.networkRx),
        networkTx: BigInt(data.networkTx),
      },
    });
    return { ok: true };
  }
}
