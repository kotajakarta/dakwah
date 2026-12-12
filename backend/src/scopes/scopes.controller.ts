import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AppModuleKey } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../auth/auth.types';
import { CreateScopeDto, UpdateScopeDto } from './scopes.dto';
import { ScopesService } from './scopes.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('scopes')
export class ScopesController {
  constructor(private readonly scopesService: ScopesService) {}

  @RequirePermission(AppModuleKey.USERS, 'view')
  @Get()
  async findAll(@CurrentUser() user: AuthUser) {
    const data = await this.scopesService.findAll(user);
    return { data };
  }

  @RequirePermission(AppModuleKey.USERS, 'create')
  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateScopeDto) {
    const data = await this.scopesService.create(user, dto);
    return { data };
  }

  @RequirePermission(AppModuleKey.USERS, 'update')
  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateScopeDto,
  ) {
    const data = await this.scopesService.update(user, id, dto);
    return { data };
  }

  @RequirePermission(AppModuleKey.USERS, 'delete')
  @Delete(':id')
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<{ message: string }> {
    return this.scopesService.remove(user, id);
  }
}
