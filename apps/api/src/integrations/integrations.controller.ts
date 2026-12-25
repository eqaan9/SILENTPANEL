import { Controller, Get, Post, Delete, Body, Param, Req, UseGuards, BadRequestException } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { IntegrationsService } from './integrations.service';
import { CloudflareService } from './cloudflare.service';
import { SaveCloudflareDto } from './dto/save-cloudflare.dto';
import { CloudflareDnsDto } from './dto/cloudflare-dns.dto';

@Controller('integrations')
@UseGuards(JwtAuthGuard)
export class IntegrationsController {
  constructor(private readonly svc: IntegrationsService, private readonly cf: CloudflareService) {}

  @Get(':provider')
  async get(@Req() req: any, @Param('provider') provider: string) {
    // Never return stored credentials. Only connection metadata leaves the API.
    const rec = await this.svc.get(req.user.sub, provider);
    if (!rec) return null;
    return { id: rec.id, provider: rec.provider, connected: true, createdAt: rec.createdAt, updatedAt: rec.updatedAt };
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

  @Post('cloudflare/dns/sync')
  syncDns(@Req() req: any, @Body() body: { hostname: string; type?: string; content: string; proxied?: boolean }) {
    if (!body?.hostname || !body?.content) throw new BadRequestException('hostname and content are required');
    return this.cf.ensureDnsRecord(req.user.sub, body.hostname, body.type || 'A', body.content, Boolean(body.proxied));
  }
}