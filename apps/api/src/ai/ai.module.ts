import { Module } from '@nestjs/common';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { SettingsModule } from '../settings/settings.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { ServersModule } from '../servers/servers.module';
import { MarketplaceModule } from '../marketplace/marketplace.module';

@Module({
  imports: [SettingsModule, IntegrationsModule, ServersModule, MarketplaceModule],
  controllers: [AiController],
  providers: [AiService],
})
export class AiModule {}
