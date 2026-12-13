import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AppModuleKey } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../auth/auth.types';
import {
  CreateKegiatanDto,
  CreateSesiDto,
  KegiatanDetailQueryDto,
  ListKegiatanQueryDto,
  UpdateKegiatanDto,
  UpdateSesiDto,
} from './kegiatan.dto';
import { KegiatanService, SesiWithUrls } from './kegiatan.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('kegiatan')
export class KegiatanController {
  constructor(private readonly kegiatanService: KegiatanService) {}

  @RequirePermission(AppModuleKey.KEGIATAN, 'view')
  @Get()
  async findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: ListKegiatanQueryDto,
  ) {
    const data = await this.kegiatanService.findAll(user, query);
    return { data };
  }

  @RequirePermission(AppModuleKey.KEGIATAN, 'view')
  @Get(':id')
  async findOne(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: KegiatanDetailQueryDto,
  ) {
    const data = await this.kegiatanService.findOne(user, id, query);
    return { data };
  }

  @RequirePermission(AppModuleKey.KEGIATAN, 'create')
  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateKegiatanDto,
  ) {
    const data = await this.kegiatanService.create(user, dto);
    return { data };
  }

  @RequirePermission(AppModuleKey.KEGIATAN, 'update')
  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateKegiatanDto,
  ) {
    const data = await this.kegiatanService.update(user, id, dto);
    return { data };
  }

  @RequirePermission(AppModuleKey.KEGIATAN, 'delete')
  @Delete(':id')
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<{ message: string }> {
    return this.kegiatanService.remove(user, id);
  }

  @RequirePermission(AppModuleKey.KEGIATAN, 'view')
  @Get(':id/sesi')
  async findSesi(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: KegiatanDetailQueryDto,
  ): Promise<{ data: SesiWithUrls[] }> {
    const data = await this.kegiatanService.findSesiByKegiatan(
      user,
      id,
      query,
    );
    return { data };
  }

  @RequirePermission(AppModuleKey.KEGIATAN, 'create')
  @Post(':id/sesi')
  async createSesi(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateSesiDto,
  ): Promise<{ data: SesiWithUrls }> {
    const data = await this.kegiatanService.createSesi(user, id, dto);
    return { data };
  }

  @RequirePermission(AppModuleKey.KEGIATAN, 'update')
  @Patch(':id/sesi/:sesiId')
  async updateSesi(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('sesiId') sesiId: string,
    @Body() dto: UpdateSesiDto,
  ): Promise<{ data: SesiWithUrls }> {
    const data = await this.kegiatanService.updateSesi(user, id, sesiId, dto);
    return { data };
  }

  @RequirePermission(AppModuleKey.KEGIATAN, 'delete')
  @Delete(':id/sesi/:sesiId')
  async removeSesi(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('sesiId') sesiId: string,
  ): Promise<{ message: string }> {
    return this.kegiatanService.removeSesi(user, id, sesiId);
  }

  @RequirePermission(AppModuleKey.KEGIATAN, 'update')
  @Post(':id/sesi/:sesiId/dokumentasi')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async uploadDokumentasi(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('sesiId') sesiId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<{ data: SesiWithUrls }> {
    if (!file) {
      throw new BadRequestException('File foto dokumentasi wajib diunggah.');
    }
    const data = await this.kegiatanService.uploadDokumentasi(
      user,
      id,
      sesiId,
      {
        buffer: file.buffer,
        mimetype: file.mimetype,
        size: file.size,
        originalname: file.originalname,
      },
    );
    return { data };
  }
}
