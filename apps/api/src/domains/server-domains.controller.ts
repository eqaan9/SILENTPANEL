import { Controller, Get, Post, Delete, Body, Param, Req, UseGuards } from '@nestjs/common';
const jwt = require('jsonwebtoken');
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ServerDomainsService } from './server-domains.service';

@Controller('servers/:id/custom-domain')
@UseGuards(JwtAuthGuard)
export class ServerDomainsController {
  constructor(private readonly svc: ServerDomainsService) {}

  private elevated(req: any): boolean {
    const token = req.headers?.['x-admin-token'];
    if (!token || typeof token !== 'string') return false;
    try {
      const payload: any = jwt.verify(token, process.env.JWT_SECRET as string);
      return Boolean(payload?.adminVerified && payload?.sub === req.user?.sub);
    } catch { return false; }
  }

  private ctx(req: any) {
    const role = req.user?.role as string;
    const adminRole = role === 'owner' || role === 'administrator';
    return { userId: req.user.sub as string, isAdmin: adminRole && this.elevated(req), role };
  }

  @Get()
  status(@Param('id') id: string, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.status(id, c.userId, c.isAdmin);
  }

  @Post('token')
  saveToken(@Param('id') id: string, @Body() body: { apiToken?: string }, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.saveToken(id, body?.apiToken ?? '', c.userId, c.isAdmin);
  }

  @Delete('token')
  disconnectToken(@Param('id') id: string, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.disconnectToken(id, c.userId, c.isAdmin);
  }

  @Get('zones')
  zones(@Param('id') id: string, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.listZones(id, c.userId, c.isAdmin);
  }

  @Post('verify-zone')
  verifyZone(@Param('id') id: string, @Body() body: { hostname?: string; subdomain?: string; domain?: string }, @Req() req: any) {
    const c = this.ctx(req);
    const raw = body?.hostname || (body?.subdomain && body?.domain ? `${body.subdomain}.${body.domain}` : '');
    return this.svc.verifyZone(id, raw, c.userId, c.isAdmin);
  }

  @Post('connect')
  connect(@Param('id') id: string, @Body() body: { hostname?: string; subdomain?: string; domain?: string; proxied?: boolean; target?: string; port?: number | string }, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.connect(id, body ?? {}, c.userId, c.isAdmin);
  }

  @Post('verify-dns')
  verifyDns(@Param('id') id: string, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.verifyDns(id, c.userId, c.isAdmin);
  }

  @Delete()
  remove(@Param('id') id: string, @Req() req: any) {
    const c = this.ctx(req);
    return this.svc.remove(id, c.userId, c.isAdmin);
  }
}
