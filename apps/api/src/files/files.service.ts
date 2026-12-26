import { Injectable, NotFoundException, ForbiddenException, BadRequestException, ConflictException } from '@nestjs/common';
import { prisma } from '../prisma';
import { AgentClientService } from '../agent/agent-client.service';

function sanitize(p: string): string {
  const v = (p ?? '').trim();
  if (!v) return '/';
  if (v.includes('\u0000') || v.includes('..')) throw new BadRequestException('invalid path');
  return v.startsWith('/') ? v : `/${v}`;
}

@Injectable()
export class FilesService {
  constructor(private readonly agent: AgentClientService) {}

  private async server(serverId: string, userId?: string, isAdmin?: boolean) {
    const s = await prisma.server.findUnique({ where: { id: serverId } });
    if (!s) throw new NotFoundException('Server not found');
    if (!isAdmin && userId && s.ownerId !== userId) {
      const sub = await prisma.serverSubuser.findUnique({ where: { serverId_userId: { serverId, userId } } });
      if (!sub || (!sub.permissions.includes('files') && !sub.permissions.includes('*') && !sub.permissions.includes('control'))) throw new ForbiddenException('Not allowed');
    }
    return s;
  }

  async list(serverId: string, path: string, userId?: string, isAdmin?: boolean) {
    const s = await this.server(serverId, userId, isAdmin);
    return this.agent.fileList(s.nodeId, serverId, sanitize(path || '/'));
  }

  async read(serverId: string, path: string, userId?: string, isAdmin?: boolean) {
    const s = await this.server(serverId, userId, isAdmin);
    const p = sanitize(path);
    if (p === '/') throw new BadRequestException('invalid path');
    return this.agent.fileRead(s.nodeId, serverId, p);
  }

  async write(serverId: string, path: string, content: string, userId?: string, isAdmin?: boolean) {
    const s = await this.server(serverId, userId, isAdmin);
    const p = sanitize(path);
    if (p === '/') throw new BadRequestException('invalid path');
    if (Buffer.byteLength(content, 'utf8') > 5 * 1024 * 1024) throw new BadRequestException('content too large');
    return this.agent.fileWrite(s.nodeId, serverId, p, content);
  }

  async upload(serverId: string, path: string, buffer: Buffer, userId?: string, isAdmin?: boolean) {
    const s = await this.server(serverId, userId, isAdmin);
    const p = sanitize(path);
    if (p === '/') throw new BadRequestException('invalid path');
    if (buffer.length > 100 * 1024 * 1024) throw new BadRequestException('file too large (max 100 MB per request)');
    return this.agent.fileWrite(s.nodeId, serverId, p, '', buffer.toString('base64'));
  }

  private uploadTempDir(uploadId: string) {
    return `/.silentpanel-uploads/${uploadId}`;
  }

  async uploadChunk(serverId: string, targetPath: string, chunk: Buffer, uploadId: string, index: number, userId?: string, isAdmin?: boolean) {
    const s = await this.server(serverId, userId, isAdmin);
    if (!uploadId || !/^[a-zA-Z0-9_-]{6,64}$/.test(uploadId)) throw new BadRequestException('invalid upload id');
    if (!Number.isInteger(index) || index < 0) throw new BadRequestException('invalid chunk index');
    const partPath = `${this.uploadTempDir(uploadId)}/${index}.part`;
    return this.agent.fileAppend(s.nodeId, serverId, partPath, chunk.toString('base64'));
  }

  async completeUpload(serverId: string, targetPath: string, uploadId: string, userId?: string, isAdmin?: boolean, overwrite = false) {
    const s = await this.server(serverId, userId, isAdmin);
    const p = sanitize(targetPath);
    if (p === '/') throw new BadRequestException('invalid path');
    if (!uploadId || !/^[a-zA-Z0-9_-]{6,64}$/.test(uploadId)) throw new BadRequestException('invalid upload id');
    if (!overwrite) {
      const idx = p.lastIndexOf('/');
      const parent = idx <= 0 ? '/' : p.slice(0, idx);
      const name = p.slice(idx + 1);
      try {
        const list: any = await this.agent.fileList(s.nodeId, serverId, parent);
        const exists = Array.isArray(list) && list.some((e: any) => String(e?.name) === name && !e?.isDir);
        if (exists) throw new ConflictException('File already exists');
      } catch (e: any) {
        if (e instanceof ConflictException) throw e;
        // If the directory cannot be listed yet, continue with the merge.
      }
    }
    await this.agent.fileMerge(s.nodeId, serverId, uploadId, p);
    return { ok: true, path: p };
  }

  async cancelUpload(serverId: string, uploadId: string, userId?: string, isAdmin?: boolean) {
    const s = await this.server(serverId, userId, isAdmin);
    if (!uploadId || !/^[a-zA-Z0-9_-]{6,64}$/.test(uploadId)) throw new BadRequestException('invalid upload id');
    return this.agent.fileUploadCleanup(s.nodeId, serverId, uploadId);
  }

  async remove(serverId: string, path: string, userId?: string, isAdmin?: boolean) {
    const s = await this.server(serverId, userId, isAdmin);
    const p = sanitize(path);
    if (p === '/' || p === '') throw new BadRequestException('invalid path');
    return this.agent.fileDelete(s.nodeId, serverId, p);
  }

  async mkdir(serverId: string, path: string, userId?: string, isAdmin?: boolean) {
    const s = await this.server(serverId, userId, isAdmin);
    return this.agent.fileMkdir(s.nodeId, serverId, sanitize(path));
  }

  async rename(serverId: string, from: string, to: string, userId?: string, isAdmin?: boolean) {
    const s = await this.server(serverId, userId, isAdmin);
    const f = sanitize(from);
    const t = sanitize(to);
    if (f === '/' || t === '/') throw new BadRequestException('invalid path');
    return this.agent.fileRename(s.nodeId, serverId, f, t);
  }

  async download(serverId: string, path: string, userId?: string, isAdmin?: boolean) {
    const s = await this.server(serverId, userId, isAdmin);
    const p = sanitize(path);
    if (p === '/') throw new BadRequestException('invalid path');
    return this.agent.fileDownload(s.nodeId, serverId, p);
  }
}