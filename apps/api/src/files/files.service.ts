import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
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
    if (buffer.length > 10 * 1024 * 1024) throw new BadRequestException('file too large');
    return this.agent.fileWrite(s.nodeId, serverId, p, '', buffer.toString('base64'));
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