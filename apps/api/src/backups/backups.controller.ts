import { Controller, Get, Post, Delete, Param, Body, Req, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BackupsService } from './backups.service';

@Controller()
@UseGuards(JwtAuthGuard)
export class BackupsController {
  constructor(private readonly svc: BackupsService) {}

  private admin(req: any) { return req.user?.role === 'owner' || req.user?.role === 'administrator'; }

  @Get('servers/:id/backups')
  list(@Param('id') id: string, @Req() req: any) {
    return this.svc.list(id, req.user.sub, this.admin(req));
  }

  @Post('servers/:id/backups')
  create(@Param('id') id: string, @Req() req: any, @Body() body?: { name?: string }) {
    return this.svc.create(id, req.user.sub, this.admin(req), body?.name);
  }

  @Post('servers/:id/backups/:backupId/restore')
  restore(@Param('id') id: string, @Param('backupId') backupId: string, @Req() req: any) {
    return this.svc.restore(backupId, req.user.sub, this.admin(req));
  }

  @Get('servers/:id/backups/:backupId/download')
  async download(@Param('id') id: string, @Param('backupId') backupId: string, @Req() req: any, @Res() res: Response) {
    const { buffer, filename } = await this.svc.download(backupId, req.user.sub, this.admin(req));
    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }

  @Post('servers/:id/backups/:backupId/verify')
  verify(@Param('id') id: string, @Param('backupId') backupId: string, @Req() req: any) {
    return this.svc.verify(backupId, req.user.sub, this.admin(req));
  }

  @Delete('servers/:id/backups/:backupId')
  remove(@Param('id') id: string, @Param('backupId') backupId: string, @Req() req: any) {
    return this.svc.remove(backupId, req.user.sub, this.admin(req));
  }
}
