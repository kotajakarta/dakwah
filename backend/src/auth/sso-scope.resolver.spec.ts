import { AppModuleKey, DataScope, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { mapSsoClaimsToAuthContext } from './sso-mapper';
import { SsoScopeResolver } from './sso-scope.resolver';

interface PermRow {
  module: AppModuleKey;
  canView: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}

function scopeRow(id: string, kode: string, nama: string, permissions: PermRow[]) {
  return {
    id,
    kode,
    nama,
    deskripsi: null,
    dataScope: DataScope.CABANG,
    isSystem: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    permissions,
  };
}

function makePrisma() {
  return { accessScope: { findUnique: jest.fn() } };
}

function makeResolver(prisma: ReturnType<typeof makePrisma>, now?: () => number) {
  return new SsoScopeResolver(prisma as unknown as PrismaService, now);
}

const petugasMapped = mapSsoClaimsToAuthContext({
  sub: 'u-1',
  userScope: 'CABANG',
  activeRoleCode: 'OPERATOR',
});

describe('SsoScopeResolver', () => {
  it('memakai scope DB yang kodenya sama dengan activeRoleCode', async () => {
    const prisma = makePrisma();
    prisma.accessScope.findUnique.mockImplementation(
      ({ where }: { where: { kode: string } }) =>
        Promise.resolve(
          where.kode === 'KOORDINATOR_ZIKIR'
            ? scopeRow('scope-kz', 'KOORDINATOR_ZIKIR', 'Koordinator Zikir', [
                {
                  module: AppModuleKey.ANGGOTA,
                  canView: true,
                  canCreate: false,
                  canUpdate: false,
                  canDelete: false,
                },
              ])
            : null,
        ),
    );

    const result = await makeResolver(prisma).resolve(
      petugasMapped,
      'koordinator_zikir ',
    );

    expect(prisma.accessScope.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { kode: 'KOORDINATOR_ZIKIR' } }),
    );
    expect(result.scopeId).toBe('scope-kz');
    expect(result.scopeKode).toBe('KOORDINATOR_ZIKIR');
    expect(result.scopeNama).toBe('Koordinator Zikir');
    expect(result.permissions.ANGGOTA.view).toBe(true);
    expect(result.permissions.KEGIATAN.view).toBe(false);
  });

  it('fallback ke scope sistem sesuai role lokal', async () => {
    const prisma = makePrisma();
    prisma.accessScope.findUnique.mockImplementation(
      ({ where }: { where: { kode: string } }) =>
        Promise.resolve(
          where.kode === 'PETUGAS_ABSENSI'
            ? scopeRow('scope-pa', 'PETUGAS_ABSENSI', 'Petugas Absensi', [
                {
                  module: AppModuleKey.ABSENSI,
                  canView: true,
                  canCreate: true,
                  canUpdate: false,
                  canDelete: false,
                },
              ])
            : null,
        ),
    );

    const result = await makeResolver(prisma).resolve(petugasMapped, 'OPERATOR');

    expect(result.scopeId).toBe('scope-pa');
    expect(result.scopeKode).toBe('PETUGAS_ABSENSI');
    expect(result.permissions.ABSENSI.create).toBe(true);
    expect(result.permissions.ABSENSI.update).toBe(false);
  });

  it('melewati pencarian kode SSO jika activeRoleCode kosong', async () => {
    const prisma = makePrisma();
    prisma.accessScope.findUnique.mockResolvedValue(null);

    await makeResolver(prisma).resolve(petugasMapped, '   ');

    expect(prisma.accessScope.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.accessScope.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { kode: 'PETUGAS_ABSENSI' } }),
    );
  });

  it('fallback ke matriks hardcoded jika tidak ada scope', async () => {
    const prisma = makePrisma();
    prisma.accessScope.findUnique.mockResolvedValue(null);

    const result = await makeResolver(prisma).resolve(petugasMapped, 'OPERATOR');

    expect(result.scopeId).toBeNull();
    expect(result.scopeKode).toBe(petugasMapped.scopeKode);
    expect(result.scopeNama).toBe(petugasMapped.scopeNama);
    expect(result.permissions).toEqual(petugasMapped.permissions);
  });

  it('SUPER_ADMIN tetap akses penuh walau matriks DB kosong', async () => {
    const prisma = makePrisma();
    prisma.accessScope.findUnique.mockImplementation(
      ({ where }: { where: { kode: string } }) =>
        Promise.resolve(
          where.kode === 'SUPER_ADMIN'
            ? scopeRow('scope-sa', 'SUPER_ADMIN', 'Super Admin', [])
            : null,
        ),
    );
    const mapped = mapSsoClaimsToAuthContext({
      sub: 'u-2',
      userScope: 'PUSAT',
      activeRoleCode: 'SUPER_ADMIN',
    });
    expect(mapped.role).toBe(Role.SUPER_ADMIN);

    const result = await makeResolver(prisma).resolve(mapped, 'SUPER_ADMIN');

    expect(result.scopeId).toBe('scope-sa');
    for (const mod of Object.values(AppModuleKey)) {
      expect(result.permissions[mod]).toEqual({
        view: true,
        create: true,
        update: true,
        delete: true,
      });
    }
  });

  it('scope tanpa baris permission menghasilkan semua false', async () => {
    const prisma = makePrisma();
    prisma.accessScope.findUnique.mockImplementation(
      ({ where }: { where: { kode: string } }) =>
        Promise.resolve(
          where.kode === 'PETUGAS_ABSENSI'
            ? scopeRow('scope-pa', 'PETUGAS_ABSENSI', 'Petugas Absensi', [])
            : null,
        ),
    );

    const result = await makeResolver(prisma).resolve(petugasMapped, null);

    expect(result.scopeId).toBe('scope-pa');
    for (const mod of Object.values(AppModuleKey)) {
      expect(result.permissions[mod]).toEqual({
        view: false,
        create: false,
        update: false,
        delete: false,
      });
    }
  });

  it('fallback hardcoded jika query DB gagal', async () => {
    const prisma = makePrisma();
    prisma.accessScope.findUnique.mockRejectedValue(new Error('db down'));

    const result = await makeResolver(prisma).resolve(petugasMapped, 'OPERATOR');

    expect(result.scopeId).toBeNull();
    expect(result.permissions).toEqual(petugasMapped.permissions);
  });

  it('cache 60 detik dan invalidate', async () => {
    const prisma = makePrisma();
    prisma.accessScope.findUnique.mockResolvedValue(null);
    let now = 1_000_000;
    const resolver = makeResolver(prisma, () => now);

    await resolver.resolve(petugasMapped, 'OPERATOR');
    const callsAfterFirst = prisma.accessScope.findUnique.mock.calls.length;
    expect(callsAfterFirst).toBe(2);

    await resolver.resolve(petugasMapped, 'OPERATOR');
    expect(prisma.accessScope.findUnique).toHaveBeenCalledTimes(2);

    now += 60_001;
    await resolver.resolve(petugasMapped, 'OPERATOR');
    expect(prisma.accessScope.findUnique).toHaveBeenCalledTimes(4);

    resolver.invalidate();
    await resolver.resolve(petugasMapped, 'OPERATOR');
    expect(prisma.accessScope.findUnique).toHaveBeenCalledTimes(6);
  });
});
