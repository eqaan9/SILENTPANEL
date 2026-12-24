import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { prisma } from '../prisma';
import * as dns from 'dns/promises';

@Injectable()
export class DomainsService {
  private admin(role?: string) { return role === 'owner' || role === 'administrator'; }

  async list(userId: string, role?: string) {
    if (this.admin(role)) return prisma.domain.findMany({ include: { dnsRecords: true }, orderBy: { createdAt: 'desc' } });
    return prisma.domain.findMany({ where: { userId }, include: { dnsRecords: true }, orderBy: { createdAt: 'desc' } });
  }

  async create(userId: string, data: { hostname: string; type?: 'panel' | 'game' | 'node' }) {
    try {
      return await prisma.domain.create({ data: { userId, hostname: data.hostname, type: (data.type as any) ?? 'game' }, include: { dnsRecords: true } });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new BadRequestException('Domain already exists');
      throw e;
    }
  }

  private async owned(id: string, userId: string, role?: string) {
    const d = await prisma.domain.findUnique({ where: { id }, include: { dnsRecords: true } });
    if (!d) throw new NotFoundException('Domain not found');
    if (!this.admin(role) && d.userId !== userId) throw new ForbiddenException('Not allowed');
    return d;
  }

  async get(id: string, userId: string, role?: string) {
    return this.owned(id, userId, role);
  }

  async update(id: string, userId: string, role: string | undefined, data: { type?: 'panel' | 'game' | 'node' }) {
    await this.owned(id, userId, role);
    return prisma.domain.update({ where: { id }, data: { ...(data.type ? { type: data.type as any } : {}) }, include: { dnsRecords: true } });
  }

  async remove(id: string, userId: string, role?: string) {
    await this.owned(id, userId, role);
    await prisma.dnsRecord.deleteMany({ where: { domainId: id } });
    return prisma.domain.delete({ where: { id } });
  }

  async addDnsRecord(id: string, userId: string, role: string | undefined, data: { type: string; name: string; value: string; ttl?: number }) {
    await this.owned(id, userId, role);
    const type = String(data.type ?? '').toUpperCase();
    if (!['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'SRV'].includes(type)) throw new BadRequestException('Unsupported DNS record type');
    if (!data.name || !data.value) throw new BadRequestException('Record name and value are required');
    return prisma.dnsRecord.create({ data: { domainId: id, type, name: data.name, value: data.value, ttl: Math.max(30, Number(data.ttl) || 300) } });
  }

  async deleteDnsRecord(id: string, recordId: string, userId: string, role?: string) {
    await this.owned(id, userId, role);
    await prisma.dnsRecord.deleteMany({ where: { id: recordId, domainId: id } });
    return { ok: true };
  }

  async dnsCheck(id: string, userId: string, role?: string) {
    const d = await this.owned(id, userId, role);
    const hostname = d.hostname;
    const result: any = { hostname, resolved: false, addresses: [] as string[] };
    try {
      const addrs = await dns.resolve4(hostname).catch(() => [] as string[]);
      const addrs6 = await dns.resolve6(hostname).catch(() => [] as string[]);
      result.addresses = [...addrs, ...addrs6];
      result.resolved = result.addresses.length > 0;
    } catch {
      result.resolved = false;
    }
    if (result.resolved) {
      await prisma.domain.update({ where: { id }, data: { verified: true } });
    }
    return result;
  }

  async verify(id: string, userId: string, role?: string) {
    const d = await this.owned(id, userId, role);
    // Basic verification: hostname resolves via DNS.
    const check = await this.dnsCheck(id, userId, role);
    return { domain: d.hostname, verified: check.resolved, addresses: check.addresses };
  }
}