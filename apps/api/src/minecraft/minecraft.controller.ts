import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { MinecraftService } from './minecraft.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('minecraft')
@UseGuards(JwtAuthGuard)
export class MinecraftController {
  constructor(private readonly svc: MinecraftService) {}

  @Get('software')
  software() { return this.svc.software(); }

  @Get('java-versions')
  javaVersions() { return this.svc.javaVersions(); }

  @Get('versions')
  versions(@Query('software') software?: string) { return this.svc.versions(software); }
}