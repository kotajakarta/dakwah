import {
  Gender,
  StatusNikah,
  StatusPasangan,
  StatusTekamul,
  StatusZikir,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class ListAnggotaQueryDto {
  @IsOptional()
  @IsString()
  wilayahId?: string;

  @IsOptional()
  @IsString()
  cabangId?: string;

  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CreateAnggotaDto {
  @IsString()
  cabangId!: string;

  @IsOptional()
  @IsString()
  nomorInduk?: string | null;

  @IsString()
  @MinLength(2)
  namaLengkap!: string;

  @IsEnum(Gender)
  gender!: Gender;

  @IsOptional()
  @IsString()
  noHp?: string | null;

  @IsOptional()
  @IsString()
  alamat?: string | null;

  @IsOptional()
  @IsDateString()
  tanggalLahir?: string | null;

  @IsOptional()
  @IsEnum(StatusTekamul)
  statusTekamul?: StatusTekamul;

  @IsOptional()
  @IsEnum(StatusZikir)
  statusZikir?: StatusZikir;

  @IsOptional()
  @IsEnum(StatusNikah)
  statusNikah?: StatusNikah;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  namaPasangan?: string | null;

  @IsOptional()
  @IsEnum(StatusPasangan)
  statusPasangan?: StatusPasangan | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateAnggotaDto {
  @IsOptional()
  @IsString()
  cabangId?: string;

  @IsOptional()
  @IsString()
  nomorInduk?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(2)
  namaLengkap?: string;

  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @IsOptional()
  @IsString()
  noHp?: string | null;

  @IsOptional()
  @IsString()
  alamat?: string | null;

  @IsOptional()
  @IsDateString()
  tanggalLahir?: string | null;

  @IsOptional()
  @IsEnum(StatusTekamul)
  statusTekamul?: StatusTekamul;

  @IsOptional()
  @IsEnum(StatusZikir)
  statusZikir?: StatusZikir;

  @IsOptional()
  @IsEnum(StatusNikah)
  statusNikah?: StatusNikah;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  namaPasangan?: string | null;

  @IsOptional()
  @IsEnum(StatusPasangan)
  statusPasangan?: StatusPasangan | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
