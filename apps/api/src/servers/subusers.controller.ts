import { Controller, Get, Post, Delete, Body, Param, Req, UseGuards, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { prisma } from '../prisma';
import { AuditService } from '../audit/audit.service';

const VALID_PERMISSIONS = ['control', 'files', 'backups', 'network', 'settings', 'console'];

@Controller('servers/:id/subusers')
@UseGuards(JwtAuthGuard)
export class SubusersController {
  constructor(private readonly audit: AuditService) {}

  private async assertOwner(id: string, user: any) {
    const server = await prisma.server.findUnique({ where: { id } });
    if (!server) throw new NotFoundException('Server not found');
    const admin = user.role === 'owner' || user.role === 'administrator';
    if (!admin && server.ownerId !== user.sub) throw new ForbiddenException('Only the server owner can manage subusers');
    return server;
  }

  @Get()
  async list(@Param('id') id: string, @Req() req: any) {
    await this.assertOwner(id, req.user);
    const subs = await prisma.serverSubuser.findMany({ where: { serverId: id }, orderBy: { createdAt: 'desc' } });
    const users = await prisma.user.findMany({ where: { id: { in: subs.map((s) => s.userId) } }, select: { id: true, username: true, email: true } });
    return subs.map((s) => ({ ...s, user: users.find((u) => u.id === s.userId) ?? null }));
  }

  @Post()
  async add(@Param('id') id: string, @Req() req: any, @Body() body: { email?: string; userId?: string; permissions?: string[] }) {
    await this.assertOwner(id, req.user);
    const target = body.userId
      ? await prisma.user.findUnique({ where: { id: body.userId } })
      : await prisma.user.findUnique({ where: { email: (body.email ?? '').toLowerCase() } });
    if (!target) throw new BadRequestException('User not found');
    const perms = (body.permissions ?? ['control', 'console', 'files', 'backups']).filter((p) => VALID_PERMISSIONS.includes(p));
    const sub = await prisma.serverSubuser.upsert({
      where: { serverId_userId: { serverId: id, userId: target.id } },
      update: { permissions: perms },
      create: { serverId: id, userId: target.id, permissions: perms },
    });
    await this.audit.log({ userId: req.user.sub, action: 'server.subuser.add', resource: 'server', resourceId: id, metadata: { userId: target.id } }).catch(() => {});
    return sub;
  }

  @Delete(':userId')
  async remove(@Param('id') id: string, @Param('userId') userId: string, @Req() req: any) {
    await this.assertOwner(id, req.user);
    await prisma.serverSubuser.deleteMany({ where: { serverId: id, userId } });
    return { ok: true };
  }
}
