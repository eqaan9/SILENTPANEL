import { Controller, Get, Post, Delete, Body, Param, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TunnelsService } from './tunnels.service';
import { CreateTunnelDto } from './dto/create-tunnel.dto';

@Controller()
@UseGuards(JwtAuthGuard)
export class TunnelsController {
  constructor(private readonly svc: TunnelsService) {}

  @Get('servers/:id/tunnels')
  list(@Param('id') id: string, @Req() req: any) {
    return this.svc.list(id, req.user.sub, this.admin(req));
  }

  @Post('servers/:id/tunnels')
  create(@Param('id') id: string, @Req() req: any, @Body() body: CreateTunnelDto) {
    return this.svc.create(id, req.user.sub, this.admin(req), body);
  }

  @Delete('tunnels/:id')
  remove(@Param('id') id: string, @Req() req: any) {
    return this.svc.remove(id, req.user.sub, this.admin(req));
  }

  private admin(req: any) {
    return req.user?.role === 'owner' || req.user?.role === 'administrator';
  }
}