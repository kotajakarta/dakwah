import { AppModuleKey, DataScope, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, buildFullPermissionMap } from '../auth/auth.types';
import { SsoScopeResolver } from '../auth/sso-scope.resolver';
import { ScopesService } from './scopes.service';

const actor: AuthUser = {
  id: 'admin-1',
  email: 'admin@sso.pusdatin.local',
  nama: 'Admin Pusat',
  role: Role.SUPER_ADMIN,
  scopeId: null,
  scopeKode: 'SUPER_ADMIN',
  scopeNama: 'Super Admin',
  dataScope: DataScope.ALL,
  wilayahId: null,
  cabangId: null,
  permissions: buildFullPermissionMap(),
};

function scopeRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: 'scope-1',
    kode: 'KOORDINATOR',
    nama: 'Koordinator',
    deskripsi: null,
    dataScope: DataScope.CABANG,
    isSystem: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    permissions: [],
    _count: { users: 0 },
    ...overrides,
  };
}

function makeDeps() {
  const tx = {
    accessScope: { update: jest.fn().mockResolvedValue(scopeRecord()) },
    scopePermission: { upsert: jest.fn().mockResolvedValue({}) },
  };
  const prisma = {
    accessScope: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn().mockResolvedValue(scopeRecord()),
      create: jest.fn().mockResolvedValue(scopeRecord()),
      delete: jest.fn().mockResolvedValue(scopeRecord()),
    },
    $transaction: jest.fn((fn: (t: typeof tx) => Promise<void>) => fn(tx)),
  };
  const resolver = { invalidate: jest.fn(), resolve: jest.fn() };
  const service = new ScopesService(
    prisma as unknown as PrismaService,
    resolver as unknown as SsoScopeResolver,
  );
  return { prisma, resolver, service };
}

describe('ScopesService invalidasi cache SsoScopeResolver', () => {
  it('create memanggil invalidate resolver', async () => {
    const { prisma, resolver, service } = makeDeps();
    prisma.accessScope.findUnique.mockResolvedValue(null);

    await service.create(actor, {
      kode: 'koordinator',
      nama: 'Koordinator',
      dataScope: DataScope.CABANG,
      permissions: [],
    });

    expect(resolver.invalidate).toHaveBeenCalledTimes(1);
  });

  it('update memanggil invalidate resolver', async () => {
    const { prisma, resolver, service } = makeDeps();
    prisma.accessScope.findUnique.mockResolvedValue(scopeRecord());

    await service.update(actor, 'scope-1', {
      permissions: [
        {
          module: AppModuleKey.ANGGOTA,
          canView: true,
          canCreate: false,
          canUpdate: false,
          canDelete: false,
        },
      ],
    });

    expect(resolver.invalidate).toHaveBeenCalledTimes(1);
  });

  it('remove memanggil invalidate resolver', async () => {
    const { prisma, resolver, service } = makeDeps();
    prisma.accessScope.findUnique.mockResolvedValue(scopeRecord());

    await service.remove(actor, 'scope-1');

    expect(resolver.invalidate).toHaveBeenCalledTimes(1);
  });

  it('tidak invalidate jika update ditolak', async () => {
    const { prisma, resolver, service } = makeDeps();
    prisma.accessScope.findUnique.mockResolvedValue(null);

    await expect(
      service.update(actor, 'scope-x', { nama: 'X' }),
    ).rejects.toThrow('Scope tidak ditemukan.');
    expect(resolver.invalidate).not.toHaveBeenCalled();
  });
});
