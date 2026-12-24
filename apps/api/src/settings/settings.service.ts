import { Injectable } from '@nestjs/common';
import { prisma } from '../prisma';

export const SETTING_DEFAULTS: Record<string, any> = {
  registrationEnabled: true,
  registrationRequireInvite: false,
  panelName: 'SILENTPANEL',
  maintenanceMode: false,
  defaultTheme: 'obsidian',
  serverDefaults: { memoryMb: 2048, cpuLimit: 2, diskMb: 20480 },
  ai: { provider: 'openai', model: '', baseUrl: '' },
  email: { host: '', port: 587, user: '', secure: false },
  cloudflare: { tunnelDomain: '' },
  storage: { backupStorage: 'local' },
};

const WRITABLE_KEYS = new Set(Object.keys(SETTING_DEFAULTS));

@Injectable()
export class SettingsService {
  async get<T = any>(key: string, fallback?: T): Promise<T> {
    const row = await prisma.systemSetting.findUnique({ where: { key } });
    if (!row) return (fallback !== undefined ? fallback : SETTING_DEFAULTS[key]) as T;
    return row.value as T;
  }

  async getAll() {
    const rows = await prisma.systemSetting.findMany();
    const out: Record<string, any> = { ...SETTING_DEFAULTS };
    for (const r of rows) out[r.key] = r.value;
    return out;
  }

  async set(key: string, value: any) {
    if (!WRITABLE_KEYS.has(key)) {
      // Unknown keys are still stored so admins can keep custom metadata, but
      // known keys are type-checked below.
      return prisma.systemSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
    }
    if (key === 'registrationEnabled' || key === 'registrationRequireInvite' || key === 'maintenanceMode') {
      value = Boolean(value);
    }
    if (key === 'panelName') value = String(value || 'SILENTPANEL').slice(0, 80);
    return prisma.systemSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
  }

  async updateMany(input: Record<string, any>) {
    const results: Record<string, any> = {};
    for (const [key, value] of Object.entries(input ?? {})) {
      const row = await this.set(key, value);
      results[key] = row.value;
    }
    return results;
  }

  async publicSettings() {
    const all = await this.getAll();
    return {
      registrationEnabled: all.registrationEnabled !== false,
      registrationRequireInvite: Boolean(all.registrationRequireInvite),
      panelName: all.panelName || 'SILENTPANEL',
      maintenanceMode: Boolean(all.maintenanceMode),
      defaultTheme: all.defaultTheme || 'obsidian',
    };
  }
}
