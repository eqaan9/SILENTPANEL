import { Module } from '@nestjs/common';
import { ServersController } from './servers.controller';
import { ServersService } from './servers.service';
import { SubusersController } from './subusers.controller';
import { AgentModule } from '../agent/agent.module';
import { AuditModule } from '../audit/audit.module';
import { MinecraftModule } from '../minecraft/minecraft.module';

@Module({
  imports: [AgentModule, AuditModule, MinecraftModule],
  controllers: [ServersController, SubusersController],
  providers: [ServersService],
  exports: [ServersService],
})
export class ServersModule {}
