import { ForbiddenException } from '@nestjs/common';
import { DataScope, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from './scope.service';
import { buildFullPermissionMap } from './auth.types';

describe('ScopeService', () => {
  const mockPrisma = {
    cabangRef: {
      findUnique: jest.fn(),
    },
  } as unknown as PrismaService;

  const service = new ScopeService(mockPrisma);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('Scope ALL dapat mengakses semua wilayah & cabang', () => {
    const res = service.resolveScopeFilter(
      {
        id: 'u1',
        email: 'a@b.c',
        nama: 'Super',
        role: Role.SUPER_ADMIN,
        scopeId: 's1',
        scopeKode: 'SUPER_ADMIN',
        scopeNama: 'Super Admin',
        dataScope: DataScope.ALL,
        wilayahId: null,
        cabangId: null,
        permissions: buildFullPermissionMap(),
      },
      { wilayahId: 'wil-1', cabangId: 'cab-1' },
    );
    expect(res).toEqual({ wilayahId: 'wil-1', cabangId: 'cab-1' });
  });

  it('Scope WILAYAH ditolak saat meminta wilayah lain', () => {
    expect(() =>
      service.resolveScopeFilter(
        {
          id: 'u2',
          email: 'w@b.c',
          nama: 'Admin Wil',
          role: Role.ADMIN_WILAYAH,
          scopeId: 's2',
          scopeKode: 'ADMIN_WILAYAH',
          scopeNama: 'Admin Wilayah',
          dataScope: DataScope.WILAYAH,
          wilayahId: 'wil-1',
          cabangId: null,
          permissions: buildFullPermissionMap(),
        },
        { wilayahId: 'wil-2' },
      ),
    ).toThrow(ForbiddenException);
  });

  it('Scope CABANG ditolak saat meminta cabang lain', () => {
    expect(() =>
      service.resolveScopeFilter(
        {
          id: 'u3',
          email: 'c@b.c',
          nama: 'Admin Cab',
          role: Role.ADMIN_CABANG,
          scopeId: 's3',
          scopeKode: 'ADMIN_CABANG',
          scopeNama: 'Admin Cabang',
          dataScope: DataScope.CABANG,
          wilayahId: 'wil-1',
          cabangId: 'cab-1',
          permissions: buildFullPermissionMap(),
        },
        { cabangId: 'cab-2' },
      ),
    ).toThrow(ForbiddenException);
  });
});
