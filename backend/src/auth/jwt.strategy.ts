import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { passportJwtSecret } from 'jwks-rsa';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthService } from './auth.service';
import { AuthUser, SsoAccessTokenPayload } from './auth.types';
import { mapSsoClaimsToAuthContext, normalizeIssuer } from './sso-mapper';
import { SsoScopeResolver } from './sso-scope.resolver';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly authService: AuthService,
    private readonly scopeResolver: SsoScopeResolver,
  ) {
    const rawIssuer = config.get<string>('SSO_ISSUER')?.trim();
    const clientId = config.get<string>('SSO_CLIENT_ID')?.trim() || 'pusdatin-spa';

    if (!rawIssuer) {
      throw new Error('Environment variable SSO_ISSUER belum dikonfigurasi.');
    }

    const issuer = normalizeIssuer(rawIssuer);

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      issuer,
      audience: clientId,
      algorithms: ['RS256'],
      secretOrKeyProvider: passportJwtSecret({
        cache: true,
        cacheMaxEntries: 5,
        cacheMaxAge: 5 * 60 * 1000,
        rateLimit: true,
        jwksRequestsPerMinute: 10,
        jwksUri: `${issuer}/.well-known/jwks.json`,
      }),
    });
  }

  async validate(payload: SsoAccessTokenPayload): Promise<AuthUser> {
    if (!payload || typeof payload.sub !== 'string' || !payload.sub.trim()) {
      throw new UnauthorizedException('Token SSO tidak memiliki identitas user.');
    }

    const mapped = mapSsoClaimsToAuthContext(payload);
    const username = (payload.username || payload.sub).trim();

    const resolved = await this.scopeResolver.resolve(
      mapped,
      payload.activeRoleCode,
    );

    await this.authService.ensureShadowUser(
      payload,
      username,
      false,
      resolved.scopeId,
    );

    return {
      id: payload.sub,
      email: `${username.toLowerCase().replace(/[^a-z0-9._-]/g, '_')}@sso.pusdatin.local`,
      username,
      nama: username,
      role: mapped.role,
      scopeId: resolved.scopeId,
      scopeKode: resolved.scopeKode,
      scopeNama: resolved.scopeNama,
      dataScope: mapped.dataScope,
      wilayahId: payload.wilayahId ?? null,
      cabangId: payload.cabangId ?? null,
      permissions: resolved.permissions,
      ssoRoleCode: payload.activeRoleCode ?? null,
      divisi: payload.divisi ?? null,
    };
  }
}
