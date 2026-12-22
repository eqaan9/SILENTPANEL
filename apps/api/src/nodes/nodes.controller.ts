import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards, Req } from '@nestjs/common';
import { NodesService } from './nodes.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminGuard } from '../auth/admin.guard';
import { CreateNodeDto, UpdateNodeDto } from './dto/create-node.dto';

@Controller('nodes')
@UseGuards(JwtAuthGuard)
export class NodesController {
  constructor(private readonly svc: NodesService) {}

  @Get()
  list(@Req() req: any) { return this.svc.list(req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Get(':id')
  get(@Param('id') id: string, @Req() req: any) { return this.svc.get(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Get(':id/health')
  health(@Param('id') id: string, @Req() req: any) { return this.svc.health(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Get(':id/allocations')
  allocations(@Param('id') id: string, @Req() req: any) { return this.svc.listAllocations(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Post()
  @UseGuards(AdminGuard)
  create(@Body() dto: CreateNodeDto) {
    return this.svc.create(dto);
  }

  @Patch(':id')
  @UseGuards(AdminGuard)
  update(@Param('id') id: string, @Body() dto: UpdateNodeDto) { return this.svc.update(id, dto); }

  @Post(':id/maintenance')
  @UseGuards(AdminGuard)
  maintenance(@Param('id') id: string, @Body() body: { value: boolean }) {
    return this.svc.maintenance(id, body.value);
  }

  @Post(':id/reconnect')
  @UseGuards(AdminGuard)
  reconnect(@Param('id') id: string) { return this.svc.reconnect(id); }

  @Delete(':id')
  @UseGuards(AdminGuard)
  remove(@Param('id') id: string) { return this.svc.remove(id); }
}