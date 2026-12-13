import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataScope, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  AuthUser,
  ModulePermissionMap,
  SsoAccessTokenPayload,
  SsoUserInfoResponse,
} from './auth.types';
import { mapSsoClaimsToAuthContext, normalizeIssuer } from './sso-mapper';
import { ResolvedSsoScope, SsoScopeResolver } from './sso-scope.resolver';

const SSO_MANAGED_PASSWORD_SENTINEL = '!SSO_MANAGED_ACCOUNT!';

export interface MeUserResponse {
  id: string;
  email: string;
  username: string;
  nama: string;
  role: Role;
  scopeId: string | null;
  scope: { id: string; kode: string; nama: string; dataScope: DataScope } | null;
  dataScope: DataScope;
  wilayahId: string | null;
  cabangId: string | null;
  wilayah: { id: string; nama: string } | null;
  cabang: { id: string; nama: string; wilayahId: string | null } | null;
  permissions: ModulePermissionMap;
  ssoRoleCode: string | null;
  divisi: string | null;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly syncedUserIds = new Set<string>();
  private readonly ssoIssuer: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly scopeResolver: SsoScopeResolver,
  ) {
    const rawIssuer =
      this.config.get<string>('SSO_ISSUER')?.trim() || 'http://localhost:4000';
    this.ssoIssuer = normalizeIssuer(rawIssuer);
  }

  private buildShadowEmail(sub: string, username?: string): string {
    const clean = (username || sub)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '_');
    return `${clean || sub}@sso.pusdatin.local`;
  }

  async ensureShadowUser(
    payload: SsoAccessTokenPayload,
    displayName?: string,
    forceSync = false,
    scopeId: string | null = null,
  ): Promise<void> {
    const syncKey = `${payload.sub}:${scopeId ?? ''}`;
    if (!forceSync && this.syncedUserIds.has(syncKey)) {
      return;
    }

    const mapped = mapSsoClaimsToAuthContext(payload);
    const nama = (displayName || payload.username || 'Pengguna SSO').trim();
    const email = this.buildShadowEmail(payload.sub, payload.username);

    let safeWilayahId: string | null = null;
    if (payload.wilayahId) {
      const wilayahExists = await this.prisma.wilayahRef.findUnique({
        where: { id: payload.wilayahId },
        select: { id: true },
      });
      if (wilayahExists) {
        safeWilayahId = wilayahExists.id;
      }
    }

    let safeCabangId: string | null = null;
    if (payload.cabangId) {
      const cabangExists = await this.prisma.cabangRef.findUnique({
        where: { id: payload.cabangId },
        select: { id: true },
      });
      if (cabangExists) {
        safeCabangId = cabangExists.id;
      }
    }

    try {
      await this.prisma.user.upsert({
        where: { id: payload.sub },
        create: {
          id: payload.sub,
          email,
          passwordHash: SSO_MANAGED_PASSWORD_SENTINEL,
          nama,
          role: mapped.role,
          scopeId,
          wilayahId: safeWilayahId,
          cabangId: safeCabangId,
          isActive: true,
        },
        update: {
          nama,
          role: mapped.role,
          scopeId,
          wilayahId: safeWilayahId,
          cabangId: safeCabangId,
          isActive: true,
        },
      });
      this.syncedUserIds.add(syncKey);
    } catch (err: unknown) {
      this.logger.warn(
        `Gagal menyinkronkan shadow user untuk sub=${payload.sub}: ${
          err instanceof Error ? err.message : 'unknown error'
        }`,
      );
    }
  }

  private async fetchSsoUserInfo(
    bearerToken: string,
  ): Promise<SsoUserInfoResponse | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`${this.ssoIssuer}/oauth/userinfo`, {
        headers: { Authorization: `Bearer ${bearerToken}` },
        signal: controller.signal,
      });

      if (!res.ok) {
        return null;
      }

      const data = (await res.json()) as SsoUserInfoResponse;
      if (!data || typeof data.sub !== 'string') {
        return null;
      }
      return data;
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  async getMeFromSso(
    user: AuthUser,
    bearerToken?: string,
  ): Promise<MeUserResponse> {
    const userInfo = bearerToken
      ? await this.fetchSsoUserInfo(bearerToken)
      : null;

    const username =
      userInfo?.username ||
      userInfo?.preferred_username ||
      user.username ||
      user.id;
    const nama =
      userInfo?.name ||
      userInfo?.operatorName ||
      user.nama ||
      username;

    const wilayahId = userInfo?.wilayahId ?? user.wilayahId ?? null;
    const cabangId = userInfo?.cabangId ?? user.cabangId ?? null;
    const ssoRoleCode =
      userInfo?.activeRole?.code ?? user.ssoRoleCode ?? user.scopeKode ?? null;
    const divisi = userInfo?.divisi ?? user.divisi ?? null;

    const mapped = mapSsoClaimsToAuthContext(
      {
        sub: user.id,
        username,
        userScope: userInfo?.scope ?? undefined,
        activeRoleCode: ssoRoleCode,
        wilayahId,
        cabangId,
        divisi,
      },
      userInfo?.isGlobalScope,
    );

    const effectiveRole = userInfo ? mapped.role : user.role;
    const effectiveDataScope = userInfo ? mapped.dataScope : user.dataScope;
    const resolved: ResolvedSsoScope = userInfo
      ? await this.scopeResolver.resolve(mapped, ssoRoleCode)
      : {
          scopeId: user.scopeId,
          scopeKode: user.scopeKode || effectiveRole,
          scopeNama: user.scopeNama || effectiveRole,
          permissions: user.permissions,
        };
    const effectivePermissions = resolved.permissions;
    const effectiveScopeKode = resolved.scopeKode;
    const effectiveScopeNama =
      (resolved.scopeId ? resolved.scopeNama : null) ||
      userInfo?.activeRole?.name ||
      resolved.scopeNama ||
      effectiveRole;

    await this.ensureShadowUser(
      {
        sub: user.id,
        username,
        userScope: userInfo?.scope ?? undefined,
        activeRoleCode: ssoRoleCode,
        wilayahId,
        cabangId,
        divisi,
      },
      nama,
      true,
      resolved.scopeId,
    );

    let wilayah: { id: string; nama: string } | null = null;
    if (wilayahId && userInfo?.wilayahName) {
      wilayah = { id: wilayahId, nama: userInfo.wilayahName };
    } else if (wilayahId) {
      wilayah = await this.prisma.wilayahRef.findUnique({
        where: { id: wilayahId },
        select: { id: true, nama: true },
      });
    }

    let cabang: { id: string; nama: string; wilayahId: string | null } | null =
      null;
    if (cabangId && userInfo?.cabangName) {
      cabang = {
        id: cabangId,
        nama: userInfo.cabangName,
        wilayahId,
      };
    } else if (cabangId) {
      cabang = await this.prisma.cabangRef.findUnique({
        where: { id: cabangId },
        select: { id: true, nama: true, wilayahId: true },
      });
    }

    return {
      id: user.id,
      email: this.buildShadowEmail(user.id, username),
      username,
      nama,
      role: effectiveRole,
      scopeId: resolved.scopeId,
      scope: {
        id: resolved.scopeId ?? effectiveScopeKode,
        kode: effectiveScopeKode,
        nama: effectiveScopeNama,
        dataScope: effectiveDataScope,
      },
      dataScope: effectiveDataScope,
      wilayahId,
      cabangId,
      wilayah,
      cabang,
      permissions: effectivePermissions,
      ssoRoleCode,
      divisi,
    };
  }
}
