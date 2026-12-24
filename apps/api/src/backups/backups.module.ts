import { Module } from '@nestjs/common';
import { BackupsService } from './backups.service';
import { BackupsController } from './backups.controller';
import { SchedulesService } from './schedules.service';
import { SchedulesController } from './schedules.controller';
import { AgentModule } from '../agent/agent.module';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AgentModule, AuditModule],
  providers: [BackupsService, SchedulesService],
  controllers: [BackupsController, SchedulesController],
  exports: [BackupsService],
})
export class BackupsModule {}
