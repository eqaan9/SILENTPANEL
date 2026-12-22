import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const role = req.user?.role;
    if (role === 'owner' || role === 'administrator') return true;
    throw new ForbiddenException('Admin access required');
  }
}