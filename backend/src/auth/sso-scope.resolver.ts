import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { AppModuleKey } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { mapScopePermissions, ModulePermissionMap } from './auth.types';
import { MappedSsoAuthContext } from './sso-mapper';

export const SSO_SCOPE_CLOCK = 'SSO_SCOPE_CLOCK';
export const SSO_SCOPE_CACHE_TTL_MS = 60_000;

export interface ResolvedSsoScope {
  scopeId: string | null;
  scopeKode: string;
  scopeNama: string;
  permissions: ModulePermissionMap;
}

interface ScopeWithPermissions {
  id: string;
  kode: string;
  nama: string;
  permissions: Array<{
    module: AppModuleKey;
    canView: boolean;
    canCreate: boolean;
    canUpdate: boolean;
    canDelete: boolean;
  }>;
}

interface CacheEntry {
  scope: ScopeWithPermissions | null;
  expiresAt: number;
}

/**
 * Menentukan matriks hak akses modul untuk user SSO dari tabel AccessScope.
 * Urutan pencocokan: kode role SSO (activeRoleCode) → kode role lokal hasil
 * pemetaan → matriks bawaan di kode. Isolasi data (role, dataScope,
 * wilayah/cabang) tidak pernah diambil dari sini; tetap dari klaim SSO.
 */
@Injectable()
export class SsoScopeResolver {
  private readonly logger = new Logger(SsoScopeResolver.name);
  private readonly cache = new Map<string, CacheEntry>();
  private readonly now: () => number;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(SSO_SCOPE_CLOCK) now?: () => number,
  ) {
    this.now = now ?? Date.now;
  }

  async resolve(
    mapped: MappedSsoAuthContext,
    activeRoleCode?: string | null,
  ): Promise<ResolvedSsoScope> {
    const fallback: ResolvedSsoScope = {
      scopeId: null,
      scopeKode: mapped.scopeKode,
      scopeNama: mapped.scopeNama,
      permissions: mapped.permissions,
    };

    const candidates: string[] = [];
    const ssoKode = (activeRoleCode ?? '').trim().toUpperCase();
    if (ssoKode) {
      candidates.push(ssoKode);
    }
    if (!candidates.includes(mapped.role)) {
      candidates.push(mapped.role);
    }

    try {
      for (const kode of candidates) {
        const scope = await this.findScope(kode);
        if (scope) {
          return {
            scopeId: scope.id,
            scopeKode: scope.kode,
            scopeNama: scope.nama,
            permissions: mapScopePermissions(mapped.role, scope.permissions),
          };
        }
      }
    } catch (err: unknown) {
      this.logger.warn(
        `Gagal membaca matriks hak akses dari database, memakai matriks bawaan: ${
          err instanceof Error ? err.message : 'unknown error'
        }`,
      );
    }

    return fallback;
  }

  invalidate(): void {
    this.cache.clear();
  }

  private async findScope(kode: string): Promise<ScopeWithPermissions | null> {
    const cached = this.cache.get(kode);
    const now = this.now();
    if (cached && cached.expiresAt > now) {
      return cached.scope;
    }

    const scope = await this.prisma.accessScope.findUnique({
      where: { kode },
      include: { permissions: true },
    });
    this.cache.set(kode, {
      scope,
      expiresAt: now + SSO_SCOPE_CACHE_TTL_MS,
    });
    return scope;
  }
}
