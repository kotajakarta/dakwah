import { SetMetadata } from '@nestjs/common';
import { AppModuleKey } from '@prisma/client';
import { PermissionAction } from '../auth.types';

export const PERMISSION_KEY = 'required_permission';

export interface RequiredPermissionMeta {
  module: AppModuleKey;
  action: PermissionAction;
}

export const RequirePermission = (
  module: AppModuleKey,
  action: PermissionAction,
) => SetMetadata(PERMISSION_KEY, { module, action } satisfies RequiredPermissionMeta);
