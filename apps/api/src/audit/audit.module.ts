import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { Global, Module } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuditService } from './audit.service';

@Controller('activity')
export class ActivityController {
  constructor(private readonly svc: AuditService) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  list(@Req() req: any) {
    return this.svc.activity({ sub: req.user.sub, role: req.user.role });
  }
}

@Global()
@Module({
  controllers: [ActivityController],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
