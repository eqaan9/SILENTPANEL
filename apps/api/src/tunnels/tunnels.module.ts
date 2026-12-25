import { Module } from '@nestjs/common';
import { TunnelsService } from './tunnels.service';
import { TunnelsController } from './tunnels.controller';
import { PlayitService } from './playit.service';
import { AgentModule } from '../agent/agent.module';

@Module({
  imports: [AgentModule],
  providers: [TunnelsService, PlayitService],
  controllers: [TunnelsController],
  exports: [TunnelsService],
})
export class TunnelsModule {}
