import { Global, Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './jwt.strategy';
import { RolesGuard } from './guards/roles.guard';
import { PermissionsGuard } from './guards/permissions.guard';
import { ScopeService } from './scope.service';
import { SsoScopeResolver } from './sso-scope.resolver';

@Global()
@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' })],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    RolesGuard,
    PermissionsGuard,
    ScopeService,
    SsoScopeResolver,
  ],
  exports: [
    AuthService,
    RolesGuard,
    PermissionsGuard,
    ScopeService,
    SsoScopeResolver,
  ],
})
export class AuthModule {}
