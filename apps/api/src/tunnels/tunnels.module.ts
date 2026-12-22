import { Module } from '@nestjs/common';
import { TunnelsService } from './tunnels.service';
import { TunnelsController } from './tunnels.controller';
import { PlayitService } from './playit.service';
import { IntegrationsModule } from '../integrations/integrations.module';

@Module({
  imports: [IntegrationsModule],
  providers: [TunnelsService, PlayitService],
  controllers: [TunnelsController],
  exports: [TunnelsService],
})
export class TunnelsModule {}