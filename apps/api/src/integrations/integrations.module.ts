import { Module } from '@nestjs/common';
import { IntegrationsService } from './integrations.service';
import { IntegrationsController } from './integrations.controller';
import { CloudflareService } from './cloudflare.service';

@Module({
  providers: [IntegrationsService, CloudflareService],
  controllers: [IntegrationsController],
  exports: [IntegrationsService, CloudflareService],
})
export class IntegrationsModule {}