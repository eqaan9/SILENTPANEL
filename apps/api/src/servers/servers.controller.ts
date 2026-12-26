import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards, Req, UploadedFile, UseInterceptors, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
const jwt = require('jsonwebtoken');
import { ServersService } from './servers.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminGuard } from '../auth/admin.guard';
import { CreateServerDto, UpdateServerSettingsDto, ServerCommandDto, ServerPlayersActionDto } from './dto/create-server.dto';

@Controller('servers')
@UseGuards(JwtAuthGuard)
export class ServersController {
  constructor(private readonly svc: ServersService) {}

  private elevated(req: any): boolean {
    const token = req.headers?.['x-admin-token'];
    if (!token || typeof token !== 'string') return false;
    try {
      const payload: any = jwt.verify(token, process.env.JWT_SECRET as string);
      return Boolean(payload?.adminVerified && payload?.sub === req.user?.sub);
    } catch { return false; }
  }

  private ctx(req: any) {
    return {
      userId: req.user.sub as string,
      isAdmin: this.svc.isAdminRole(req.user.role) && this.elevated(req),
      role: req.user.role as string,
    };
  }

  @Get()
  list(@Req() req: any) { return this.svc.list(req.user.sub, this.svc.isAdminRole(req.user.role)); }

  @Get(':id')
  get(@Param('id') id: string, @Req() req: any) { const c = this.ctx(req); return this.svc.get(id, c.userId, c.isAdmin, c.role); }

  @Post()
  create(@Req() req: any, @Body() dto: CreateServerDto) {
    const admin = this.svc.isAdminRole(req.user.role);
    return this.svc.create({
      name: dto.name,
      ownerId: admin && this.elevated(req) && dto.ownerId ? dto.ownerId : req.user.sub,
      nodeId: dto.nodeId,
      software: dto.software,
      version: dto.version,
      javaVersion: dto.javaVersion,
      memoryMb: dto.memoryMb,
      cpuLimit: dto.cpuLimit,
      diskMb: dto.diskMb,
      allocationId: dto.allocationId,
      startupCmd: dto.startupCmd,
      joinAddress: (dto as any).joinAddress,
      description: (dto as any).description,
    } as any);
  }

  @Post(':id/start')
  start(@Param('id') id: string, @Req() req: any) { const c = this.ctx(req); return this.svc.start(id, c.userId, c.isAdmin, c.role); }

  @Post(':id/stop')
  stop(@Param('id') id: string, @Req() req: any) { const c = this.ctx(req); return this.svc.stop(id, c.userId, c.isAdmin, c.role); }

  @Post(':id/restart')
  restart(@Param('id') id: string, @Req() req: any) { const c = this.ctx(req); return this.svc.restart(id, c.userId, c.isAdmin, c.role); }

  @Post(':id/kill')
  kill(@Param('id') id: string, @Req() req: any) { const c = this.ctx(req); return this.svc.kill(id, c.userId, c.isAdmin, c.role); }

  @Post(':id/suspend')
  @UseGuards(AdminGuard)
  suspend(@Param('id') id: string, @Req() req: any) { const c = this.ctx(req); return this.svc.suspend(id, c.userId, true, c.role); }

  @Post(':id/unsuspend')
  @UseGuards(AdminGuard)
  unsuspend(@Param('id') id: string, @Req() req: any) { const c = this.ctx(req); return this.svc.unsuspend(id, c.userId, true, c.role); }

  @Post(':id/sync')
  sync(@Param('id') id: string, @Req() req: any) { const c = this.ctx(req); return this.svc.syncState(id, c.userId, c.isAdmin, c.role); }

  @Post(':id/reinstall')
  reinstall(@Param('id') id: string, @Req() req: any, @Body() body: { mode?: string; software?: string; version?: string; javaVersion?: string; build?: string; confirm?: boolean; backup?: boolean }) {
    const c = this.ctx(req);
    return this.svc.reinstall(id, c.userId, c.isAdmin, c.role, body);
  }

  @Get(':id/software')
  softwareInfo(@Param('id') id: string, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.softwareInfo(id, c.userId, c.isAdmin, c.role);
  }

  @Post(':id/software/preview')
  previewSoftware(@Param('id') id: string, @Req() req: any, @Body() body: { software?: string; version?: string; javaVersion?: string; build?: string }) {
    const c = this.ctx(req);
    return this.svc.previewSoftwareChange(id, body, c.userId, c.isAdmin, c.role);
  }

  @Post(':id/software')
  changeSoftware(@Param('id') id: string, @Req() req: any, @Body() body: { software?: string; version?: string; javaVersion?: string; build?: string; confirm?: boolean; backup?: boolean }) {
    const c = this.ctx(req);
    return this.svc.changeSoftware(id, body, c.userId, c.isAdmin, c.role);
  }

  @Get(':id/java')
  javaInfo(@Param('id') id: string, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.javaInfo(id, c.userId, c.isAdmin, c.role);
  }

  @Post(':id/java')
  changeJava(@Param('id') id: string, @Req() req: any, @Body() body: { javaVersion?: string; confirm?: boolean }) {
    const c = this.ctx(req);
    return this.svc.changeJava(id, body, c.userId, c.isAdmin, c.role);
  }

  @Get(':id/operations')
  operations(@Param('id') id: string, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.listOperations(id, c.userId, c.isAdmin, c.role);
  }

  @Get(':id/operations/:opId')
  operation(@Param('id') id: string, @Param('opId') opId: string, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.getOperation(id, opId, c.userId, c.isAdmin, c.role);
  }

  @Get(':id/resources')
  resources(@Param('id') id: string, @Req() req: any) { const c = this.ctx(req); return this.svc.resources(id, c.userId, c.isAdmin, c.role); }

  @Get(':id/tps')
  tps(@Param('id') id: string, @Req() req: any) { const c = this.ctx(req); return this.svc.tps(id, c.userId, c.isAdmin, c.role); }

  @Get(':id/metrics')
  metrics(@Param('id') id: string, @Query('limit') limit: string | undefined, @Query('minutes') minutes: string | undefined, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.metrics(id, c.userId, c.isAdmin, c.role, limit ? Number(limit) : 120, minutes ? Number(minutes) : undefined);
  }

  @Get(':id/logs')
  logs(@Param('id') id: string, @Query('tail') tail: string | undefined, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.logs(id, c.userId, c.isAdmin, c.role, tail ? Number(tail) : 300);
  }

  @Post(':id/icon')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 256 * 1024 } }))
  uploadIcon(@Param('id') id: string, @Req() req: any, @UploadedFile() file: any) {
    if (!file?.buffer) throw new BadRequestException('file required');
    const c = this.ctx(req);
    return this.svc.uploadIcon(id, file.buffer, c.userId, c.isAdmin, c.role);
  }

  @Delete(':id/icon')
  removeIcon(@Param('id') id: string, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.removeIcon(id, c.userId, c.isAdmin, c.role);
  }

  @Get(':id/players/overview')
  playersOverview(@Param('id') id: string, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.playersOverview(id, c.userId, c.isAdmin, c.role);
  }

  @Get(':id/allocations')
  allocations(@Param('id') id: string, @Req() req: any) { const c = this.ctx(req); return this.svc.allocations(id, c.userId, c.isAdmin, c.role); }

  @Get(':id/settings')
  getSettings(@Param('id') id: string, @Req() req: any) { const c = this.ctx(req); return this.svc.getSettings(id, c.userId, c.isAdmin, c.role); }

  @Patch(':id/settings')
  updateSettings(@Param('id') id: string, @Body() dto: UpdateServerSettingsDto, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.updateSettings(id, dto, c.userId, c.isAdmin, c.role);
  }

  @Post(':id/command')
  command(@Param('id') id: string, @Body() dto: ServerCommandDto, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.sendCommand(id, dto.command, c.userId, c.isAdmin, c.role);
  }

  @Get(':id/players')
  players(@Param('id') id: string, @Req() req: any) { const c = this.ctx(req); return this.svc.players(id, c.userId, c.isAdmin, c.role); }

  @Post(':id/players/action')
  playerAction(@Param('id') id: string, @Body() dto: ServerPlayersActionDto, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.playerAction(id, dto.action, dto.player, c.userId, c.isAdmin, c.role);
  }

  @Post(':id/clone')
  clone(@Param('id') id: string, @Req() req: any, @Body() body: { name: string }) {
    return this.svc.clone(id, body.name, req.user.sub, this.svc.isAdminRole(req.user.role));
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) { const c = this.ctx(req); return this.svc.remove(id, c.userId, c.isAdmin, c.role); }
}
