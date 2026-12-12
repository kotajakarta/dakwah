import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Gender,
  Prisma,
  StatusNikah,
  StatusPasangan,
  StatusTekamul,
  StatusZikir,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../auth/scope.service';
import { AuthUser } from '../auth/auth.types';
import { StorageService, UploadedFilePayload } from '../storage/storage.service';
import {
  CreateAnggotaDto,
  ListAnggotaQueryDto,
  UpdateAnggotaDto,
} from './anggota.dto';

export interface AnggotaWithPhoto {
  id: string;
  cabangId: string;
  nomorInduk: string | null;
  namaLengkap: string;
  gender: Gender;
  noHp: string | null;
  alamat: string | null;
  tanggalLahir: Date | null;
  statusTekamul: StatusTekamul;
  statusZikir: StatusZikir;
  statusNikah: StatusNikah;
  namaPasangan: string | null;
  statusPasangan: StatusPasangan | null;
  fotoKey: string | null;
  fotoUrl: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  cabang: {
    id: string;
    nama: string;
    wilayahId: string | null;
    wilayah: { id: string; nama: string } | null;
  };
}

const ANGGOTA_INCLUDE = {
  cabang: {
    select: {
      id: true,
      nama: true,
      wilayahId: true,
      wilayah: { select: { id: true, nama: true } },
    },
  },
} satisfies Prisma.AnggotaInclude;

@Injectable()
export class AnggotaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: ScopeService,
    private readonly storageService: StorageService,
  ) {}

  private async attachFotoUrl<
    T extends { fotoKey: string | null },
  >(item: T): Promise<T & { fotoUrl: string | null }> {
    if (!item.fotoKey) {
      return { ...item, fotoUrl: null };
    }
    try {
      const fotoUrl = await this.storageService.getPresignedUrl(item.fotoKey);
      return { ...item, fotoUrl };
    } catch {
      return { ...item, fotoUrl: null };
    }
  }

  async findAll(
    user: AuthUser,
    query: ListAnggotaQueryDto,
  ): Promise<{
    data: AnggotaWithPhoto[];
    meta: { total: number; page: number; limit: number; totalPages: number };
  }> {
    const scope = this.scopeService.resolveScopeFilter(user, {
      wilayahId: query.wilayahId,
      cabangId: query.cabangId,
    });

    const where: Prisma.AnggotaWhereInput = {};
    if (scope.cabangId) {
      where.cabangId = scope.cabangId;
    } else if (scope.wilayahId) {
      where.cabang = { wilayahId: scope.wilayahId };
    }

    if (query.gender) {
      where.gender = query.gender;
    }

    if (query.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { namaLengkap: { contains: q, mode: 'insensitive' } },
        { nomorInduk: { contains: q, mode: 'insensitive' } },
        { noHp: { contains: q, mode: 'insensitive' } },
      ];
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const [rows, total] = await Promise.all([
      this.prisma.anggota.findMany({
        where,
        include: ANGGOTA_INCLUDE,
        orderBy: [{ namaLengkap: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.anggota.count({ where }),
    ]);

    const data = await Promise.all(rows.map((row) => this.attachFotoUrl(row)));

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async findOne(user: AuthUser, id: string): Promise<AnggotaWithPhoto> {
    const anggota = await this.prisma.anggota.findUnique({
      where: { id },
      include: ANGGOTA_INCLUDE,
    });
    if (!anggota) {
      throw new NotFoundException('Data anggota tidak ditemukan.');
    }

    await this.scopeService.assertCanAccessCabang(user, anggota.cabangId);
    return this.attachFotoUrl(anggota);
  }

  async create(
    user: AuthUser,
    dto: CreateAnggotaDto,
  ): Promise<AnggotaWithPhoto> {
    await this.scopeService.assertCanAccessCabang(user, dto.cabangId);

    const cabang = await this.prisma.cabangRef.findUnique({
      where: { id: dto.cabangId },
      select: { id: true },
    });
    if (!cabang) {
      throw new BadRequestException('Cabang tidak ditemukan.');
    }

    const nomorInduk = dto.nomorInduk?.trim() || null;
    if (nomorInduk) {
      const dup = await this.prisma.anggota.findUnique({
        where: { nomorInduk },
        select: { id: true },
      });
      if (dup) {
        throw new ConflictException('Nomor induk sudah digunakan anggota lain.');
      }
    }

    const statusNikah = dto.statusNikah ?? StatusNikah.BELUM_MENIKAH;
    const isAkhwatMenikah =
      dto.gender === Gender.AKHWAT && statusNikah === StatusNikah.SUDAH_MENIKAH;

    const created = await this.prisma.anggota.create({
      data: {
        cabangId: dto.cabangId,
        nomorInduk,
        namaLengkap: dto.namaLengkap.trim(),
        gender: dto.gender,
        noHp: dto.noHp?.trim() || null,
        alamat: dto.alamat?.trim() || null,
        tanggalLahir: dto.tanggalLahir ? new Date(dto.tanggalLahir) : null,
        statusTekamul: dto.statusTekamul ?? StatusTekamul.TIDAK_TEKAMUL,
        statusZikir: dto.statusZikir ?? StatusZikir.BELUM_KEDUANYA,
        statusNikah,
        namaPasangan: isAkhwatMenikah
          ? dto.namaPasangan?.trim() || null
          : null,
        statusPasangan: isAkhwatMenikah ? (dto.statusPasangan ?? null) : null,
        isActive: dto.isActive ?? true,
      },
      include: ANGGOTA_INCLUDE,
    });

    return this.attachFotoUrl(created);
  }

  async update(
    user: AuthUser,
    id: string,
    dto: UpdateAnggotaDto,
  ): Promise<AnggotaWithPhoto> {
    const existing = await this.prisma.anggota.findUnique({
      where: { id },
      select: {
        id: true,
        cabangId: true,
        nomorInduk: true,
        gender: true,
        statusNikah: true,
        namaPasangan: true,
        statusPasangan: true,
      },
    });
    if (!existing) {
      throw new NotFoundException('Data anggota tidak ditemukan.');
    }

    await this.scopeService.assertCanAccessCabang(user, existing.cabangId);
    if (dto.cabangId && dto.cabangId !== existing.cabangId) {
      await this.scopeService.assertCanAccessCabang(user, dto.cabangId);
    }

    let nomorIndukUpdate: string | null | undefined = undefined;
    if (dto.nomorInduk !== undefined) {
      const trimmed = dto.nomorInduk?.trim() || null;
      if (trimmed && trimmed !== existing.nomorInduk) {
        const dup = await this.prisma.anggota.findUnique({
          where: { nomorInduk: trimmed },
          select: { id: true },
        });
        if (dup) {
          throw new ConflictException(
            'Nomor induk sudah digunakan anggota lain.',
          );
        }
      }
      nomorIndukUpdate = trimmed;
    }

    const effectiveGender = dto.gender ?? existing.gender;
    const effectiveStatusNikah = dto.statusNikah ?? existing.statusNikah;
    const isAkhwatMenikah =
      effectiveGender === Gender.AKHWAT &&
      effectiveStatusNikah === StatusNikah.SUDAH_MENIKAH;

    const nextNamaPasangan = isAkhwatMenikah
      ? dto.namaPasangan !== undefined
        ? dto.namaPasangan?.trim() || null
        : existing.namaPasangan
      : null;

    const nextStatusPasangan = isAkhwatMenikah
      ? dto.statusPasangan !== undefined
        ? dto.statusPasangan
        : existing.statusPasangan
      : null;

    const updated = await this.prisma.anggota.update({
      where: { id },
      data: {
        ...(dto.cabangId !== undefined ? { cabangId: dto.cabangId } : {}),
        ...(nomorIndukUpdate !== undefined
          ? { nomorInduk: nomorIndukUpdate }
          : {}),
        ...(dto.namaLengkap !== undefined
          ? { namaLengkap: dto.namaLengkap.trim() }
          : {}),
        ...(dto.gender !== undefined ? { gender: dto.gender } : {}),
        ...(dto.noHp !== undefined ? { noHp: dto.noHp?.trim() || null } : {}),
        ...(dto.alamat !== undefined
          ? { alamat: dto.alamat?.trim() || null }
          : {}),
        ...(dto.tanggalLahir !== undefined
          ? {
              tanggalLahir: dto.tanggalLahir
                ? new Date(dto.tanggalLahir)
                : null,
            }
          : {}),
        ...(dto.statusTekamul !== undefined
          ? { statusTekamul: dto.statusTekamul }
          : {}),
        ...(dto.statusZikir !== undefined
          ? { statusZikir: dto.statusZikir }
          : {}),
        ...(dto.statusNikah !== undefined
          ? { statusNikah: dto.statusNikah }
          : {}),
        namaPasangan: nextNamaPasangan,
        statusPasangan: nextStatusPasangan,
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
      include: ANGGOTA_INCLUDE,
    });

    return this.attachFotoUrl(updated);
  }

  async uploadFoto(
    user: AuthUser,
    id: string,
    file: UploadedFilePayload,
  ): Promise<AnggotaWithPhoto> {
    const existing = await this.prisma.anggota.findUnique({
      where: { id },
      select: { id: true, cabangId: true, fotoKey: true },
    });
    if (!existing) {
      throw new NotFoundException('Data anggota tidak ditemukan.');
    }

    await this.scopeService.assertCanAccessCabang(user, existing.cabangId);

    const uploaded = await this.storageService.uploadFile(
      file,
      'anggota',
      'image',
    );

    const updated = await this.prisma.anggota.update({
      where: { id },
      data: { fotoKey: uploaded.key },
      include: ANGGOTA_INCLUDE,
    });

    if (existing.fotoKey) {
      await this.storageService.deleteFile(existing.fotoKey).catch(() => undefined);
    }

    return this.attachFotoUrl(updated);
  }

  async remove(user: AuthUser, id: string): Promise<{ message: string }> {
    const existing = await this.prisma.anggota.findUnique({
      where: { id },
      select: { id: true, cabangId: true, fotoKey: true },
    });
    if (!existing) {
      throw new NotFoundException('Data anggota tidak ditemukan.');
    }

    await this.scopeService.assertCanAccessCabang(user, existing.cabangId);

    await this.prisma.anggota.delete({ where: { id } });
    if (existing.fotoKey) {
      await this.storageService.deleteFile(existing.fotoKey).catch(() => undefined);
    }

    return { message: 'Data anggota berhasil dihapus.' };
  }
}
