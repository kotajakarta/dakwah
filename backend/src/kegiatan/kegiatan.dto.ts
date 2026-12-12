import { Gender, KategoriKegiatan } from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class ListKegiatanQueryDto {
  @IsOptional()
  @IsString()
  wilayahId?: string;

  @IsOptional()
  @IsString()
  cabangId?: string;

  @IsOptional()
  @IsEnum(KategoriKegiatan)
  kategori?: KategoriKegiatan;

  @IsOptional()
  @IsEnum(Gender)
  targetGender?: Gender;

  @IsOptional()
  @IsString()
  search?: string;
}

export class CreateKegiatanDto {
  @IsString()
  cabangId: string;

  @IsString()
  @MinLength(2)
  nama: string;

  @IsEnum(KategoriKegiatan)
  kategori: KategoriKegiatan;

  @IsOptional()
  @IsString()
  deskripsi?: string | null;

  @IsOptional()
  @IsEnum(Gender)
  targetGender?: Gender | null;

  @IsOptional()
  @IsBoolean()
  isRutin?: boolean;
}

export class UpdateKegiatanDto {
  @IsOptional()
  @IsString()
  cabangId?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  nama?: string;

  @IsOptional()
  @IsEnum(KategoriKegiatan)
  kategori?: KategoriKegiatan;

  @IsOptional()
  @IsString()
  deskripsi?: string | null;

  @IsOptional()
  @IsEnum(Gender)
  targetGender?: Gender | null;

  @IsOptional()
  @IsBoolean()
  isRutin?: boolean;
}

export class CreateSesiDto {
  @IsDateString()
  tanggal: string;

  @IsOptional()
  @IsString()
  lokasi?: string | null;

  @IsOptional()
  @IsString()
  pemimpinMateri?: string | null;

  @IsOptional()
  @IsString()
  catatan?: string | null;
}

export class UpdateSesiDto {
  @IsOptional()
  @IsDateString()
  tanggal?: string;

  @IsOptional()
  @IsString()
  lokasi?: string | null;

  @IsOptional()
  @IsString()
  pemimpinMateri?: string | null;

  @IsOptional()
  @IsString()
  catatan?: string | null;
}
