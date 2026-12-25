import { Controller, Get, Post, Patch, Put, Delete, Body, Param, Query, UseGuards, Req } from '@nestjs/common';
import { AdminService } from './admin.service';
import { AuditService } from '../audit/audit.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminGuard } from '../auth/admin.guard';
import { ResetPasswordDto, UpdateRoleDto } from './dto/admin.dto';

@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminController {
  constructor(private readonly admin: AdminService, private readonly audit: AuditService) {}

  @Get('overview')
  overview() { return this.admin.overview(); }

  @Get('system/health')
  health() { return this.admin.systemHealth(); }

  @Get('monitoring')
  monitoring() { return this.admin.monitoring(); }

  @Get('backups')
  backups() { return this.admin.listBackups(); }

  @Get('schedules')
  schedules() { return this.admin.listSchedules(); }

  @Get('users')
  users() { return this.admin.listUsers(); }

  @Post('users')
  createUser(@Body() body: { email: string; username: string; password: string; roleId?: string }) {
    return this.admin.createUser(body);
  }

  @Get('users/:id')
  user(@Param('id') id: string) { return this.admin.getUser(id); }

  @Patch('users/:id')
  updateUser(@Param('id') id: string, @Body() body: { username?: string; email?: string; role?: string; roleId?: string; suspended?: boolean }) {
    return this.admin.updateUser(id, body);
  }

  @Post('users/:id/suspend')
  suspend(@Param('id') id: string) { return this.admin.suspendUser(id); }

  @Post('users/:id/unsuspend')
  unsuspend(@Param('id') id: string) { return this.admin.unsuspendUser(id); }

  @Delete('users/:id')
  deleteUser(@Param('id') id: string, @Query('reassignToId') reassignToId?: string) { return this.admin.deleteUser(id, reassignToId); }

  @Post('users/:id/reset-password')
  resetPassword(@Param('id') id: string, @Body() dto: ResetPasswordDto) {
    return this.admin.resetPassword(id, dto.password);
  }

  @Patch('users/:id/role')
  updateRole(@Param('id') id: string, @Body() dto: UpdateRoleDto) {
    return this.admin.updateRole(id, dto.roleId);
  }

  @Get('roles')
  roles() { return this.admin.roles(); }

  @Post('roles')
  createRole(@Body() body: { name: string; description?: string; permissions?: string[] }) {
    return this.admin.createRole(body);
  }

  @Patch('roles/:id')
  updateRoleMeta(@Param('id') id: string, @Body() body: { name?: string; description?: string }) {
    return this.admin.updateRoleMeta(id, body);
  }

  @Put('roles/:id/permissions')
  setRolePermissions(@Param('id') id: string, @Body() body: { permissions: string[] }) {
    return this.admin.setRolePermissions(id, body.permissions ?? []);
  }

  @Delete('roles/:id')
  deleteRole(@Param('id') id: string) { return this.admin.deleteRole(id); }

  @Get('invitations')
  invitations() { return this.admin.invitations(); }

  @Post('invitations')
  createInvitation(@Req() req: any, @Body() body: { email: string; roleId: string; expiresInHours?: number }) {
    return this.admin.createInvitation(req.user.sub, body.email, body.roleId, body.expiresInHours);
  }

  @Delete('invitations/:id')
  revokeInvitation(@Param('id') id: string) { return this.admin.revokeInvitation(id); }

  @Get('audit-logs')
  auditLogs(@Query('userId') userId?: string, @Query('action') action?: string, @Query('resource') resource?: string, @Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.audit.list({ userId, action, resource, limit: limit ? +limit : undefined, offset: offset ? +offset : undefined });
  }
}
