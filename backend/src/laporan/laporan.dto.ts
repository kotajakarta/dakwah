import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';
import { Gender, KategoriKegiatan } from '@prisma/client';

export class DashboardQueryDto {
  @IsOptional()
  @IsString()
  wilayahId?: string;

  @IsOptional()
  @IsString()
  cabangId?: string;
}

export class LaporanKehadiranQueryDto {
  @IsOptional()
  @IsString()
  wilayahId?: string;

  @IsOptional()
  @IsString()
  cabangId?: string;

  @IsOptional()
  @IsString()
  kegiatanId?: string;

  @IsOptional()
  @IsEnum(KategoriKegiatan)
  kategori?: KategoriKegiatan;

  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @IsOptional()
  @IsDateString()
  tanggalMulai?: string;

  @IsOptional()
  @IsDateString()
  tanggalSelesai?: string;
}
