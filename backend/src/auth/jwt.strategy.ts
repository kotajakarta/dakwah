import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../prisma/prisma.service';
import {
  AuthUser,
  inferDataScopeFromRole,
  JwtPayload,
  mapScopePermissions,
} from './auth.types';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const secret = config.get<string>('JWT_SECRET')?.trim();
    if (!secret) {
      throw new Error('Environment variable JWT_SECRET belum dikonfigurasi.');
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        nama: true,
        role: true,
        scopeId: true,
        wilayahId: true,
        cabangId: true,
        isActive: true,
        scope: {
          select: {
            id: true,
            kode: true,
            nama: true,
            dataScope: true,
            permissions: {
              select: {
                module: true,
                canView: true,
                canCreate: true,
                canUpdate: true,
                canDelete: true,
              },
            },
          },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Sesi tidak valid atau akun nonaktif.');
    }

    return {
      id: user.id,
      email: user.email,
      nama: user.nama,
      role: user.role,
      scopeId: user.scope?.id ?? user.scopeId ?? null,
      scopeKode: user.scope?.kode ?? null,
      scopeNama: user.scope?.nama ?? null,
      dataScope: user.scope?.dataScope ?? inferDataScopeFromRole(user.role),
      wilayahId: user.wilayahId,
      cabangId: user.cabangId,
      permissions: mapScopePermissions(user.role, user.scope?.permissions),
    };
  }
}
