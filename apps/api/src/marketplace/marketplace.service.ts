import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { prisma } from '../prisma';
import { IntegrationsService } from '../integrations/integrations.service';
import { AgentClientService } from '../agent/agent-client.service';

const MODRINTH = 'https://api.modrinth.com/v2';
const CF_BASE = 'https://api.curseforge.com/v1';
const MC_GAME_ID = 432;

@Injectable()
export class MarketplaceService {
  constructor(private readonly integrations: IntegrationsService, private readonly agent: AgentClientService) {}

  private async cfKey(userId?: string): Promise<string> {
    if (process.env.CURSEFORGE_API_KEY) return process.env.CURSEFORGE_API_KEY;
    if (userId) {
      const rec = await this.integrations.get(userId, 'curseforge');
      if (rec?.encryptedData) return rec.encryptedData;
    }
    throw new BadRequestException('CurseForge API key not configured');
  }

  async search(provider: string, params: { query?: string; gameVersion?: string; loader?: string; type?: string; limit?: number; userId?: string }) {
    const q = params.query ?? '';
    const limit = Math.min(params.limit ?? 20, 50);
    const type = params.type === 'mod' ? 'mod' : 'plugin';
    if (provider === 'modrinth') {
      const pluginLoaders = ['paper', 'spigot', 'purpur', 'bukkit', 'folia'];
      const modLoaders = ['fabric', 'forge', 'neoforge', 'quilt'];
      const allowed = type === 'plugin' ? pluginLoaders : modLoaders;
      const loader = params.loader && allowed.includes(params.loader) ? params.loader : null;
      const facets: string[][] = [];
      facets.push(loader ? [`categories:${loader}`] : allowed.map((l) => `categories:${l}`));
      if (params.gameVersion) facets.push([`versions:${params.gameVersion}`]);
      const url = `${MODRINTH}/search?query=${encodeURIComponent(q)}&limit=${limit}&index=downloads&facets=${encodeURIComponent(JSON.stringify(facets))}`;
      const res = await fetch(url);
      if (!res.ok) throw new BadRequestException('Modrinth search is unavailable right now');
      const data: any = await res.json();
      return (data?.hits ?? []).map((h: any) => ({
        provider: 'modrinth',
        id: h.project_id,
        slug: h.slug,
        title: h.title,
        description: h.description,
        author: h.author,
        downloads: h.downloads,
        iconUrl: h.icon_url,
        categories: h.categories ?? [],
        versions: h.versions ?? [],
      }));
    }
    if (provider === 'curseforge') {
      const key = await this.cfKey(params.userId);
      const qs = new URLSearchParams({
        gameId: String(MC_GAME_ID),
        searchFilter: q,
        pageSize: String(limit),
        classId: type === 'plugin' ? '5' : '6',
        sortField: '2',
        sortOrder: 'desc',
      });
      if (params.gameVersion) qs.set('gameVersion', params.gameVersion);
      const url = `${CF_BASE}/mods/search?${qs.toString()}`;
      const res = await fetch(url, { headers: { 'x-api-key': key } });
      if (!res.ok) throw new BadRequestException('CurseForge search failed. Check the CurseForge API key.');
      const data: any = await res.json();
      return (data?.data ?? []).map((m: any) => ({
        provider: 'curseforge',
        id: String(m.id),
        slug: m.slug,
        title: m.name,
        description: m.summary,
        downloads: m.downloadCount,
        iconUrl: m.logo?.thumbnailUrl,
        categories: m.categories?.map((c: any) => c.name) ?? [],
        versions: m.latestFilesIndexes?.map((f: any) => f.gameVersion).filter(Boolean) ?? [],
      }));
    }
    throw new BadRequestException('Unknown provider');
  }

  async getProject(provider: string, id: string, userId?: string) {
    if (provider === 'modrinth') {
      const res = await fetch(`${MODRINTH}/project/${id}`);
      if (!res.ok) throw new NotFoundException('Project not found');
      return res.json();
    }
    if (provider === 'curseforge') {
      const key = await this.cfKey(userId);
      const res = await fetch(`${CF_BASE}/mods/${id}`, { headers: { 'x-api-key': key } });
      if (!res.ok) throw new NotFoundException('Project not found');
      const data: any = await res.json();
      return data?.data;
    }
    throw new BadRequestException('Unknown provider');
  }

  async versions(provider: string, id: string, params: { gameVersion?: string; loader?: string } = {}, userId?: string) {
    if (provider === 'modrinth') {
      let url = `${MODRINTH}/project/${id}/version`;
      const qs: string[] = [];
      if (params.gameVersion) qs.push(`game_versions=${JSON.stringify([params.gameVersion])}`);
      if (params.loader) qs.push(`loaders=${JSON.stringify([params.loader])}`);
      if (qs.length) url += `?${qs.join('&')}`;
      const res = await fetch(url);
      if (!res.ok) throw new NotFoundException('Versions not found');
      const data: any = await res.json();
      return (data ?? []).map((v: any) => ({
        id: v.id,
        name: v.name,
        versionNumber: v.version_number,
        gameVersions: v.game_versions,
        loaders: v.loaders,
        downloadUrl: v.files?.[0]?.url,
        filename: v.files?.[0]?.filename,
      }));
    }
    if (provider === 'curseforge') {
      const key = await this.cfKey(userId);
      const res = await fetch(`${CF_BASE}/mods/${id}/files`, { headers: { 'x-api-key': key } });
      if (!res.ok) throw new NotFoundException('Files not found');
      const data: any = await res.json();
      let files = data?.data ?? [];
      if (params.gameVersion) files = files.filter((f: any) => (f.gameVersions ?? []).includes(params.gameVersion));
      return files.map((f: any) => ({
        id: String(f.id),
        name: f.displayName,
        gameVersions: f.gameVersions,
        downloadUrl: f.downloadUrl,
        filename: f.fileName,
      }));
    }
    throw new BadRequestException('Unknown provider');
  }

  private async server(serverId: string, userId?: string, isAdmin?: boolean) {
    const s = await prisma.server.findUnique({ where: { id: serverId } });
    if (!s) throw new NotFoundException('Server not found');
    if (!isAdmin && userId && s.ownerId !== userId) throw new ForbiddenException('Not allowed');
    return s;
  }

  private sanitizeId(v: string): string {
    if (!/^[A-Za-z0-9_-]+$/.test(v)) throw new BadRequestException('Invalid id');
    return v;
  }

  private sanitizeFilename(name: string): string {
    const base = (name || '').split(/[\\/]/).pop() || 'download.jar';
    const cleaned = base.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120);
    if (!cleaned || cleaned === '.' || cleaned === '..') return 'download.jar';
    return cleaned;
  }

  async install(serverId: string, userId: string, isAdmin: boolean, body: { provider: string; projectId: string; versionId?: string; type: 'plugin' | 'mod'; gameVersion?: string; loader?: string }) {
    if (body.provider !== 'modrinth' && body.provider !== 'curseforge') throw new BadRequestException('Unknown provider');
    const projectId = this.sanitizeId(body.projectId);
    let versionId = body.versionId ? this.sanitizeId(body.versionId) : undefined;
    const s = await this.server(serverId, userId, isAdmin);
    const type = body.type === 'plugin' ? 'plugin' : 'mod';
    // resolve version
    let downloadUrl: string | undefined;
    let filename: string | undefined;
    if (!versionId) {
      let vs;
      try {
        vs = await this.versions(body.provider, projectId, { gameVersion: body.gameVersion, loader: body.loader }, userId);
      } catch {
        throw new BadRequestException('Project or version not found');
      }
      if (!vs.length) throw new BadRequestException('No compatible version found');
      versionId = vs[0].id;
      downloadUrl = vs[0].downloadUrl;
      filename = vs[0].filename;
    } else {
      let vs;
      try {
        vs = await this.versions(body.provider, projectId, {}, userId);
      } catch {
        throw new BadRequestException('Project or version not found');
      }
      const v = vs.find((x: any) => String(x.id) === String(versionId));
      if (!v) throw new BadRequestException('Version not found');
      if (v) { downloadUrl = v.downloadUrl; filename = v.filename; }
    }
    if (!downloadUrl || !/^https:\/\//i.test(downloadUrl)) throw new BadRequestException('No download URL available');
    filename = this.sanitizeFilename(filename || 'download.jar');

    // download file
    const res = await fetch(downloadUrl);
    if (!res.ok) throw new BadRequestException('Failed to download file');
    const buf = Buffer.from(await res.arrayBuffer());
    const MAX = 5 * 1024 * 1024;
    if (buf.length === 0 || buf.length > MAX) throw new BadRequestException('File size not allowed');
    const b64 = buf.toString('base64');

    const dir = type === 'plugin' ? '/plugins' : '/mods';
    await this.agent.fileMkdir(s.nodeId, serverId, dir).catch(() => {});
    const filePath = `${dir}/${filename}`;
    try {
      await this.agent.fileWrite(s.nodeId, serverId, filePath, '', b64);
    } catch (e: any) {
      throw new BadRequestException(e?.message || 'Failed to write file to server');
    }

    // record
    if (type === 'plugin') {
      return prisma.installedPlugin.create({
        data: { serverId, provider: body.provider, projectId, versionId: String(versionId), name: filename || projectId },
      });
    }
    return prisma.installedMod.create({
              data: { serverId, provider: body.provider, projectId, versionId: String(versionId), name: filename || projectId },
    });
  }

  async installedPlugins(serverId: string, userId?: string, isAdmin?: boolean) {
    await this.server(serverId, userId, isAdmin);
    return prisma.installedPlugin.findMany({ where: { serverId }, orderBy: { installedAt: 'desc' } });
  }

  async installedMods(serverId: string, userId?: string, isAdmin?: boolean) {
    await this.server(serverId, userId, isAdmin);
    return prisma.installedMod.findMany({ where: { serverId }, orderBy: { installedAt: 'desc' } });
  }

  async uninstall(serverId: string, kind: 'plugin' | 'mod', recordId: string, userId: string, isAdmin: boolean) {
    const s = await this.server(serverId, userId, isAdmin);
    const rec: any = kind === 'plugin'
      ? await prisma.installedPlugin.findUnique({ where: { id: recordId } })
      : await prisma.installedMod.findUnique({ where: { id: recordId } });
    if (!rec || rec.serverId !== serverId) throw new NotFoundException('Installed item not found');
    const dir = kind === 'plugin' ? '/plugins' : '/mods';
    if (rec.name && /^[A-Za-z0-9._-]+$/.test(rec.name)) {
      try {
        if (!s.containerId) throw new Error('Server container is not created yet');
        await this.agent.fileDelete(s.nodeId, serverId, `${dir}/${rec.name}`);
      } catch (e: any) {
        throw new BadRequestException(`Could not delete the file from the server: ${e?.message ?? e}`);
      }
    }
    if (kind === 'plugin') await prisma.installedPlugin.delete({ where: { id: recordId } });
    else await prisma.installedMod.delete({ where: { id: recordId } });
    return { ok: true };
  }
}