import { Controller, Get, Post, Delete, Query, Param, Body, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { MarketplaceService } from './marketplace.service';
import { InstallMarketplaceDto } from './dto/install.dto';

@Controller()
@UseGuards(JwtAuthGuard)
export class MarketplaceController {
  constructor(private readonly svc: MarketplaceService) {}

  private admin(req: any) { return req.user?.role === 'owner' || req.user?.role === 'administrator'; }

  @Get('marketplace/search')
  search(@Req() req: any, @Query('provider') provider: string, @Query('query') query?: string, @Query('gameVersion') gameVersion?: string, @Query('loader') loader?: string, @Query('type') type?: string, @Query('limit') limit?: string) {
    return this.svc.search(provider || 'modrinth', { query, gameVersion, loader, type, limit: limit ? Number(limit) : undefined, userId: req.user.sub });
  }

  @Get('marketplace/projects/:provider/:id')
  project(@Req() req: any, @Param('provider') provider: string, @Param('id') id: string) {
    return this.svc.getProject(provider, id, req.user.sub);
  }

  @Get('marketplace/projects/:provider/:id/versions')
  versions(@Req() req: any, @Param('provider') provider: string, @Param('id') id: string, @Query('gameVersion') gameVersion?: string, @Query('loader') loader?: string) {
    return this.svc.versions(provider, id, { gameVersion, loader }, req.user.sub);
  }

  @Post('servers/:id/marketplace/install')
  install(@Param('id') id: string, @Req() req: any, @Body() body: InstallMarketplaceDto) {
    return this.svc.install(id, req.user.sub, this.admin(req), body);
  }

  @Get('servers/:id/installed-plugins')
  plugins(@Param('id') id: string, @Req() req: any) {
    return this.svc.installedPlugins(id, req.user.sub, this.admin(req));
  }

  @Get('servers/:id/installed-mods')
  mods(@Param('id') id: string, @Req() req: any) {
    return this.svc.installedMods(id, req.user.sub, this.admin(req));
  }

  @Delete('servers/:id/installed-plugins/:recordId')
  uninstallPlugin(@Param('id') id: string, @Param('recordId') recordId: string, @Req() req: any) {
    return this.svc.uninstall(id, 'plugin', recordId, req.user.sub, this.admin(req));
  }

  @Delete('servers/:id/installed-mods/:recordId')
  uninstallMod(@Param('id') id: string, @Param('recordId') recordId: string, @Req() req: any) {
    return this.svc.uninstall(id, 'mod', recordId, req.user.sub, this.admin(req));
  }
}