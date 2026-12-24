import { Controller, Get, Post, Patch, Delete, Body, Param, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SchedulesService } from './schedules.service';

@Controller()
@UseGuards(JwtAuthGuard)
export class SchedulesController {
  constructor(private readonly svc: SchedulesService) {}

  @Get('servers/:id/schedules')
  list(@Param('id') id: string, @Req() req: any) { return this.svc.list(id, req.user); }

  @Post('servers/:id/schedules')
  create(@Param('id') id: string, @Req() req: any, @Body() body: any) { return this.svc.create(id, req.user, body); }

  @Patch('schedules/:scheduleId')
  update(@Param('scheduleId') id: string, @Req() req: any, @Body() body: any) { return this.svc.update(id, req.user, body); }

  @Post('schedules/:scheduleId/run')
  run(@Param('scheduleId') id: string, @Req() req: any) { return this.svc.runNow(id, req.user); }

  @Delete('schedules/:scheduleId')
  remove(@Param('scheduleId') id: string, @Req() req: any) { return this.svc.remove(id, req.user); }
}
