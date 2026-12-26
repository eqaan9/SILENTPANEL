import { BadRequestException, Injectable } from '@nestjs/common';

type CacheEntry = { at: number; versions: string[] };

export const JAVA_RUNTIMES = [
  { id: '8', name: 'Java 8', lts: false },
  { id: '11', name: 'Java 11', lts: true },
  { id: '17', name: 'Java 17', lts: true },
  { id: '21', name: 'Java 21', lts: true },
  { id: '25', name: 'Java 25', lts: true },
] as const;

export const SUPPORTED_SOFTWARE = ['vanilla', 'paper', 'purpur', 'fabric', 'forge', 'neoforge', 'spigot', 'velocity', 'waterfall'] as const;

@Injectable()
export class MinecraftService {
  private cache = new Map<string, CacheEntry>();

  software() {
    return [
      { id: 'paper', name: 'Paper', description: 'High-performance Spigot fork with plugin support' },
      { id: 'purpur', name: 'Purpur', description: 'Paper fork with extra gameplay configuration' },
      { id: 'fabric', name: 'Fabric', description: 'Lightweight mod loader' },
      { id: 'forge', name: 'Forge', description: 'Classic modding platform' },
      { id: 'neoforge', name: 'NeoForge', description: 'Modern Forge-compatible modding platform' },
      { id: 'vanilla', name: 'Vanilla', description: 'Official Minecraft server' },
      { id: 'spigot', name: 'Spigot', description: 'Modified Bukkit server' },
      { id: 'velocity', name: 'Velocity', description: 'Modern proxy' },
      { id: 'waterfall', name: 'Waterfall', description: 'BungeeCord fork' },
    ];
  }

  javaVersions() {
    return JAVA_RUNTIMES.map((item) => ({ ...item }));
  }

  imageForJava(javaVersion: string) {
    const v = String(javaVersion ?? '').trim();
    if (!JAVA_RUNTIMES.some((item) => item.id === v)) {
      throw new BadRequestException(`Unsupported Java runtime: ${v}`);
    }
    return `itzg/minecraft-server:java${v}`;
  }

  minJavaForMinecraftVersion(version: string): number {
    const parts = String(version ?? '').trim().split('.');
    const major = Number(parts[0]) || 1;
    const minor = Number(parts[1]) || 0;
    const patch = Number(parts[2]) || 0;
    if (major > 1) return 25;
    if (minor >= 22) return 25;
    if (minor >= 21) return 21;
    if (minor === 20 && patch >= 5) return 21;
    if (minor >= 17) return 17;
    return 8;
  }

  requiredJava(software: string, version: string): number {
    const min = this.minJavaForMinecraftVersion(version);
    const normalizedSoftware = String(software ?? '').toLowerCase();
    return normalizedSoftware.includes('velocity') || normalizedSoftware.includes('waterfall') ? Math.max(min, 17) : min;
  }

  compatibleJavaVersions(software: string, version: string): { id: string; name: string; lts: boolean }[] {
    const required = this.requiredJava(software, version);
    return this.javaVersions().filter((java) => Number(java.id) >= required);
  }

  javaRuntimes(software: string, version: string) {
    const required = this.requiredJava(software, version);
    const compatible = this.compatibleJavaVersions(software, version);
    const recommended = compatible.find((item) => Number(item.id) >= required)?.id ?? null;
    return this.javaVersions().map((java) => ({
      ...java,
      image: `itzg/minecraft-server:java${java.id}`,
      requiredJava: required,
      compatible: compatible.some((item) => item.id === java.id),
      recommended: java.id === recommended,
    }));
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
      case 'neoforge': {
        const data = await this.fetchJson('https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge');
        const versions: string[] = [];
        for (const raw of data?.versions ?? []) {
          const parts = String(raw).split('.');
          if (parts.length >= 2) versions.push(`1.${parts[0]}.${parts[1]}`);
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

  // Real build numbers from the provider where the provider publishes builds.
  async builds(software?: string, version?: string) {
    const id = String(software ?? '').toLowerCase();
    const ver = String(version ?? '').trim();
    if (!id || !ver) throw new BadRequestException('software and version are required');
    try {
      switch (id) {
        case 'paper': {
          const data = await this.fetchJson(`https://fill.papermc.io/v3/projects/paper/versions/${encodeURIComponent(ver)}/builds`);
          const list = Array.isArray(data) ? data : (data?.builds ?? []);
          return list
            .map((b: any) => ({ id: String(b?.id ?? b?.build ?? ''), channel: String(b?.channel ?? ''), downloads: b?.downloads ?? null }))
            .filter((b: any) => b.id)
            .sort((a: any, b: any) => Number(b.id) - Number(a.id));
        }
        case 'purpur': {
          const data = await this.fetchJson(`https://api.purpurmc.org/v2/purpur/${encodeURIComponent(ver)}`);
          const builds: string[] = Array.isArray(data?.builds?.all) ? data.builds.all.map(String) : [];
          return builds.reverse().map((b) => ({ id: b, channel: b === String(data?.builds?.latest ?? '') ? 'latest' : 'default' }));
        }
        case 'fabric': {
          const list = await this.fetchJson('https://meta.fabricmc.net/v2/versions/loader');
          return (Array.isArray(list) ? list : []).slice(0, 25).map((item: any) => ({
            id: String(item?.version ?? ''),
            channel: item?.stable ? 'stable' : 'snapshot',
          })).filter((b: any) => b.id);
        }
        case 'forge': {
          const data = await this.fetchJson('https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json');
          const promos = data?.promos ?? {};
          const out: { id: string; channel: string }[] = [];
          const rec = promos[`${ver}-recommended`];
          const latest = promos[`${ver}-latest`];
          if (rec) out.push({ id: `${ver}-${rec}`, channel: 'recommended' });
          if (latest && latest !== rec) out.push({ id: `${ver}-${latest}`, channel: 'latest' });
          return out;
        }
        case 'neoforge': {
          const data = await this.fetchJson('https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge');
          const parts = ver.replace(/^1\./, '').split('.');
          const prefix = `${parts[0]}.${parts[1]}.`;
          const list = (data?.versions ?? []).map(String).filter((v: string) => v.startsWith(prefix));
          return list.reverse().slice(0, 25).map((id: string) => ({ id, channel: 'default' }));
        }
        default:
          return [];
      }
    } catch (e: any) {
      throw new BadRequestException(`Could not load ${id} builds: ${e?.message ?? 'unavailable'}`);
    }
  }

  isLoaderCompatible(software: string, loader: string | undefined) {
    const sw = String(software ?? '').toLowerCase();
    const ld = String(loader ?? '').toLowerCase();
    if (!ld) return true;
    if (ld === 'paper' || ld === 'purpur' || ld === 'spigot') return ['paper', 'purpur', 'spigot'].includes(sw);
    return sw === ld;
  }
}
