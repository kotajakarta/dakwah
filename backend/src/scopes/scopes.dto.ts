import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { AppModuleKey, DataScope } from '@prisma/client';

export class ScopePermissionItemDto {
  @IsEnum(AppModuleKey)
  module!: AppModuleKey;

  @IsBoolean()
  canView!: boolean;

  @IsBoolean()
  canCreate!: boolean;

  @IsBoolean()
  canUpdate!: boolean;

  @IsBoolean()
  canDelete!: boolean;
}

export class CreateScopeDto {
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  @Matches(/^[A-Z0-9_]+$/, {
    message: 'Kode scope hanya boleh berisi huruf kapital, angka, dan underscore (_).',
  })
  kode!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  nama!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  deskripsi?: string;

  @IsEnum(DataScope)
  dataScope!: DataScope;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ScopePermissionItemDto)
  permissions?: ScopePermissionItemDto[];
}

export class UpdateScopeDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  nama?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  deskripsi?: string | null;

  @IsOptional()
  @IsEnum(DataScope)
  dataScope?: DataScope;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ScopePermissionItemDto)
  permissions?: ScopePermissionItemDto[];
}
