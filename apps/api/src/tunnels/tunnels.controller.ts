import { Controller, Get, Post, Patch, Delete, Body, Param, Req, UseGuards, Query } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminGuard } from '../auth/admin.guard';
import { TunnelsService } from './tunnels.service';
import {
  CreateTunnelDto,
  CheckTunnelDto,
  UpdateConnectionMethodDto,
  InstallPlayitAgentDto,
  ConfirmDto,
} from './dto/create-tunnel.dto';

@Controller()
@UseGuards(JwtAuthGuard)
export class TunnelsController {
  constructor(private readonly svc: TunnelsService) {}

  private ctx(req: any) {
    return {
      userId: req.user.sub as string,
      isAdmin: req.user?.role === 'owner' || req.user?.role === 'administrator',
    };
  }

  @Get('servers/:id/tunnels')
  list(@Param('id') id: string, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.list(id, c.userId, c.isAdmin);
  }

  @Get('servers/:id/network')
  network(@Param('id') id: string, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.network(id, c.userId, c.isAdmin);
  }

  @Patch('servers/:id/network')
  updateNetwork(@Param('id') id: string, @Body() body: UpdateConnectionMethodDto, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.updateConnectionMethod(id, c.userId, c.isAdmin, body.connectionMethod);
  }

  @Post('servers/:id/tunnels/check')
  check(@Param('id') id: string, @Body() body: CheckTunnelDto, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.check(id, c.userId, c.isAdmin, body);
  }

  @Post('servers/:id/tunnels')
  create(@Param('id') id: string, @Req() req: any, @Body() body: CreateTunnelDto) {
    const c = this.ctx(req);
    return this.svc.associate(id, c.userId, c.isAdmin, body);
  }

  @Post('servers/:id/playit/agent/install')
  installAgent(@Param('id') id: string, @Body() body: InstallPlayitAgentDto, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.installServerAgent(id, body.secretKey, c.userId, c.isAdmin);
  }

  @Post('tunnels/:id/check')
  checkTunnel(@Param('id') id: string, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.checkTunnelById(id, c.userId, c.isAdmin);
  }

  @Delete('tunnels/:id')
  remove(@Param('id') id: string, @Req() req: any, @Query('confirm') confirm?: string) {
    const c = this.ctx(req);
    return this.svc.remove(id, c.userId, c.isAdmin, confirm === 'true');
  }

  // ---------- Admin-only Playit management ----------

  @Get('admin/tunnels')
  @UseGuards(AdminGuard)
  adminOverview() {
    return this.svc.adminOverview();
  }

  @Post('admin/tunnels/:id/diagnose')
  @UseGuards(AdminGuard)
  adminDiagnose(@Param('id') id: string) {
    return this.svc.adminDiagnoseTunnel(id);
  }

  @Post('admin/tunnels/:id/remove')
  @UseGuards(AdminGuard)
  adminRemove(@Param('id') id: string, @Body() body: ConfirmDto, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.remove(id, c.userId, true, Boolean(body?.confirm));
  }

  @Post('admin/nodes/:nodeId/playit/check')
  @UseGuards(AdminGuard)
  adminCheckNode(@Param('nodeId') nodeId: string) {
    return this.svc.adminCheckNode(nodeId);
  }

  @Post('admin/nodes/:nodeId/playit/install')
  @UseGuards(AdminGuard)
  adminInstall(@Param('nodeId') nodeId: string, @Body() body: InstallPlayitAgentDto, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.adminInstallAgent(nodeId, body.secretKey, c.userId);
  }

  @Post('admin/nodes/:nodeId/playit/remove')
  @UseGuards(AdminGuard)
  adminRemoveAgent(@Param('nodeId') nodeId: string, @Body() body: ConfirmDto, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.adminRemoveAgent(nodeId, Boolean(body?.confirm), c.userId);
  }
}
