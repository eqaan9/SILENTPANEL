import { Module } from '@nestjs/common';
import { AiController } from './ai.controller';
import { AiServerController } from './ai-server.controller';
import { AiService } from './ai.service';
import { AiServerService } from './ai-server.service';
import { SettingsModule } from '../settings/settings.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { ServersModule } from '../servers/servers.module';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { TunnelsModule } from '../tunnels/tunnels.module';
import { BackupsModule } from '../backups/backups.module';
import { AgentModule } from '../agent/agent.module';

@Module({
  imports: [SettingsModule, IntegrationsModule, ServersModule, MarketplaceModule, TunnelsModule, BackupsModule, AgentModule],
  controllers: [AiController, AiServerController],
  providers: [AiService, AiServerService],
})
export class AiModule {}
