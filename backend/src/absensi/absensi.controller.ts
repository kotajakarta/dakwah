import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AppModuleKey } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../auth/auth.types';
import { BulkAbsensiDto } from './absensi.dto';
import { AbsensiService, AbsensiSesiResponse } from './absensi.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('sesi')
export class AbsensiController {
  constructor(private readonly absensiService: AbsensiService) {}

  @RequirePermission(AppModuleKey.ABSENSI, 'view')
  @Get(':sesiId/absensi')
  async getBySesi(
    @CurrentUser() user: AuthUser,
    @Param('sesiId') sesiId: string,
  ): Promise<{ data: AbsensiSesiResponse }> {
    const data = await this.absensiService.getBySesi(user, sesiId);
    return { data };
  }

  @RequirePermission(AppModuleKey.ABSENSI, 'create')
  @Post(':sesiId/absensi/bulk')
  async bulkUpsert(
    @CurrentUser() user: AuthUser,
    @Param('sesiId') sesiId: string,
    @Body() dto: BulkAbsensiDto,
  ): Promise<{ message: string; data: AbsensiSesiResponse }> {
    const data = await this.absensiService.bulkUpsert(user, sesiId, dto);
    return {
      message: 'Absensi berhasil disimpan.',
      data,
    };
  }
}
