import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { NodesModule } from './nodes/nodes.module';
import { ServersModule } from './servers/servers.module';
import { AllocationsModule } from './allocations/allocations.module';
import { AuditModule } from './audit/audit.module';
import { AdminModule } from './admin/admin.module';
import { EnrollmentModule } from './enrollment/enrollment.module';
import { ConsoleModule } from './console/console.module';
import { AgentModule } from './agent/agent.module';
import { MinecraftModule } from './minecraft/minecraft.module';
import { FilesModule } from './files/files.module';
import { TunnelsModule } from './tunnels/tunnels.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { DomainsModule } from './domains/domains.module';
import { MarketplaceModule } from './marketplace/marketplace.module';
import { ThemesModule } from './themes/themes.module';
import { BackupsModule } from './backups/backups.module';
import { AiModule } from './ai/ai.module';
import { BillingModule } from './billing/billing.module';
import { HealthController } from './health/health.controller';
import { SettingsModule } from './settings/settings.module';
import { LocationsModule } from './locations/locations.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    SettingsModule,
    LocationsModule,
    AuthModule,
    NodesModule,
    ServersModule,
    AllocationsModule,
    AuditModule,
    AdminModule,
    EnrollmentModule,
    ConsoleModule,
    AgentModule,
    MinecraftModule,
    FilesModule,
    TunnelsModule,
    IntegrationsModule,
    DomainsModule,
    MarketplaceModule,
    ThemesModule,
    BackupsModule,
    AiModule,
    BillingModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}