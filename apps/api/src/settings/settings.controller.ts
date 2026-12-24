import { Controller, Get, Patch, Body, UseGuards, Put } from '@nestjs/common';
import { SettingsService } from './settings.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminGuard } from '../auth/admin.guard';
import { AuditService } from '../audit/audit.service';
import { Req } from '@nestjs/common';

@Controller()
export class SettingsController {
  constructor(private readonly settings: SettingsService, private readonly audit: AuditService) {}

  @Get('settings/public')
  publicSettings() {
    return this.settings.publicSettings();
  }

  @Get('admin/settings')
  @UseGuards(JwtAuthGuard, AdminGuard)
  getAll() {
    return this.settings.getAll();
  }

  @Put('admin/settings')
  @UseGuards(JwtAuthGuard, AdminGuard)
  async updateAll(@Req() req: any, @Body() body: Record<string, any>) {
    const res = await this.settings.updateMany(body);
    await this.audit.log({ userId: req.user.sub, action: 'settings.update', resource: 'system', metadata: { keys: Object.keys(body ?? {}) } }).catch(() => {});
    return res;
  }

  @Patch('admin/settings')
  @UseGuards(JwtAuthGuard, AdminGuard)
  update(@Req() req: any, @Body() body: { key: string; value: any }) {
    return this.settings.set(body.key, body.value);
  }

  @Get('users/me/permissions')
  @UseGuards(JwtAuthGuard)
  async permissions(@Req() req: any) {
    const role = await (await import('../prisma')).prisma.role.findUnique({ where: { name: req.user.role }, include: { permissions: true } });
    const permissions = (role?.permissions ?? []).map((p) => (p.action === '*' ? '*' : `${p.action}.${p.resource}`));
    return { role: req.user.role, permissions: req.user.role === 'owner' || req.user.role === 'administrator' ? ['*'] : permissions };
  }
}
