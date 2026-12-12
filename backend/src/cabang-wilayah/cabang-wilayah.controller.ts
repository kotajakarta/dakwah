import { Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { AppModuleKey, DataScope } from '@prisma/client';
import { IsOptional, IsString } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../auth/auth.types';
import { ScopeService } from '../auth/scope.service';
import { CabangWilayahService } from './cabang-wilayah.service';
import {
  EsantriHealthResponse,
  SyncCabangResult,
} from './cabang-wilayah.types';

export class ListCabangQueryDto {
  @IsOptional()
  @IsString()
  wilayahId?: string;

  @IsOptional()
  @IsString()
  search?: string;
}

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller()
export class CabangWilayahController {
  constructor(
    private readonly cabangWilayahService: CabangWilayahService,
    private readonly scopeService: ScopeService,
  ) {}

  @Get('wilayah')
  async getWilayah(@CurrentUser() user: AuthUser): Promise<{
    data: Array<{
      id: string;
      nama: string;
      syncedAt: Date;
      _count: { cabangs: number };
    }>;
  }> {
    const scopedWilayahId =
      user.dataScope === DataScope.ALL ? undefined : user.wilayahId ?? undefined;
    const data =
      await this.cabangWilayahService.findAllWilayah(scopedWilayahId);
    return { data };
  }

  @Get('cabang')
  async getCabang(
    @CurrentUser() user: AuthUser,
    @Query() query: ListCabangQueryDto,
  ): Promise<{
    data: Array<{
      id: string;
      wilayahId: string | null;
      nama: string;
      namaResmi: string | null;
      namaGlodemy: string | null;
      alamatProvName: string | null;
      alamatKabName: string | null;
      alamatKecName: string | null;
      isActive: boolean;
      syncedAt: Date;
      wilayah: { id: string; nama: string } | null;
    }>;
  }> {
    const scope = this.scopeService.resolveScopeFilter(user, {
      wilayahId: query.wilayahId,
    });
    const data = await this.cabangWilayahService.findAllCabang({
      wilayahId: scope.wilayahId,
      cabangId: scope.cabangId,
      search: query.search,
    });
    return { data };
  }

  @RequirePermission(AppModuleKey.WILAYAH_CABANG, 'update')
  @Post('cabang/sync')
  async syncCabang(): Promise<{
    message: string;
    result: SyncCabangResult;
  }> {
    const result = await this.cabangWilayahService.syncFromEsantri();
    return {
      message: 'Sinkronisasi wilayah dan cabang dari eSantri berhasil.',
      result,
    };
  }

  @RequirePermission(AppModuleKey.WILAYAH_CABANG, 'view')
  @Get('cabang/health')
  async healthCheck(): Promise<EsantriHealthResponse> {
    return this.cabangWilayahService.checkExternalHealth();
  }
}
