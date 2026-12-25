import { Injectable, BadRequestException } from '@nestjs/common';
import { IntegrationsService } from './integrations.service';

const CF_BASE = 'https://api.cloudflare.com/client/v4';

@Injectable()
export class CloudflareService {
  constructor(private readonly integrations: IntegrationsService) {}

  async getToken(userId: string): Promise<string> {
    const rec = await this.integrations.get(userId, 'cloudflare');
    if (!rec?.encryptedData) throw new BadRequestException('Cloudflare not connected');
    return rec.encryptedData;
  }

  private async cf(userId: string, path: string, init?: RequestInit) {
    const token = await this.getToken(userId);
    const res = await fetch(`${CF_BASE}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(init?.headers ?? {}),
      },
    });
    const data: any = await res.json().catch(() => ({}));
    if (!data?.success) {
      const msg = Array.isArray(data?.errors) && data.errors.length ? data.errors[0]?.message : 'Cloudflare request failed';
      throw new BadRequestException(msg);
    }
    return data;
  }

  async zones(userId: string) {
    const data = await this.cf(userId, '/zones?per_page=50');
    return data.result ?? [];
  }

  async listDns(userId: string, zoneId: string) {
    const data = await this.cf(userId, `/zones/${zoneId}/dns_records?per_page=100`);
    return data.result ?? [];
  }

  async createDns(userId: string, zoneId: string, body: { type: string; name: string; content: string; ttl?: number; proxied?: boolean }) {
    const data = await this.cf(userId, `/zones/${zoneId}/dns_records`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return data.result;
  }

  async deleteDns(userId: string, zoneId: string, recordId: string) {
    await this.cf(userId, `/zones/${zoneId}/dns_records/${recordId}`, { method: 'DELETE' });
    return { deleted: true };
  }

  async zoneForHost(userId: string, hostname: string): Promise<{ id: string; name: string } | null> {
    const zones = await this.zones(userId);
    const host = hostname.toLowerCase().replace(/\.$/, '');
    // Prefer the most specific (longest) matching zone name.
    const matches = zones
      .filter((z: any) => host === z.name || host.endsWith('.' + z.name))
      .sort((a: any, b: any) => b.name.length - a.name.length);
    return matches[0] ? { id: matches[0].id, name: matches[0].name } : null;
  }

  async ensureDnsRecord(userId: string, hostname: string, type: string, content: string, proxied = false) {
    const zone = await this.zoneForHost(userId, hostname);
    if (!zone) throw new BadRequestException('No Cloudflare zone matches this hostname. Connect the correct Cloudflare account and add the zone first.');
    const existing = (await this.listDns(userId, zone.id)).find((r: any) => r.type === type && r.name === hostname);
    if (existing) {
      return { zone, record: existing, created: false };
    }
    const record = await this.createDns(userId, zone.id, { type, name: hostname, content, ttl: 1, proxied });
    return { zone, record, created: true };
  }
}