import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import {
  PERMISSION_KEY,
  RequiredPermissionMeta,
} from '../decorators/require-permission.decorator';
import { AuthUser } from '../auth.types';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<RequiredPermissionMeta>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!required) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const user = request.user;
    if (!user) {
      throw new ForbiddenException('Sesi tidak valid.');
    }

    if (user.role === Role.SUPER_ADMIN || user.scopeKode === 'SUPER_ADMIN') {
      return true;
    }

    const allowed = user.permissions?.[required.module]?.[required.action];
    if (!allowed) {
      throw new ForbiddenException(
        'Scope akun Anda tidak memiliki hak akses untuk tindakan ini.',
      );
    }

    return true;
  }
}
