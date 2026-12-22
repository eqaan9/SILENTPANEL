import { Injectable, UnauthorizedException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { prisma } from '../prisma';
import { AuditService } from '../audit/audit.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

@Injectable()
export class AuthService {
  constructor(private readonly jwt: JwtService, private readonly audit: AuditService) {}

  async register(dto: RegisterDto) {
    const existing = await prisma.user.findFirst({
      where: { OR: [{ email: dto.email }, { username: dto.username }] },
    });
    if (existing) throw new ConflictException('User already exists');

    // default customer role
    let role = await prisma.role.findUnique({ where: { name: 'customer' } });
    if (!role) {
      role = await prisma.role.create({ data: { name: 'customer', description: 'Customer' } });
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = await prisma.user.create({
      data: {
        email: dto.email,
        username: dto.username,
        passwordHash,
        roleId: role.id,
      },
    });

    const accessToken = this.jwt.sign({ sub: user.id, email: user.email, role: role.name });
    this.audit.log({ userId: user.id, action: 'auth.register', resource: 'user', resourceId: user.id }).catch(() => {});
    return { user: { id: user.id, email: user.email, username: user.username }, accessToken };
  }

  async login(dto: LoginDto) {
    const user = await prisma.user.findUnique({ where: { email: dto.email }, include: { role: true } });
    if (!user) throw new UnauthorizedException('Invalid credentials');
    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) throw new UnauthorizedException('Invalid credentials');
    if (user.suspended) throw new UnauthorizedException('Account suspended');

    const accessToken = this.jwt.sign({ sub: user.id, email: user.email, role: user.role.name });
    this.audit.log({ userId: user.id, action: 'auth.login', resource: 'user', resourceId: user.id }).catch(() => {});
    return { user: { id: user.id, email: user.email, username: user.username }, accessToken };
  }

  async me(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    if (!user) throw new UnauthorizedException();
    return { id: user.id, email: user.email, username: user.username, role: user.role.name };
  }
}