import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards, Req, BadRequestException } from '@nestjs/common';
import { EnrollmentService } from '../enrollment/enrollment.service';
import { NodesService } from './nodes.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminGuard } from '../auth/admin.guard';
import { CreateNodeDto, UpdateNodeDto } from './dto/create-node.dto';

@Controller('nodes')
@UseGuards(JwtAuthGuard)
export class NodesController {
  constructor(private readonly svc: NodesService, private readonly enrollment: EnrollmentService) {}

  @Get()
  list(@Req() req: any) { return this.svc.list(req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Get(':id')
  get(@Param('id') id: string, @Req() req: any) { return this.svc.get(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Get(':id/health')
  health(@Param('id') id: string, @Req() req: any, @Query('minutes') minutes?: string) { return this.svc.health(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator', minutes ? Number(minutes) : undefined); }

  @Get(':id/allocations')
  allocations(@Param('id') id: string, @Req() req: any) { return this.svc.listAllocations(id, req.user.sub, req.user.role === 'owner' || req.user.role === 'administrator'); }

  @Post()
  @UseGuards(AdminGuard)
  create(@Body() dto: CreateNodeDto) {
    return this.svc.create(dto);
  }

  @Patch(':id')
  @UseGuards(AdminGuard)
  update(@Param('id') id: string, @Body() dto: UpdateNodeDto) { return this.svc.update(id, dto); }

  @Post(':id/enrollment-token')
  @UseGuards(AdminGuard)
  async enrollmentToken(@Param('id') id: string, @Req() req: any) {
    const node = await this.svc.get(id, req.user.sub, true);
    if (node.status === 'online' && node.hasSecret) {
      return { alreadyEnrolled: true, nodeId: node.id, status: node.status };
    }
    const minutes = Math.min(Math.max(Number(process.env.ENROLLMENT_TIMEOUT_MIN ?? 60), 5), 1440);
    const token = await this.enrollment.createToken(req.user.sub, minutes, id);
    const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'http';
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const rawPublicUrl = process.env.PANEL_PUBLIC_URL?.trim();
    let apiBase = `${proto}://${host}/api/v1`;
    if (rawPublicUrl) {
      try {
        const u = new URL(rawPublicUrl);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('bad protocol');
        apiBase = rawPublicUrl.replace(/\/$/, '');
        if (!apiBase.endsWith('/api/v1')) apiBase = `${apiBase}/api/v1`;
      } catch {
        throw new BadRequestException('PANEL_PUBLIC_URL is not a valid http(s) URL');
      }
    }
    const installer = process.env.INSTALLER_URL || 'https://raw.githubusercontent.com/eqaan9/SILENTPANEL/main/install.sh';
    const address = node.publicAddress || node.hostname || '';
    // Quote every value so spaces or special characters (for example a
    // location name) do not break the generated shell command.
    const shellQuote = (value: string) => `'${String(value).replace(/'/g, `'\\''`)}'`;
    const envParts = [
      `PANEL_URL=${shellQuote(apiBase)}`,
      `ENROLLMENT_TOKEN=${shellQuote(token.token)}`,
      `NODE_NAME=${shellQuote(node.name)}`,
      ...(address ? [`PUBLIC_ADDRESS=${shellQuote(address)}`] : []),
      ...(node.location ? [`NODE_LOCATION=${shellQuote(node.location)}`] : []),
      `CONNECTION_MODE=${shellQuote(node.connectionMode || 'outbound')}`,
    ];
    const command = `curl -fsSL ${shellQuote(installer)} | sudo ${envParts.join(' ')} bash -s -- install node`;
    return { alreadyEnrolled: false, nodeId: node.id, token: token.token, expiresAt: token.expiresAt, command, panelUrl: apiBase };
  }

  @Post(':id/maintenance')
  @UseGuards(AdminGuard)
  maintenance(@Param('id') id: string, @Body() body: { value: boolean }) {
    return this.svc.maintenance(id, body.value);
  }

  @Post(':id/reconnect')
  @UseGuards(AdminGuard)
  reconnect(@Param('id') id: string) { return this.svc.reconnect(id); }

  @Delete(':id')
  @UseGuards(AdminGuard)
  remove(@Param('id') id: string) { return this.svc.remove(id); }
}