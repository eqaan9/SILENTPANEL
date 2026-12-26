import { Controller, Get, Post, Patch, Delete, Param, Body, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AdminGuard } from '../auth/admin.guard';
import { ThemesService } from './themes.service';
import { InstallThemeDto } from './dto/install-theme.dto';
import { UpdateThemeDto } from './dto/update-theme.dto';
import { CreateThemeDto, AdminUpdateThemeDto } from './dto/create-theme.dto';

@Controller()
@UseGuards(JwtAuthGuard)
export class ThemesController {
  constructor(private readonly svc: ThemesService) {}

  @Get('themes')
  list() { return this.svc.list(); }

  @Get('themes/:id')
  get(@Param('id') id: string) { return this.svc.get(id); }

  @Post('themes')
  @UseGuards(AdminGuard)
  create(@Body() body: CreateThemeDto) {
    return this.svc.create(body);
  }

  @Patch('themes/:id')
  @UseGuards(AdminGuard)
  adminUpdate(@Param('id') id: string, @Body() body: AdminUpdateThemeDto) {
    return this.svc.adminUpdate(id, body);
  }

  @Delete('themes/:id')
  @UseGuards(AdminGuard)
  remove(@Param('id') id: string) {
    return this.svc.remove(id);
  }

  @Post('themes/install')
  install(@Req() req: any, @Body() body: InstallThemeDto) {
    return this.svc.install(req.user.sub, body.themeId);
  }

  @Post('themes/:id/activate')
  activate(@Param('id') id: string, @Req() req: any) {
    return this.svc.activate(req.user.sub, id);
  }

  @Get('users/me/theme')
  me(@Req() req: any) { return this.svc.me(req.user.sub); }

  @Patch('users/me/theme')
  update(@Req() req: any, @Body() body: UpdateThemeDto) {
    return this.svc.update(req.user.sub, body);
  }
}