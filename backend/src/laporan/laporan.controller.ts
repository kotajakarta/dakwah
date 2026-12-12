import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { AppModuleKey } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../auth/auth.types';
import { DashboardQueryDto, LaporanKehadiranQueryDto } from './laporan.dto';
import { LaporanService } from './laporan.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('laporan')
export class LaporanController {
  constructor(private readonly laporanService: LaporanService) {}

  @RequirePermission(AppModuleKey.DASHBOARD, 'view')
  @Get('dashboard')
  async getDashboard(
    @CurrentUser() user: AuthUser,
    @Query() query: DashboardQueryDto,
  ) {
    const data = await this.laporanService.getDashboard(user, query);
    return { data };
  }

  @RequirePermission(AppModuleKey.LAPORAN, 'view')
  @Get('kehadiran')
  async getKehadiran(
    @CurrentUser() user: AuthUser,
    @Query() query: LaporanKehadiranQueryDto,
  ) {
    const data = await this.laporanService.getLaporanKehadiran(user, query);
    return { data };
  }

  @RequirePermission(AppModuleKey.LAPORAN, 'view')
  @Get('kehadiran/csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="laporan-kehadiran-dakwah.csv"',
  )
  async exportCsv(
    @CurrentUser() user: AuthUser,
    @Query() query: LaporanKehadiranQueryDto,
  ): Promise<string> {
    return this.laporanService.exportLaporanCsv(user, query);
  }
}
