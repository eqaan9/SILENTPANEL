import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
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

  @Get('users')
  users() { return this.admin.listUsers(); }

  @Get('users/:id')
  user(@Param('id') id: string) { return this.admin.getUser(id); }

  @Post('users/:id/suspend')
  suspend(@Param('id') id: string) { return this.admin.suspendUser(id); }

  @Post('users/:id/unsuspend')
  unsuspend(@Param('id') id: string) { return this.admin.unsuspendUser(id); }

  @Delete('users/:id')
  deleteUser(@Param('id') id: string) { return this.admin.deleteUser(id); }

  @Post('users/:id/reset-password')
  resetPassword(@Param('id') id: string, @Body() dto: ResetPasswordDto) {
    return this.admin.resetPassword(id, dto.password);
  }

  @Patch('users/:id/role')
  updateRole(@Param('id') id: string, @Body() dto: UpdateRoleDto) {
    return this.admin.updateRole(id, dto.roleId);
  }

  @Get('audit-logs')
  auditLogs(@Query('userId') userId?: string, @Query('action') action?: string, @Query('resource') resource?: string, @Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.audit.list({ userId, action, resource, limit: limit ? +limit : undefined, offset: offset ? +offset : undefined });
  }
}
