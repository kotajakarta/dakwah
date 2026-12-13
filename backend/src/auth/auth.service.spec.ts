import { ConfigService } from '@nestjs/config';
import { DataScope, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import {
  AuthUser,
  buildEmptyPermissionMap,
  buildFullPermissionMap,
} from './auth.types';
import { ResolvedSsoScope, SsoScopeResolver } from './sso-scope.resolver';

function makeMockPrisma() {
  return {
    wilayahRef: {
      findUnique: jest.fn(),
    },
    cabangRef: {
      findUnique: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
  };
}

function makeMockResolver(result?: ResolvedSsoScope) {
  const resolve = jest.fn(
    (mapped: { scopeKode: string; scopeNama: string; permissions: ResolvedSsoScope['permissions'] }) =>
      Promise.resolve(
        result ?? {
          scopeId: null,
          scopeKode: mapped.scopeKode,
          scopeNama: mapped.scopeNama,
          permissions: mapped.permissions,
        },
      ),
  );
  return {
    mock: { resolve, invalidate: jest.fn() },
    resolver: { resolve, invalidate: jest.fn() } as unknown as SsoScopeResolver,
  };
}

function makeMockConfig(issuer = 'https://sso.yts.sch.id/'): ConfigService {
  return {
    get: jest.fn((key: string) => {
      if (key === 'SSO_ISSUER') return issuer;
      if (key === 'SSO_CLIENT_ID') return 'pusdatin-spa';
      return undefined;
    }),
  } as unknown as ConfigService;
}

describe('AuthService (SSO)', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.clearAllMocks();
  });

  it('ensureShadowUser menyinkronkan user SSO dan hanya menautkan FK wilayah/cabang yang ada di DB lokal', async () => {
    const prisma = makeMockPrisma();
    prisma.wilayahRef.findUnique.mockResolvedValue({ id: 'w-1' });
    prisma.cabangRef.findUnique.mockResolvedValue(null);
    prisma.user.upsert.mockResolvedValue({ id: 'sso-user-1' });

    const service = new AuthService(
      prisma as unknown as PrismaService,
      makeMockConfig(),
      makeMockResolver().resolver,
    );

    await service.ensureShadowUser(
      {
        sub: 'sso-user-1',
        username: 'admin.cabang',
        userScope: 'CABANG',
        wilayahId: 'w-1',
        cabangId: 'c-belum-sync',
        activeRoleCode: 'ADMIN_CABANG',
      },
      'Ustadz Ahmad',
    );

    expect(prisma.user.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sso-user-1' },
        create: expect.objectContaining({
          id: 'sso-user-1',
          email: 'admin.cabang@sso.pusdatin.local',
          nama: 'Ustadz Ahmad',
          role: Role.ADMIN_CABANG,
          wilayahId: 'w-1',
          cabangId: null,
          isActive: true,
        }),
        update: expect.objectContaining({
          nama: 'Ustadz Ahmad',
          role: Role.ADMIN_CABANG,
          wilayahId: 'w-1',
          cabangId: null,
          isActive: true,
        }),
      }),
    );
  });

  it('getMeFromSso memperkaya profil dari /oauth/userinfo dan tetap memakai wilayahId/cabangId dari SSO', async () => {
    const prisma = makeMockPrisma();
    prisma.wilayahRef.findUnique.mockResolvedValue(null);
    prisma.cabangRef.findUnique.mockResolvedValue(null);
    prisma.user.upsert.mockResolvedValue({ id: 'sso-user-2' });

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        sub: 'sso-user-2',
        username: 'admin.bdg',
        name: 'Ustadz Hasan',
        scope: 'CABANG',
        wilayahId: 'w-jabar',
        wilayahName: 'Jawa Barat',
        cabangId: 'c-bdg',
        cabangName: 'Cabang Bandung',
        activeRole: {
          id: 'r-1',
          code: 'ADMIN_CABANG',
          name: 'Admin Cabang',
          level: 3,
        },
      }),
    }) as unknown as typeof fetch;

    const service = new AuthService(
      prisma as unknown as PrismaService,
      makeMockConfig('https://sso.yts.sch.id/'),
      makeMockResolver().resolver,
    );

    const authUser: AuthUser = {
      id: 'sso-user-2',
      email: 'admin.bdg@sso.pusdatin.local',
      username: 'admin.bdg',
      nama: 'admin.bdg',
      role: Role.ADMIN_CABANG,
      scopeId: null,
      scopeKode: 'ADMIN_CABANG',
      scopeNama: 'SSO Cabang',
      dataScope: DataScope.CABANG,
      wilayahId: 'w-jabar',
      cabangId: 'c-bdg',
      permissions: buildFullPermissionMap(),
      ssoRoleCode: 'ADMIN_CABANG',
    };

    const me = await service.getMeFromSso(authUser, 'fake-bearer-token');

    expect(global.fetch).toHaveBeenCalledWith(
      'https://sso.yts.sch.id/oauth/userinfo',
      expect.objectContaining({
        headers: { Authorization: 'Bearer fake-bearer-token' },
      }),
    );
    expect(me.nama).toBe('Ustadz Hasan');
    expect(me.username).toBe('admin.bdg');
    expect(me.wilayah).toEqual({ id: 'w-jabar', nama: 'Jawa Barat' });
    expect(me.cabang).toEqual({
      id: 'c-bdg',
      nama: 'Cabang Bandung',
      wilayahId: 'w-jabar',
    });
    expect(me.wilayahId).toBe('w-jabar');
    expect(me.cabangId).toBe('c-bdg');
  });

  it('getMeFromSso melakukan fallback ke data JWT & DB lokal jika /oauth/userinfo gagal', async () => {
    const prisma = makeMockPrisma();
    prisma.wilayahRef.findUnique.mockResolvedValue({
      id: 'w-1',
      nama: 'Jawa Timur',
    });
    prisma.cabangRef.findUnique.mockResolvedValue({
      id: 'c-1',
      nama: 'Cabang Surabaya',
      wilayahId: 'w-1',
    });
    prisma.user.upsert.mockResolvedValue({ id: 'sso-user-3' });

    global.fetch = jest
      .fn()
      .mockRejectedValue(new Error('network timeout')) as unknown as typeof fetch;

    const service = new AuthService(
      prisma as unknown as PrismaService,
      makeMockConfig(),
      makeMockResolver().resolver,
    );

    const authUser: AuthUser = {
      id: 'sso-user-3',
      email: 'op.sby@sso.pusdatin.local',
      username: 'op.sby',
      nama: 'op.sby',
      role: Role.PETUGAS_ABSENSI,
      scopeId: null,
      scopeKode: 'OPERATOR',
      scopeNama: 'SSO Petugas',
      dataScope: DataScope.CABANG,
      wilayahId: 'w-1',
      cabangId: 'c-1',
      permissions: buildFullPermissionMap(),
      ssoRoleCode: 'OPERATOR',
    };

    const me = await service.getMeFromSso(authUser, 'fake-bearer-token');

    expect(me.id).toBe('sso-user-3');
    expect(me.nama).toBe('op.sby');
    expect(me.wilayah).toEqual({ id: 'w-1', nama: 'Jawa Timur' });
    expect(me.cabang).toEqual({
      id: 'c-1',
      nama: 'Cabang Surabaya',
      wilayahId: 'w-1',
    });
  });
  it('ensureShadowUser menyimpan scopeId hasil resolver', async () => {
    const prisma = makeMockPrisma();
    prisma.wilayahRef.findUnique.mockResolvedValue(null);
    prisma.cabangRef.findUnique.mockResolvedValue(null);
    prisma.user.upsert.mockResolvedValue({ id: 'sso-user-4' });

    const service = new AuthService(
      prisma as unknown as PrismaService,
      makeMockConfig(),
      makeMockResolver().resolver,
    );

    await service.ensureShadowUser(
      { sub: 'sso-user-4', username: 'op', userScope: 'CABANG' },
      'Operator',
      false,
      'scope-1',
    );

    expect(prisma.user.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ scopeId: 'scope-1' }),
        update: expect.objectContaining({ scopeId: 'scope-1' }),
      }),
    );
  });

  it('ensureShadowUser menyinkronkan ulang jika scopeId berubah', async () => {
    const prisma = makeMockPrisma();
    prisma.wilayahRef.findUnique.mockResolvedValue(null);
    prisma.cabangRef.findUnique.mockResolvedValue(null);
    prisma.user.upsert.mockResolvedValue({ id: 'sso-user-5' });

    const service = new AuthService(
      prisma as unknown as PrismaService,
      makeMockConfig(),
      makeMockResolver().resolver,
    );
    const payload = { sub: 'sso-user-5', username: 'op5', userScope: 'CABANG' };

    await service.ensureShadowUser(payload, 'Op', false, 'scope-a');
    await service.ensureShadowUser(payload, 'Op', false, 'scope-a');
    expect(prisma.user.upsert).toHaveBeenCalledTimes(1);

    await service.ensureShadowUser(payload, 'Op', false, 'scope-b');
    expect(prisma.user.upsert).toHaveBeenCalledTimes(2);
    expect(prisma.user.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ scopeId: 'scope-b' }),
      }),
    );
  });

  it('getMeFromSso memakai scope DB dari resolver', async () => {
    const prisma = makeMockPrisma();
    prisma.wilayahRef.findUnique.mockResolvedValue(null);
    prisma.cabangRef.findUnique.mockResolvedValue(null);
    prisma.user.upsert.mockResolvedValue({ id: 'sso-user-6' });

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        sub: 'sso-user-6',
        username: 'admin.smg',
        scope: 'CABANG',
        cabangId: 'c-smg',
        activeRole: { id: 'r-2', code: 'ADMIN_CABANG', name: 'Admin Cabang', level: 3 },
      }),
    }) as unknown as typeof fetch;

    const dbPermissions = buildEmptyPermissionMap();
    dbPermissions.ANGGOTA = { view: true, create: false, update: false, delete: false };
    const { mock, resolver } = makeMockResolver({
      scopeId: 'scope-9',
      scopeKode: 'ADMIN_CABANG',
      scopeNama: 'Admin Cabang (DB)',
      permissions: dbPermissions,
    });

    const service = new AuthService(
      prisma as unknown as PrismaService,
      makeMockConfig(),
      resolver,
    );

    const authUser: AuthUser = {
      id: 'sso-user-6',
      email: 'admin.smg@sso.pusdatin.local',
      username: 'admin.smg',
      nama: 'admin.smg',
      role: Role.ADMIN_CABANG,
      scopeId: null,
      scopeKode: 'ADMIN_CABANG',
      scopeNama: 'SSO Cabang',
      dataScope: DataScope.CABANG,
      wilayahId: null,
      cabangId: 'c-smg',
      permissions: buildFullPermissionMap(),
      ssoRoleCode: 'ADMIN_CABANG',
    };

    const me = await service.getMeFromSso(authUser, 'token');

    expect(mock.resolve).toHaveBeenCalledWith(
      expect.objectContaining({ role: Role.ADMIN_CABANG }),
      'ADMIN_CABANG',
    );
    expect(me.scopeId).toBe('scope-9');
    expect(me.scope?.id).toBe('scope-9');
    expect(me.scope?.kode).toBe('ADMIN_CABANG');
    expect(me.permissions).toEqual(dbPermissions);
    expect(me.dataScope).toBe(DataScope.CABANG);
    expect(prisma.user.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ scopeId: 'scope-9' }),
      }),
    );
  });

  it('getMeFromSso tidak memanggil resolver dan memakai scope AuthUser jika userinfo gagal', async () => {
    const prisma = makeMockPrisma();
    prisma.wilayahRef.findUnique.mockResolvedValue(null);
    prisma.cabangRef.findUnique.mockResolvedValue(null);
    prisma.user.upsert.mockResolvedValue({ id: 'sso-user-7' });
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: false }) as unknown as typeof fetch;

    const { mock, resolver } = makeMockResolver();
    const service = new AuthService(
      prisma as unknown as PrismaService,
      makeMockConfig(),
      resolver,
    );
    const permissions = buildEmptyPermissionMap();
    permissions.ABSENSI = { view: true, create: true, update: false, delete: false };

    const authUser: AuthUser = {
      id: 'sso-user-7',
      email: 'op7@sso.pusdatin.local',
      username: 'op7',
      nama: 'op7',
      role: Role.PETUGAS_ABSENSI,
      scopeId: 'scope-pa',
      scopeKode: 'PETUGAS_ABSENSI',
      scopeNama: 'Petugas Absensi',
      dataScope: DataScope.CABANG,
      wilayahId: null,
      cabangId: null,
      permissions,
      ssoRoleCode: 'OPERATOR',
    };

    const me = await service.getMeFromSso(authUser, 'token');

    expect(mock.resolve).not.toHaveBeenCalled();
    expect(me.scopeId).toBe('scope-pa');
    expect(me.scope?.id).toBe('scope-pa');
    expect(me.permissions).toEqual(permissions);
  });
});
