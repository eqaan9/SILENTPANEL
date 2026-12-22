import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConsoleGateway } from './console.gateway';
import { AgentModule } from '../agent/agent.module';

@Module({
  imports: [JwtModule.register({ secret: process.env.JWT_SECRET ?? 'dev-secret-change-me' }), AgentModule],
  providers: [ConsoleGateway],
  exports: [ConsoleGateway],
})
export class ConsoleModule {}
