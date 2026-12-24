import { Module } from '@nestjs/common';
import { MarketplaceService } from './marketplace.service';
import { MarketplaceController } from './marketplace.controller';
import { AgentModule } from '../agent/agent.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { ServersModule } from '../servers/servers.module';

@Module({
  imports: [AgentModule, IntegrationsModule, ServersModule],
  providers: [MarketplaceService],
  controllers: [MarketplaceController],
  exports: [MarketplaceService],
})
export class MarketplaceModule {}