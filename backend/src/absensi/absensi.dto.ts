import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { StatusAbsensi } from '@prisma/client';

export class BulkAbsensiItemDto {
  @IsString()
  anggotaId!: string;

  @IsEnum(StatusAbsensi)
  status!: StatusAbsensi;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  keterangan?: string;
}

export class BulkAbsensiDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BulkAbsensiItemDto)
  items!: BulkAbsensiItemDto[];
}
