import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppModuleKey, DataScope, Role } from '@prisma/client';
import { PermissionsGuard } from './permissions.guard';
import { AuthUser, buildEmptyPermissionMap } from '../auth.types';

function makeContext(user?: AuthUser): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('PermissionsGuard', () => {
  it('mengizinkan jika tidak ada decorator RequirePermission', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(undefined),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);
    expect(guard.canActivate(makeContext())).toBe(true);
  });

  it('mengizinkan SUPER_ADMIN untuk semua aksi', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValue({ module: AppModuleKey.USERS, action: 'delete' }),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);
    const user: AuthUser = {
      id: '1',
      email: 'a@b.c',
      nama: 'SA',
      role: Role.SUPER_ADMIN,
      scopeId: 's1',
      scopeKode: 'SUPER_ADMIN',
      scopeNama: 'Super Admin',
      dataScope: DataScope.ALL,
      wilayahId: null,
      cabangId: null,
      permissions: buildEmptyPermissionMap(),
    };
    expect(guard.canActivate(makeContext(user))).toBe(true);
  });

  it('mengizinkan user non-SUPER_ADMIN jika matriks izin aktif', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValue({ module: AppModuleKey.ANGGOTA, action: 'create' }),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);
    const permissions = buildEmptyPermissionMap();
    permissions.ANGGOTA.create = true;
    const user: AuthUser = {
      id: '2',
      email: 'u@b.c',
      nama: 'Admin Cabang',
      role: Role.ADMIN_CABANG,
      scopeId: 's2',
      scopeKode: 'ADMIN_CABANG',
      scopeNama: 'Admin Cabang',
      dataScope: DataScope.CABANG,
      wilayahId: 'w1',
      cabangId: 'c1',
      permissions,
    };
    expect(guard.canActivate(makeContext(user))).toBe(true);
  });

  it('menolak user non-SUPER_ADMIN jika matriks izin tidak aktif', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValue({ module: AppModuleKey.ANGGOTA, action: 'delete' }),
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);
    const permissions = buildEmptyPermissionMap();
    permissions.ANGGOTA.view = true;
    const user: AuthUser = {
      id: '2',
      email: 'u@b.c',
      nama: 'Petugas',
      role: Role.PETUGAS_ABSENSI,
      scopeId: 's3',
      scopeKode: 'PETUGAS_ABSENSI',
      scopeNama: 'Petugas Absensi',
      dataScope: DataScope.CABANG,
      wilayahId: 'w1',
      cabangId: 'c1',
      permissions,
    };
    expect(() => guard.canActivate(makeContext(user))).toThrow(
      ForbiddenException,
    );
  });
});
