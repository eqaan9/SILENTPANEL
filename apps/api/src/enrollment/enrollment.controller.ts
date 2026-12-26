import { Controller, Post, Get, Body, Param, UseGuards, Req } from '@nestjs/common';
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

  @Post('preview')
  preview(@Body() body: { token: string }) {
    return this.svc.preview(body?.token);
  }

  @Post('complete')
  complete(@Body() body: { token: string; name?: string; publicAddress?: string; hostname?: string; location?: string; agentVersion?: string }) {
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

  // Agent heartbeat (kept for compatibility with older agents).
  @Post('heartbeat/:nodeId')
  heartbeat(@Param('nodeId') nodeId: string, @Body() body: any) {
    return this.svc.heartbeat(nodeId, body.secret, body.metrics ?? body);
  }

  // Agent poll + reverse command channel (outbound nodes).
  @Post('poll/:nodeId')
  poll(@Param('nodeId') nodeId: string, @Body() body: any) {
    return this.svc.poll(nodeId, body?.secret, body ?? {});
  }

  @Post('results/:nodeId')
  results(@Param('nodeId') nodeId: string, @Body() body: any) {
    return this.svc.results(nodeId, body?.secret, body?.results ?? []);
  }
}
