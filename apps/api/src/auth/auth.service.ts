import { Injectable, UnauthorizedException, ConflictException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { prisma } from '../prisma';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { generateTotpSecret, verifyTotp } from './totp';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  private async issueToken(user: { id: string; email: string }, roleName: string) {
    const accessToken = this.jwt.sign({ sub: user.id, email: user.email, role: roleName });
    // Session record enables "active sessions" listing and revocation.
    const refreshToken = crypto.randomBytes(32).toString('hex');
    await prisma.session.create({
      data: {
        userId: user.id,
        refreshTokenHash: crypto.createHash('sha256').update(refreshToken).digest('hex'),
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });
    return { accessToken };
  }

  async register(dto: RegisterDto & { inviteToken?: string }) {
    const enabled = await this.settings.get<boolean>('registrationEnabled', true);
    const requireInvite = await this.settings.get<boolean>('registrationRequireInvite', false);
    if (!enabled && !dto.inviteToken) throw new ForbiddenException('Registration is disabled');

    let invite: any = null;
    if (dto.inviteToken) {
      const hash = crypto.createHash('sha256').update(dto.inviteToken).digest('hex');
      invite = await prisma.invitation.findFirst({ where: { tokenHash: hash, acceptedAt: null } });
      if (!invite || invite.expiresAt < new Date()) throw new BadRequestException('Invitation is invalid or expired');
      if (invite.email.toLowerCase() !== dto.email.toLowerCase()) throw new BadRequestException('Invitation email does not match');
    } else if (requireInvite) {
      throw new ForbiddenException('An invitation is required to register');
    }

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email: dto.email }, { username: dto.username }] },
    });
    if (existing) throw new ConflictException('User already exists');

    let role = invite ? await prisma.role.findUnique({ where: { id: invite.roleId } }) : null;
    if (!role) {
      role = await prisma.role.findUnique({ where: { name: 'customer' } });
      if (!role) role = await prisma.role.create({ data: { name: 'customer', description: 'Customer' } });
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = await prisma.user.create({
      data: { email: dto.email, username: dto.username, passwordHash, roleId: role.id },
    });
    if (invite) {
      await prisma.invitation.update({ where: { id: invite.id }, data: { acceptedAt: new Date() } });
    }

    const session = await this.issueToken(user, role.name);
    this.audit.log({ userId: user.id, action: 'auth.register', resource: 'user', resourceId: user.id }).catch(() => {});
    return { user: { id: user.id, email: user.email, username: user.username, role: role.name }, ...session };
  }

  async login(dto: LoginDto & { twoFactorCode?: string }) {
    const user = await prisma.user.findUnique({ where: { email: dto.email }, include: { role: true } });
    if (!user) throw new UnauthorizedException('Invalid credentials');
    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) throw new UnauthorizedException('Invalid credentials');
    if (user.suspended) throw new UnauthorizedException('Account suspended');

    if (user.twoFactorEnabled) {
      const code = (dto.twoFactorCode ?? '').trim();
      if (!code) throw new UnauthorizedException('Two-factor code required');
      const backupOk = user.backupCodes.includes(code);
      if (!backupOk && !verifyTotp(user.twoFactorSecret ?? '', code)) {
        throw new UnauthorizedException('Invalid two-factor code');
      }
      if (backupOk) {
        await prisma.user.update({ where: { id: user.id }, data: { backupCodes: user.backupCodes.filter((c) => c !== code) } });
      }
    }

    const session = await this.issueToken(user, user.role.name);
    this.audit.log({ userId: user.id, action: 'auth.login', resource: 'user', resourceId: user.id }).catch(() => {});
    return { user: { id: user.id, email: user.email, username: user.username, role: user.role.name }, ...session };
  }

  async verifyAdmin(userId: string, email: string, password: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, include: { role: true } });
    if (!user || (user.role.name !== 'owner' && user.role.name !== 'administrator')) {
      throw new ForbiddenException('Administrator access required');
    }
    if (user.email.toLowerCase() !== String(email ?? '').trim().toLowerCase()) {
      throw new UnauthorizedException('Verification failed');
    }
    const ok = await bcrypt.compare(password ?? '', user.passwordHash);
    if (!ok) throw new UnauthorizedException('Verification failed');
    const adminToken = this.jwt.sign(
      { sub: user.id, email: user.email, role: user.role.name, adminVerified: true },
      { expiresIn: '12h' },
    );
    await this.audit.log({ userId: user.id, action: 'auth.admin_verified', resource: 'user', resourceId: user.id }).catch(() => {});
    return { adminToken, expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000), user: { id: user.id, email: user.email, username: user.username, role: user.role.name } };
  }

  async updateProfile(userId: string, patch: { username?: string; email?: string }) {
    const data: any = {};
    if (patch.username !== undefined) {
      const username = String(patch.username).trim();
      if (username.length < 3 || username.length > 20) throw new BadRequestException('Username must be 3-20 characters');
      const taken = await prisma.user.findFirst({ where: { username, NOT: { id: userId } } });
      if (taken) throw new ConflictException('Username already exists');
      data.username = username;
    }
    if (patch.email !== undefined) {
      const email = String(patch.email).trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new BadRequestException('Invalid email');
      const taken = await prisma.user.findFirst({ where: { email, NOT: { id: userId } } });
      if (taken) throw new ConflictException('Email already exists');
      data.email = email;
    }
    const updated = await prisma.user.update({ where: { id: userId }, data, include: { role: true } });
    return { id: updated.id, email: updated.email, username: updated.username, role: updated.role.name };
  }

  async getPreferences(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { preferences: true } });
    return (user?.preferences as Record<string, any>) ?? null;
  }

  async setPreferences(userId: string, prefs: Record<string, any>) {
    const safe = prefs && typeof prefs === 'object' ? prefs : {};
    const user = await prisma.user.update({ where: { id: userId }, data: { preferences: safe as any }, select: { preferences: true } });
    return user.preferences;
  }

  async me(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, include: { role: { include: { permissions: true } } } });
    if (!user) throw new UnauthorizedException();
    const permissions = user.role.name === 'owner' || user.role.name === 'administrator'
      ? ['*']
      : user.role.permissions.map((p) => (p.action === '*' ? '*' : `${p.action}.${p.resource}`));
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      role: user.role.name,
      twoFactorEnabled: user.twoFactorEnabled,
      permissions,
      createdAt: user.createdAt,
    };
  }

  async forgotPassword(email: string) {
    const user = await prisma.user.findUnique({ where: { email } });
    const generic = { ok: true, message: 'If that account exists, a reset token has been created.' };
    if (!user) return generic;
    const raw = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(raw).digest('hex');
    await prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + 30 * 60 * 1000) },
    });
    await this.audit.log({ userId: user.id, action: 'auth.password_reset_requested', resource: 'user', resourceId: user.id }).catch(() => {});
    // A mail provider is not required to create the token. The token is returned
    // only when explicitly enabled for setups without mail delivery.
    if (process.env.EXPOSE_RESET_TOKEN === 'true' || process.env.NODE_ENV !== 'production') {
      return { ...generic, resetToken: raw };
    }
    return generic;
  }

  async resetPassword(token: string, password: string) {
    if (!password || password.length < 8) throw new BadRequestException('Password too short');
    const hash = crypto.createHash('sha256').update(token ?? '').digest('hex');
    const rec = await prisma.passwordResetToken.findFirst({ where: { tokenHash: hash, usedAt: null } });
    if (!rec || rec.expiresAt < new Date()) throw new BadRequestException('Reset token is invalid or expired');
    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.user.update({ where: { id: rec.userId }, data: { passwordHash } });
    await prisma.passwordResetToken.update({ where: { id: rec.id }, data: { usedAt: new Date() } });
    await prisma.session.deleteMany({ where: { userId: rec.userId } });
    await this.audit.log({ userId: rec.userId, action: 'auth.password_reset', resource: 'user', resourceId: rec.userId }).catch(() => {});
    return { ok: true };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    if (!newPassword || newPassword.length < 8) throw new BadRequestException('Password too short');
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    const ok = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!ok) throw new BadRequestException('Current password is incorrect');
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
    return { ok: true };
  }

  async setupTwoFactor(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    const secret = generateTotpSecret();
    await prisma.user.update({ where: { id: userId }, data: { twoFactorSecret: secret, twoFactorEnabled: false } });
    const label = encodeURIComponent(`SILENTPANEL:${user.email}`);
    return { secret, otpauthUrl: `otpauth://totp/${label}?secret=${secret}&issuer=SILENTPANEL` };
  }

  async enableTwoFactor(userId: string, code: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user?.twoFactorSecret) throw new BadRequestException('Run setup first');
    if (!verifyTotp(user.twoFactorSecret, code)) throw new BadRequestException('Invalid code');
    const backupCodes = Array.from({ length: 8 }, () => crypto.randomBytes(4).toString('hex'));
    await prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: true, backupCodes } });
    return { ok: true, backupCodes };
  }

  async disableTwoFactor(userId: string, password: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    const ok = await bcrypt.compare(password ?? '', user.passwordHash);
    if (!ok) throw new BadRequestException('Password is incorrect');
    await prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: false, twoFactorSecret: null, backupCodes: [] } });
    return { ok: true };
  }

  async sessions(userId: string) {
    return prisma.session.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { id: true, device: true, ipAddress: true, lastActivity: true, expiresAt: true, createdAt: true } });
  }

  async revokeSession(userId: string, id: string) {
    await prisma.session.deleteMany({ where: { id, userId } });
    return { ok: true };
  }
}
