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
  CreateAnggotaDto,
  ListAnggotaQueryDto,
  UpdateAnggotaDto,
} from './anggota.dto';
import { AnggotaService, AnggotaWithPhoto } from './anggota.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('anggota')
export class AnggotaController {
  constructor(private readonly anggotaService: AnggotaService) {}

  @RequirePermission(AppModuleKey.ANGGOTA, 'view')
  @Get()
  async findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: ListAnggotaQueryDto,
  ): Promise<{
    data: AnggotaWithPhoto[];
    meta: { total: number; page: number; limit: number; totalPages: number };
  }> {
    return this.anggotaService.findAll(user, query);
  }

  @RequirePermission(AppModuleKey.ANGGOTA, 'view')
  @Get(':id')
  async findOne(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<{ data: AnggotaWithPhoto }> {
    const data = await this.anggotaService.findOne(user, id);
    return { data };
  }

  @RequirePermission(AppModuleKey.ANGGOTA, 'create')
  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateAnggotaDto,
  ): Promise<{ data: AnggotaWithPhoto }> {
    const data = await this.anggotaService.create(user, dto);
    return { data };
  }

  @RequirePermission(AppModuleKey.ANGGOTA, 'update')
  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateAnggotaDto,
  ): Promise<{ data: AnggotaWithPhoto }> {
    const data = await this.anggotaService.update(user, id, dto);
    return { data };
  }

  @RequirePermission(AppModuleKey.ANGGOTA, 'update')
  @Post(':id/foto')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async uploadFoto(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<{ data: AnggotaWithPhoto }> {
    if (!file) {
      throw new BadRequestException('File foto wajib diunggah.');
    }
    const data = await this.anggotaService.uploadFoto(user, id, {
      buffer: file.buffer,
      mimetype: file.mimetype,
      size: file.size,
      originalname: file.originalname,
    });
    return { data };
  }

  @RequirePermission(AppModuleKey.ANGGOTA, 'delete')
  @Delete(':id')
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<{ message: string }> {
    return this.anggotaService.remove(user, id);
  }
}
