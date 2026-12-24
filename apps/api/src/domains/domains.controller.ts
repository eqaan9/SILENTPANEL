import { Controller, Get, Post, Patch, Delete, Body, Param, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DomainsService } from './domains.service';
import { CreateDomainDto } from './dto/create-domain.dto';
import { UpdateDomainDto } from './dto/update-domain.dto';
import { CreateDnsRecordDto } from './dto/create-dns-record.dto';

@Controller('domains')
@UseGuards(JwtAuthGuard)
export class DomainsController {
  constructor(private readonly svc: DomainsService) {}

  private admin(req: any) { return req.user?.role === 'owner' || req.user?.role === 'administrator'; }

  @Get()
  list(@Req() req: any) {
    return this.svc.list(req.user.sub, req.user?.role);
  }

  @Post()
  create(@Req() req: any, @Body() body: CreateDomainDto) {
    return this.svc.create(req.user.sub, body);
  }

  @Get(':id')
  get(@Param('id') id: string, @Req() req: any) {
    return this.svc.get(id, req.user.sub, req.user?.role);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Req() req: any, @Body() body: UpdateDomainDto) {
    return this.svc.update(id, req.user.sub, req.user?.role, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: any) {
    return this.svc.remove(id, req.user.sub, req.user?.role);
  }

  @Post(':id/dns-records')
  addDns(@Param('id') id: string, @Req() req: any, @Body() body: CreateDnsRecordDto) {
    return this.svc.addDnsRecord(id, req.user.sub, req.user?.role, body);
  }

  @Delete(':id/dns-records/:recordId')
  deleteDns(@Param('id') id: string, @Param('recordId') recordId: string, @Req() req: any) {
    return this.svc.deleteDnsRecord(id, recordId, req.user.sub, req.user?.role);
  }

  @Post(':id/verify')
  verify(@Param('id') id: string, @Req() req: any) {
    return this.svc.verify(id, req.user.sub, req.user?.role);
  }

  @Post(':id/dns-check')
  dnsCheck(@Param('id') id: string, @Req() req: any) {
    return this.svc.dnsCheck(id, req.user.sub, req.user?.role);
  }
}