import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards, Req } from '@nestjs/common';
import { AllocationsService } from './allocations.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminGuard } from '../auth/admin.guard';
import { CreateAllocationDto, CreateAllocationRangeDto, AssignAllocationDto } from './dto/create-allocation.dto';

@Controller('allocations')
@UseGuards(JwtAuthGuard)
export class AllocationsController {
  constructor(private readonly svc: AllocationsService) {}

  @Get()
  list(@Req() req: any, @Query('nodeId') nodeId?: string, @Query('serverId') serverId?: string, @Query('assigned') assigned?: string) {
    return this.svc.list(req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator', { nodeId, serverId, assigned: assigned === undefined ? undefined : assigned === 'true' });
  }

  @Get(':id')
  get(@Param('id') id: string, @Req() req: any) { return this.svc.get(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Patch(':id')
  @UseGuards(AdminGuard)
  update(@Param('id') id: string, @Body() dto: { alias?: string | null; primary?: boolean }) { return this.svc.update(id, dto); }

  @Patch(':id/primary')
  @UseGuards(AdminGuard)
  setPrimary(@Param('id') id: string) { return this.svc.setPrimary(id); }

  @Post()
  @UseGuards(AdminGuard)
  create(@Body() dto: CreateAllocationDto) { return this.svc.create(dto); }

  @Post('range')
  @UseGuards(AdminGuard)
  createRange(@Body() dto: CreateAllocationRangeDto) {
    return this.svc.createRange(dto);
  }

  @Patch(':id/assign')
  @UseGuards(AdminGuard)
  assign(@Param('id') id: string, @Body() dto: AssignAllocationDto) {
    return this.svc.assign(id, dto.serverId);
  }

  @Patch(':id/unassign')
  @UseGuards(AdminGuard)
  unassign(@Param('id') id: string) { return this.svc.unassign(id); }

  @Delete(':id')
  @UseGuards(AdminGuard)
  remove(@Param('id') id: string) { return this.svc.remove(id); }
}
