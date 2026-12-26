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

  private async cfRaw(token: string, path: string, init?: RequestInit) {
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
      const msg = Array.isArray(data?.errors) && data.errors.length
        ? data.errors.map((e: any) => e?.message || 'Invalid Cloudflare token').join('; ')
        : `Cloudflare request failed (${res.status})`;
      throw new BadRequestException(msg);
    }
    return data;
  }

  private async cf(userId: string, path: string, init?: RequestInit) {
    const token = await this.getToken(userId);
    return this.cfRaw(token, path, init);
  }

  // Validate a token before storing it. Never include the token in errors.
  async verifyToken(apiToken: string) {
    const token = String(apiToken ?? '').trim();
    if (!token || token.length < 8 || /\s/.test(token)) throw new BadRequestException('Paste a valid Cloudflare API token.');
    const data = await this.cfRaw(token, '/user/tokens/verify');
    return data.result ?? { status: 'active' };
  }

  async zonesWithToken(apiToken: string) {
    const data = await this.cfRaw(apiToken, '/zones?per_page=50');
    return data.result ?? [];
  }

  async zones(userId: string) {
    const data = await this.cf(userId, '/zones?per_page=50');
    return data.result ?? [];
  }

  async listDns(userId: string, zoneId: string) {
    const data = await this.cf(userId, `/zones/${zoneId}/dns_records?per_page=100`);
    return data.result ?? [];
  }

  async createDns(userId: string, zoneId: string, body: any) {
    const data = await this.cf(userId, `/zones/${zoneId}/dns_records`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return data.result;
  }

  async updateDns(userId: string, zoneId: string, recordId: string, body: any) {
    const data = await this.cf(userId, `/zones/${zoneId}/dns_records/${recordId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    return data.result;
  }

  async deleteDns(userId: string, zoneId: string, recordId: string) {
    await this.cf(userId, `/zones/${zoneId}/dns_records/${recordId}`, { method: 'DELETE' });
    return { deleted: true };
  }

  async zoneForHost(userId: string, hostname: string): Promise<{ id: string; name: string; status?: string } | null> {
    const zones = await this.zones(userId);
    const host = hostname.toLowerCase().replace(/\.$/, '');
    // Prefer the most specific (longest) matching zone name.
    const matches = zones
      .filter((z: any) => host === z.name || host.endsWith('.' + z.name))
      .sort((a: any, b: any) => b.name.length - a.name.length);
    return matches[0] ? { id: matches[0].id, name: matches[0].name, status: matches[0].status } : null;
  }

  // Create or update a record for the exact hostname/type. Other records are untouched.
  async upsertDnsRecord(userId: string, zoneId: string, body: { type: string; name: string; content?: string; ttl?: number; proxied?: boolean; data?: any }) {
    const records = await this.listDns(userId, zoneId);
    const existing = records.find((r: any) => r.type === body.type && r.name === body.name);
    if (existing) {
      const updated = await this.updateDns(userId, zoneId, existing.id, body);
      return { record: updated, created: false };
    }
    const record = await this.createDns(userId, zoneId, body);
    return { record, created: true };
  }

  async ensureDnsRecord(userId: string, hostname: string, type: string, content: string, proxied = false) {
    const zone = await this.zoneForHost(userId, hostname);
    if (!zone) throw new BadRequestException('No Cloudflare zone matches this hostname. Connect the correct Cloudflare account and add the zone first.');
    const result = await this.upsertDnsRecord(userId, zone.id, { type, name: hostname, content, ttl: 1, proxied });
    return { zone, ...result };
  }
}
