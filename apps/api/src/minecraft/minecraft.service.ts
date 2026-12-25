import { BadRequestException, Injectable } from '@nestjs/common';

type CacheEntry = { at: number; versions: string[] };

@Injectable()
export class MinecraftService {
  private cache = new Map<string, CacheEntry>();

  software() {
    return [
      { id: 'paper', name: 'Paper', description: 'High-performance Spigot fork with plugin support' },
      { id: 'purpur', name: 'Purpur', description: 'Paper fork with extra gameplay configuration' },
      { id: 'fabric', name: 'Fabric', description: 'Lightweight mod loader' },
      { id: 'forge', name: 'Forge', description: 'Classic modding platform' },
      { id: 'vanilla', name: 'Vanilla', description: 'Official Minecraft server' },
      { id: 'spigot', name: 'Spigot', description: 'Modified Bukkit server' },
      { id: 'velocity', name: 'Velocity', description: 'Modern proxy' },
      { id: 'waterfall', name: 'Waterfall', description: 'BungeeCord fork' },
    ];
  }

  javaVersions() {
    return [
      { id: '8', name: 'Java 8', lts: false },
      { id: '11', name: 'Java 11', lts: true },
      { id: '17', name: 'Java 17', lts: true },
      { id: '21', name: 'Java 21', lts: true },
    ];
  }

  minJavaForMinecraftVersion(version: string): number {
    const parts = String(version ?? '').trim().split('.');
    const major = Number(parts[0]) || 1;
    const minor = Number(parts[1]) || 0;
    const patch = Number(parts[2]) || 0;
    if (major > 1) return 21;
    if (minor >= 21) return 21;
    if (minor === 20 && patch >= 5) return 21;
    if (minor >= 17) return 17;
    return 8;
  }

  compatibleJavaVersions(software: string, version: string): { id: string; name: string; lts: boolean }[] {
    const min = this.minJavaForMinecraftVersion(version);
    const normalizedSoftware = String(software ?? '').toLowerCase();
    const required = normalizedSoftware.includes('velocity') || normalizedSoftware.includes('waterfall') ? Math.max(min, 17) : min;
    return this.javaVersions().filter((java) => Number(java.id) >= required);
  }

  private sortVersions(list: string[]): string[] {
    const unique = [...new Set(list.filter((v) => /^\d+\.\d+(\.\d+)?$/.test(v)))];
    return unique.sort((a, b) => {
      const pa = a.split('.').map(Number);
      const pb = b.split('.').map(Number);
      for (let i = 0; i < 3; i += 1) {
        const diff = (pb[i] ?? 0) - (pa[i] ?? 0);
        if (diff !== 0) return diff;
      }
      return 0;
    });
  }

  private async fetchJson(url: string, timeoutMs = 7000): Promise<any> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': 'SILENTPANEL/1.0' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  private async loadVersions(software: string): Promise<string[]> {
    switch (software) {
      case 'paper': {
        const data = await this.fetchJson('https://fill.papermc.io/v3/projects/paper');
        const all: string[] = [];
        for (const list of Object.values(data?.versions ?? {})) {
          if (Array.isArray(list)) all.push(...list.map(String));
        }
        return this.sortVersions(all);
      }
      case 'purpur': {
        const data = await this.fetchJson('https://api.purpurmc.org/v2/purpur');
        return this.sortVersions(data?.versions ?? []);
      }
      case 'fabric': {
        const data = await this.fetchJson('https://meta.fabricmc.net/v2/versions/game');
        return this.sortVersions((data ?? []).filter((v: any) => v?.stable).map((v: any) => v.version));
      }
      case 'forge': {
        const data = await this.fetchJson('https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json');
        const promos = data?.promos ?? {};
        const versions: string[] = [];
        for (const key of Object.keys(promos)) {
          const mc = key.replace(/-(recommended|latest)$/, '');
          if (mc) versions.push(mc);
        }
        return this.sortVersions(versions);
      }
      case 'vanilla': {
        const data = await this.fetchJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
        return this.sortVersions((data?.versions ?? []).filter((v: any) => v?.type === 'release').map((v: any) => v.id));
      }
      case 'spigot':
        return this.loadVersions('paper');
      default:
        throw new BadRequestException('Unsupported software provider');
    }
  }

  async versions(software?: string) {
    const id = String(software ?? '').toLowerCase();
    if (!id) return [];
    const cached = this.cache.get(id);
    if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.versions;
    try {
      const versions = await this.loadVersions(id);
      if (versions.length === 0) throw new Error('No versions returned');
      this.cache.set(id, { at: Date.now(), versions });
      return versions;
    } catch (e: any) {
      if (e instanceof BadRequestException) throw e;
      if (cached) return cached.versions;
      throw new BadRequestException(`Could not load ${id} versions from its provider: ${e?.message ?? 'unavailable'}`);
    }
  }
}
