import { Controller, Post, Get, Patch, Body, Req, UseGuards, Delete, Param } from '@nestjs/common';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtAuthGuard } from './jwt-auth.guard';
import { IsEmail, IsString, MinLength, IsOptional } from 'class-validator';

class ForgotDto {
  @IsEmail()
  email!: string;
}

class ResetDto {
  @IsString()
  token!: string;

  @IsString()
  @MinLength(8)
  password!: string;
}

class ChangePasswordDto {
  @IsString()
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  newPassword!: string;
}

class EnableTwoFactorDto {
  @IsString()
  code!: string;
}

class DisableTwoFactorDto {
  @IsString()
  password!: string;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  register(@Body() dto: RegisterDto & { inviteToken?: string }) {
    return this.auth.register(dto);
  }

  @Post('login')
  login(@Body() dto: LoginDto & { twoFactorCode?: string }) {
    return this.auth.login(dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() req: any) {
    return this.auth.me(req.user.sub);
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard)
  updateProfile(@Req() req: any, @Body() body: { username?: string; email?: string }) {
    return this.auth.updateProfile(req.user.sub, body ?? {});
  }

  @Post('verify-admin')
  @UseGuards(JwtAuthGuard)
  verifyAdmin(@Req() req: any, @Body() body: { email: string; password: string }) {
    return this.auth.verifyAdmin(req.user.sub, body?.email, body?.password);
  }

  @Get('preferences')
  @UseGuards(JwtAuthGuard)
  preferences(@Req() req: any) {
    return this.auth.getPreferences(req.user.sub);
  }

  @Patch('preferences')
  @UseGuards(JwtAuthGuard)
  updatePreferences(@Req() req: any, @Body() body: Record<string, any>) {
    return this.auth.setPreferences(req.user.sub, body ?? {});
  }

  @Post('forgot-password')
  forgot(@Body() dto: ForgotDto) {
    return this.auth.forgotPassword(dto.email);
  }

  @Post('reset-password')
  reset(@Body() dto: ResetDto) {
    return this.auth.resetPassword(dto.token, dto.password);
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  changePassword(@Req() req: any, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(req.user.sub, dto.currentPassword, dto.newPassword);
  }

  @Post('2fa/setup')
  @UseGuards(JwtAuthGuard)
  setup2fa(@Req() req: any) {
    return this.auth.setupTwoFactor(req.user.sub);
  }

  @Post('2fa/enable')
  @UseGuards(JwtAuthGuard)
  enable2fa(@Req() req: any, @Body() dto: EnableTwoFactorDto) {
    return this.auth.enableTwoFactor(req.user.sub, dto.code);
  }

  @Post('2fa/disable')
  @UseGuards(JwtAuthGuard)
  disable2fa(@Req() req: any, @Body() dto: DisableTwoFactorDto) {
    return this.auth.disableTwoFactor(req.user.sub, dto.password);
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  sessions(@Req() req: any) {
    return this.auth.sessions(req.user.sub);
  }

  @Delete('sessions/:id')
  @UseGuards(JwtAuthGuard)
  revoke(@Req() req: any, @Param('id') id: string) {
    return this.auth.revokeSession(req.user.sub, id);
  }
}
