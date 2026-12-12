import { AppModuleKey, DataScope, Role } from '@prisma/client';

export type PermissionAction = 'view' | 'create' | 'update' | 'delete';

export interface ModulePermissionFlags {
  view: boolean;
  create: boolean;
  update: boolean;
  delete: boolean;
}

export type ModulePermissionMap = Record<AppModuleKey, ModulePermissionFlags>;

export interface AuthUser {
  id: string;
  email: string;
  nama: string;
  role: Role;
  scopeId: string | null;
  scopeKode: string | null;
  scopeNama: string | null;
  dataScope: DataScope;
  wilayahId: string | null;
  cabangId: string | null;
  permissions: ModulePermissionMap;
}

export interface JwtPayload {
  sub: string;
  email: string;
  role: Role;
}

export function buildEmptyPermissionMap(): ModulePermissionMap {
  const map = {} as ModulePermissionMap;
  for (const mod of Object.values(AppModuleKey)) {
    map[mod] = { view: false, create: false, update: false, delete: false };
  }
  return map;
}

export function buildFullPermissionMap(): ModulePermissionMap {
  const map = {} as ModulePermissionMap;
  for (const mod of Object.values(AppModuleKey)) {
    map[mod] = { view: true, create: true, update: true, delete: true };
  }
  return map;
}

export function mapScopePermissions(
  role: Role,
  rows?: Array<{
    module: AppModuleKey;
    canView: boolean;
    canCreate: boolean;
    canUpdate: boolean;
    canDelete: boolean;
  }>,
): ModulePermissionMap {
  if (role === Role.SUPER_ADMIN) {
    return buildFullPermissionMap();
  }
  const map = buildEmptyPermissionMap();
  if (rows) {
    for (const row of rows) {
      map[row.module] = {
        view: row.canView,
        create: row.canCreate,
        update: row.canUpdate,
        delete: row.canDelete,
      };
    }
  }
  return map;
}

export function inferDataScopeFromRole(role: Role): DataScope {
  if (role === Role.SUPER_ADMIN) return DataScope.ALL;
  if (role === Role.ADMIN_WILAYAH) return DataScope.WILAYAH;
  return DataScope.CABANG;
}
