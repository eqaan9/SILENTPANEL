import { Module } from '@nestjs/common';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { SettingsModule } from '../settings/settings.module';
import { IntegrationsModule } from '../integrations/integrations.module';

@Module({
  imports: [SettingsModule, IntegrationsModule],
  controllers: [AiController],
  providers: [AiService],
})
export class AiModule {}
