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
}