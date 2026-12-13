import { AppModuleKey, DataScope, Role } from '@prisma/client';
import {
  buildEmptyPermissionMap,
  buildFullPermissionMap,
  ModulePermissionMap,
  SsoAccessTokenPayload,
} from './auth.types';

export interface MappedSsoAuthContext {
  role: Role;
  dataScope: DataScope;
  scopeKode: string;
  scopeNama: string;
  permissions: ModulePermissionMap;
}

export function normalizeIssuer(issuer: string): string {
  return issuer.trim().replace(/\/+$/, '');
}

function buildAdminScopedPermissions(): ModulePermissionMap {
  const map = buildEmptyPermissionMap();
  map[AppModuleKey.DASHBOARD] = {
    view: true,
    create: false,
    update: false,
    delete: false,
  };
  map[AppModuleKey.WILAYAH_CABANG] = {
    view: true,
    create: false,
    update: false,
    delete: false,
  };
  map[AppModuleKey.ANGGOTA] = {
    view: true,
    create: true,
    update: true,
    delete: true,
  };
  map[AppModuleKey.KEGIATAN] = {
    view: true,
    create: true,
    update: true,
    delete: true,
  };
  map[AppModuleKey.ABSENSI] = {
    view: true,
    create: true,
    update: true,
    delete: true,
  };
  map[AppModuleKey.LAPORAN] = {
    view: true,
    create: false,
    update: false,
    delete: false,
  };
  return map;
}

function buildPetugasPermissions(): ModulePermissionMap {
  const map = buildEmptyPermissionMap();
  map[AppModuleKey.DASHBOARD] = {
    view: true,
    create: false,
    update: false,
    delete: false,
  };
  map[AppModuleKey.WILAYAH_CABANG] = {
    view: true,
    create: false,
    update: false,
    delete: false,
  };
  map[AppModuleKey.ANGGOTA] = {
    view: true,
    create: false,
    update: false,
    delete: false,
  };
  map[AppModuleKey.KEGIATAN] = {
    view: true,
    create: false,
    update: false,
    delete: false,
  };
  map[AppModuleKey.ABSENSI] = {
    view: true,
    create: true,
    update: true,
    delete: false,
  };
  map[AppModuleKey.LAPORAN] = {
    view: true,
    create: false,
    update: false,
    delete: false,
  };
  return map;
}

export function mapSsoClaimsToAuthContext(
  claims: SsoAccessTokenPayload,
  isGlobalScope?: boolean,
): MappedSsoAuthContext {
  const userScope = (claims.userScope || '').trim().toUpperCase();
  const roleCode = (claims.activeRoleCode || '').trim().toUpperCase();

  let dataScope: DataScope;
  if (
    isGlobalScope === true ||
    userScope === 'PUSAT' ||
    userScope === 'GLOBAL' ||
    userScope === 'ALL' ||
    roleCode === 'SUPER_ADMIN' ||
    roleCode === 'ADMIN_PUSAT'
  ) {
    dataScope = DataScope.ALL;
  } else if (userScope === 'WILAYAH' || roleCode.includes('WILAYAH')) {
    dataScope = DataScope.WILAYAH;
  } else {
    dataScope = DataScope.CABANG;
  }

  if (dataScope === DataScope.ALL) {
    return {
      role: Role.SUPER_ADMIN,
      dataScope,
      scopeKode: roleCode || 'SUPER_ADMIN',
      scopeNama: 'SSO Pusat (Akses Penuh)',
      permissions: buildFullPermissionMap(),
    };
  }

  if (dataScope === DataScope.WILAYAH) {
    return {
      role: Role.ADMIN_WILAYAH,
      dataScope,
      scopeKode: roleCode || 'ADMIN_WILAYAH',
      scopeNama: 'SSO Wilayah',
      permissions: buildAdminScopedPermissions(),
    };
  }

  if (roleCode.includes('ADMIN')) {
    return {
      role: Role.ADMIN_CABANG,
      dataScope,
      scopeKode: roleCode || 'ADMIN_CABANG',
      scopeNama: 'SSO Cabang',
      permissions: buildAdminScopedPermissions(),
    };
  }

  return {
    role: Role.PETUGAS_ABSENSI,
    dataScope,
    scopeKode: roleCode || 'PETUGAS_ABSENSI',
    scopeNama: 'SSO Petugas',
    permissions: buildPetugasPermissions(),
  };
}
