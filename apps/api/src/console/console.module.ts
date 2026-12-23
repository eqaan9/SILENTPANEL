import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ConsoleGateway } from './console.gateway';
import { AgentModule } from '../agent/agent.module';
import { jwtSecretFromConfig } from '../auth/auth.module';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({ secret: jwtSecretFromConfig(config) }),
    }),
    AgentModule,
  ],
  providers: [ConsoleGateway],
  exports: [ConsoleGateway],
})
export class ConsoleModule {}
