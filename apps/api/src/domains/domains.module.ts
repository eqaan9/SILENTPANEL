import { Module } from '@nestjs/common';
import { DomainsService } from './domains.service';
import { DomainsController } from './domains.controller';
import { ServerDomainsService } from './server-domains.service';
import { ServerDomainsController } from './server-domains.controller';
import { IntegrationsModule } from '../integrations/integrations.module';

@Module({
  imports: [IntegrationsModule],
  providers: [DomainsService, ServerDomainsService],
  controllers: [DomainsController, ServerDomainsController],
  exports: [DomainsService, ServerDomainsService],
})
export class DomainsModule {}