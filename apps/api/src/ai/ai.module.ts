import { Module } from '@nestjs/common';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { SettingsModule } from '../settings/settings.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { ServersModule } from '../servers/servers.module';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { TunnelsModule } from '../tunnels/tunnels.module';

@Module({
  imports: [SettingsModule, IntegrationsModule, ServersModule, MarketplaceModule, TunnelsModule],
  controllers: [AiController],
  providers: [AiService],
})
export class AiModule {}
