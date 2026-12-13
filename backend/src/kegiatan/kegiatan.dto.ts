import { Gender, KategoriKegiatan } from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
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

export class KegiatanDetailQueryDto {
  @IsOptional()
  @IsString()
  wilayahId?: string;

  @IsOptional()
  @IsString()
  cabangId?: string;
}

export class CreateKegiatanDto {
  @IsString()
  @MinLength(2)
  @MaxLength(150)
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
  @MinLength(2)
  @MaxLength(150)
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
  /** Wajib untuk akun scope ALL/WILAYAH; akun scope CABANG memakai cabangnya sendiri. */
  @IsOptional()
  @IsString()
  cabangId?: string;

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
