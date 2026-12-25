import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const jwt = require('jsonwebtoken');

/**
 * Admin routes require an administrator role AND a short-lived elevation token
 * issued by POST /auth/verify-admin for the same signed-in user.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const role = req.user?.role;
    if (role !== 'owner' && role !== 'administrator') {
      throw new ForbiddenException('Admin access required');
    }
    const token = req.headers?.['x-admin-token'];
    if (!token || typeof token !== 'string') {
      throw new ForbiddenException('Admin verification required');
    }
    try {
      const secret = process.env.JWT_SECRET as string;
      const payload: any = jwt.verify(token, secret);
      if (!payload?.adminVerified || payload?.sub !== req.user?.sub) {
        throw new Error('mismatch');
      }
      req.admin = payload;
      return true;
    } catch {
      throw new ForbiddenException('Admin verification expired or invalid');
    }
  }
}
