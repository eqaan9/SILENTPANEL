import { Controller, Get, Post, Delete, Body, Param, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { IntegrationsService } from './integrations.service';
import { CloudflareService } from './cloudflare.service';
import { SavePlayitDto } from './dto/save-playit.dto';
import { SaveCloudflareDto } from './dto/save-cloudflare.dto';
import { CloudflareDnsDto } from './dto/cloudflare-dns.dto';

@Controller('integrations')
@UseGuards(JwtAuthGuard)
export class IntegrationsController {
  constructor(private readonly svc: IntegrationsService, private readonly cf: CloudflareService) {}

  @Get(':provider')
  async get(@Req() req: any, @Param('provider') provider: string) {
    return this.svc.get(req.user.sub, provider);
  }

  @Post('playit')
  savePlayit(@Req() req: any, @Body() body: SavePlayitDto) {
    return this.svc.save(req.user.sub, 'playit', body.secretKey);
  }

  @Delete('playit')
  removePlayit(@Req() req: any) {
    return this.svc.remove(req.user.sub, 'playit');
  }

  @Post('cloudflare')
  saveCloudflare(@Req() req: any, @Body() body: SaveCloudflareDto) {
    return this.svc.save(req.user.sub, 'cloudflare', body.apiToken);
  }

  @Delete('cloudflare')
  removeCloudflare(@Req() req: any) {
    return this.svc.remove(req.user.sub, 'cloudflare');
  }

  @Get('cloudflare/zones')
  zones(@Req() req: any) {
    return this.cf.zones(req.user.sub);
  }

  @Get('cloudflare/zones/:zoneId/dns')
  listDns(@Req() req: any, @Param('zoneId') zoneId: string) {
    return this.cf.listDns(req.user.sub, zoneId);
  }

  @Post('cloudflare/zones/:zoneId/dns')
  createDns(@Req() req: any, @Param('zoneId') zoneId: string, @Body() body: CloudflareDnsDto) {
    return this.cf.createDns(req.user.sub, zoneId, body);
  }

  @Delete('cloudflare/zones/:zoneId/dns/:recordId')
  deleteDns(@Req() req: any, @Param('zoneId') zoneId: string, @Param('recordId') recordId: string) {
    return this.cf.deleteDns(req.user.sub, zoneId, recordId);
  }
}