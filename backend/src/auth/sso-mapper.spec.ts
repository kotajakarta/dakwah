import { AppModuleKey, DataScope, Role } from '@prisma/client';
import {
  mapSsoClaimsToAuthContext,
  normalizeIssuer,
} from './sso-mapper';

describe('sso-mapper', () => {
  describe('normalizeIssuer', () => {
    it('menghapus trailing slash dan spasi pada issuer URL', () => {
      expect(normalizeIssuer('  https://sso.yts.sch.id///  ')).toBe(
        'https://sso.yts.sch.id',
      );
      expect(normalizeIssuer('http://localhost:4000')).toBe(
        'http://localhost:4000',
      );
    });
  });

  describe('mapSsoClaimsToAuthContext', () => {
    it('memetakan userScope PUSAT menjadi SUPER_ADMIN dengan DataScope.ALL dan akses penuh', () => {
      const result = mapSsoClaimsToAuthContext({
        sub: 'u-1',
        username: 'super.pusat',
        userScope: 'PUSAT',
        activeRoleCode: 'SUPER_ADMIN',
      });

      expect(result.role).toBe(Role.SUPER_ADMIN);
      expect(result.dataScope).toBe(DataScope.ALL);
      expect(result.scopeKode).toBe('SUPER_ADMIN');
      expect(result.permissions[AppModuleKey.ANGGOTA]).toEqual({
        view: true,
        create: true,
        update: true,
        delete: true,
      });
      expect(result.permissions[AppModuleKey.USERS].delete).toBe(true);
    });

    it('memetakan userScope WILAYAH menjadi ADMIN_WILAYAH dengan DataScope.WILAYAH', () => {
      const result = mapSsoClaimsToAuthContext({
        sub: 'u-2',
        username: 'admin.jabar',
        userScope: 'WILAYAH',
        wilayahId: 'w-1',
        activeRoleCode: 'ADMIN_WILAYAH',
      });

      expect(result.role).toBe(Role.ADMIN_WILAYAH);
      expect(result.dataScope).toBe(DataScope.WILAYAH);
      expect(result.permissions[AppModuleKey.ANGGOTA].create).toBe(true);
      expect(result.permissions[AppModuleKey.LAPORAN].view).toBe(true);
      expect(result.permissions[AppModuleKey.USERS].view).toBe(false);
    });

    it('memetakan userScope CABANG dengan activeRoleCode ADMIN_CABANG menjadi ADMIN_CABANG', () => {
      const result = mapSsoClaimsToAuthContext({
        sub: 'u-3',
        username: 'admin.cabang',
        userScope: 'CABANG',
        wilayahId: 'w-1',
        cabangId: 'c-1',
        activeRoleCode: 'ADMIN_CABANG',
      });

      expect(result.role).toBe(Role.ADMIN_CABANG);
      expect(result.dataScope).toBe(DataScope.CABANG);
      expect(result.permissions[AppModuleKey.KEGIATAN].delete).toBe(true);
      expect(result.permissions[AppModuleKey.ABSENSI].update).toBe(true);
      expect(result.permissions[AppModuleKey.USERS].view).toBe(false);
    });

    it('memetakan role non-admin di CABANG menjadi PETUGAS_ABSENSI dengan izin terbatas', () => {
      const result = mapSsoClaimsToAuthContext({
        sub: 'u-4',
        username: 'petugas.bandung',
        userScope: 'CABANG',
        cabangId: 'c-1',
        activeRoleCode: 'OPERATOR_CABANG',
      });

      expect(result.role).toBe(Role.PETUGAS_ABSENSI);
      expect(result.dataScope).toBe(DataScope.CABANG);
      expect(result.permissions[AppModuleKey.ABSENSI]).toEqual({
        view: true,
        create: true,
        update: true,
        delete: false,
      });
      expect(result.permissions[AppModuleKey.ANGGOTA]).toEqual({
        view: true,
        create: false,
        update: false,
        delete: false,
      });
      expect(result.permissions[AppModuleKey.USERS].view).toBe(false);
    });
  });
});
