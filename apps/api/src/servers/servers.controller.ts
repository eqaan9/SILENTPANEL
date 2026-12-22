import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards, Req } from '@nestjs/common';
import { ServersService } from './servers.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateServerDto } from './dto/create-server.dto';

@Controller('servers')
@UseGuards(JwtAuthGuard)
export class ServersController {
  constructor(private readonly svc: ServersService) {}

  @Get()
  list(@Req() req: any) { return this.svc.list(req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Get(':id')
  get(@Param('id') id: string, @Req() req: any) { return this.svc.get(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Post()
  create(@Req() req: any, @Body() dto: CreateServerDto) {
    return this.svc.create({
      name: dto.name,
      ownerId: req.user.sub,
      nodeId: dto.nodeId,
      software: dto.software,
      version: dto.version,
      javaVersion: dto.javaVersion,
      memoryMb: dto.memoryMb,
      cpuLimit: dto.cpuLimit,
      diskMb: dto.diskMb,
    });
  }

  @Post(':id/start')
  start(@Param('id') id: string, @Req() req: any) { return this.svc.start(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Post(':id/stop')
  stop(@Param('id') id: string, @Req() req: any) { return this.svc.stop(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Post(':id/restart')
  restart(@Param('id') id: string, @Req() req: any) { return this.svc.restart(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Post(':id/kill')
  kill(@Param('id') id: string, @Req() req: any) { return this.svc.kill(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Post(':id/suspend')
  suspend(@Param('id') id: string, @Req() req: any) { return this.svc.suspend(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Post(':id/unsuspend')
  unsuspend(@Param('id') id: string, @Req() req: any) { return this.svc.unsuspend(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Get(':id/resources')
  resources(@Param('id') id: string, @Req() req: any) { return this.svc.resources(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Get(':id/allocations')
  allocations(@Param('id') id: string, @Req() req: any) { return this.svc.allocations(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Post(':id/clone')
  clone(@Param('id') id: string, @Req() req: any, @Body() body: { name: string }) {
    return this.svc.clone(id, body.name, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator');
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) { return this.svc.remove(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }
}