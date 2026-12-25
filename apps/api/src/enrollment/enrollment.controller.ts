import { Controller, Post, Get, Body, Param, Query, UseGuards, Req } from '@nestjs/common';
import { EnrollmentService } from './enrollment.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminGuard } from '../auth/admin.guard';

@Controller('enrollment')
export class EnrollmentController {
  constructor(private readonly svc: EnrollmentService) {}

  @Post('tokens')
  @UseGuards(JwtAuthGuard, AdminGuard)
  createToken(@Req() req: any, @Body() body: { expiresInMinutes?: number; nodeId?: string }) {
    return this.svc.createToken(req.user.sub, body?.expiresInMinutes, body?.nodeId);
  }

  @Post('complete')
  complete(@Body() body: { token: string; name: string; publicAddress: string; location?: string; agentVersion?: string }) {
    return this.svc.complete(body.token, body);
  }

  @Get('summary')
  summary() {
    return this.svc.summary();
  }

  @Get('nodes/:nodeId/status')
  nodeStatus(@Param('nodeId') nodeId: string) {
    return this.svc.nodeStatus(nodeId);
  }

  @Post('heartbeat/:nodeId')
  heartbeat(@Param('nodeId') nodeId: string, @Body() body: any) {
    return this.svc.heartbeat(nodeId, body.secret, body.metrics ?? body);
  }
}
