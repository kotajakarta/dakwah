import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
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
import { CreateUserDto, ListUsersQueryDto, UpdateUserDto } from './users.dto';
import { ImportUsersResult, UsersImportService } from './users-import.service';
import { SafeUserResponse, UsersService } from './users.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly usersImportService: UsersImportService,
  ) {}

  @RequirePermission(AppModuleKey.USERS, 'view')
  @Get()
  async findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: ListUsersQueryDto,
  ): Promise<{ data: SafeUserResponse[] }> {
    const data = await this.usersService.findAll(user, query);
    return { data };
  }

  @RequirePermission(AppModuleKey.USERS, 'create')
  @Get('import/template')
  @Header(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @Header(
    'Content-Disposition',
    'attachment; filename="template-import-user.xlsx"',
  )
  async downloadImportTemplate(
    @CurrentUser() user: AuthUser,
  ): Promise<StreamableFile> {
    const buffer = await this.usersImportService.generateTemplate(user);
    return new StreamableFile(buffer);
  }

  @RequirePermission(AppModuleKey.USERS, 'create')
  @Post('import')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async importUsers(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<{ message: string; data: ImportUsersResult }> {
    if (!file) {
      throw new BadRequestException('File Excel (.xlsx) wajib diunggah.');
    }
    const data = await this.usersImportService.importUsers(user, {
      buffer: file.buffer,
      originalname: file.originalname,
      mimetype: file.mimetype,
      size: file.size,
    });
    return {
      message: `Berhasil mengimport ${data.importedCount} user.`,
      data,
    };
  }

  @RequirePermission(AppModuleKey.USERS, 'create')
  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateUserDto,
  ): Promise<{ data: SafeUserResponse }> {
    const data = await this.usersService.create(user, dto);
    return { data };
  }

  @RequirePermission(AppModuleKey.USERS, 'update')
  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<{ data: SafeUserResponse }> {
    const data = await this.usersService.update(user, id, dto);
    return { data };
  }

  @RequirePermission(AppModuleKey.USERS, 'delete')
  @Delete(':id')
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<{ message: string }> {
    return this.usersService.remove(user, id);
  }
}
