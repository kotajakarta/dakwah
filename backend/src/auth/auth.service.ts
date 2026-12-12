import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DataScope } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import {
  inferDataScopeFromRole,
  JwtPayload,
  mapScopePermissions,
  ModulePermissionMap,
} from './auth.types';

export interface LoginResponse {
  accessToken: string;
  user: {
    id: string;
    email: string;
    nama: string;
    role: string;
    scopeId: string | null;
    scope: { id: string; kode: string; nama: string; dataScope: DataScope } | null;
    dataScope: DataScope;
    wilayahId: string | null;
    cabangId: string | null;
    wilayah: { id: string; nama: string } | null;
    cabang: { id: string; nama: string; wilayahId: string | null } | null;
    permissions: ModulePermissionMap;
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(email: string, password: string): Promise<LoginResponse> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: {
        wilayah: { select: { id: true, nama: true } },
        cabang: { select: { id: true, nama: true, wilayahId: true } },
        scope: {
          include: {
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
      throw new UnauthorizedException('Email atau password tidak valid.');
    }

    const passwordValid = await bcrypt.compare(password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException('Email atau password tidak valid.');
    }

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      accessToken,
      user: {
        id: user.id,
        email: user.email,
        nama: user.nama,
        role: user.role,
        scopeId: user.scope?.id ?? user.scopeId ?? null,
        scope: user.scope
          ? {
              id: user.scope.id,
              kode: user.scope.kode,
              nama: user.scope.nama,
              dataScope: user.scope.dataScope,
            }
          : null,
        dataScope: user.scope?.dataScope ?? inferDataScopeFromRole(user.role),
        wilayahId: user.wilayahId,
        cabangId: user.cabangId,
        wilayah: user.wilayah,
        cabang: user.cabang,
        permissions: mapScopePermissions(user.role, user.scope?.permissions),
      },
    };
  }

  async getMe(userId: string): Promise<LoginResponse['user']> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        wilayah: { select: { id: true, nama: true } },
        cabang: { select: { id: true, nama: true, wilayahId: true } },
        scope: {
          include: {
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
      throw new UnauthorizedException('Akun tidak ditemukan atau nonaktif.');
    }

    return {
      id: user.id,
      email: user.email,
      nama: user.nama,
      role: user.role,
      scopeId: user.scope?.id ?? user.scopeId ?? null,
      scope: user.scope
        ? {
            id: user.scope.id,
            kode: user.scope.kode,
            nama: user.scope.nama,
            dataScope: user.scope.dataScope,
          }
        : null,
      dataScope: user.scope?.dataScope ?? inferDataScopeFromRole(user.role),
      wilayahId: user.wilayahId,
      cabangId: user.cabangId,
      wilayah: user.wilayah,
      cabang: user.cabang,
      permissions: mapScopePermissions(user.role, user.scope?.permissions),
    };
  }
}
