import { Module } from '@nestjs/common';
import { NodesController } from './nodes.controller';
import { NodesService } from './nodes.service';
import { NodeStatusNotifierService } from './node-status-notifier.service';
import { EnrollmentModule } from '../enrollment/enrollment.module';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [EnrollmentModule, AuditModule],
  controllers: [NodesController],
  providers: [NodesService, NodeStatusNotifierService],
  exports: [NodesService],
})
export class NodesModule {}