import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../auth/scope.service';
import { AuthUser } from '../auth/auth.types';
import { StorageService, UploadedFilePayload } from '../storage/storage.service';
import {
  CreateKegiatanDto,
  CreateSesiDto,
  ListKegiatanQueryDto,
  UpdateKegiatanDto,
  UpdateSesiDto,
} from './kegiatan.dto';

export interface SesiWithUrls {
  id: string;
  kegiatanId: string;
  tanggal: Date;
  lokasi: string | null;
  pemimpinMateri: string | null;
  catatan: string | null;
  dokumentasiKeys: string[];
  dokumentasiUrls: string[];
  createdAt: Date;
  updatedAt: Date;
  _count?: { absensi: number };
}

@Injectable()
export class KegiatanService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: ScopeService,
    private readonly storageService: StorageService,
  ) {}

  private async attachDokumentasiUrls<
    T extends { dokumentasiKeys: string[] },
  >(sesi: T): Promise<T & { dokumentasiUrls: string[] }> {
    const urls = await Promise.all(
      sesi.dokumentasiKeys.map(async (key) => {
        try {
          return await this.storageService.getPresignedUrl(key);
        } catch {
          return '';
        }
      }),
    );
    return {
      ...sesi,
      dokumentasiUrls: urls.filter(Boolean),
    };
  }

  async findAll(user: AuthUser, query: ListKegiatanQueryDto) {
    const scope = this.scopeService.resolveScopeFilter(user, {
      wilayahId: query.wilayahId,
      cabangId: query.cabangId,
    });

    const where: Prisma.KegiatanWhereInput = {};
    if (scope.cabangId) {
      where.cabangId = scope.cabangId;
    } else if (scope.wilayahId) {
      where.cabang = { wilayahId: scope.wilayahId };
    }

    if (query.kategori) {
      where.kategori = query.kategori;
    }
    if (query.targetGender) {
      where.targetGender = query.targetGender;
    }
    if (query.search?.trim()) {
      const q = query.search.trim();
      where.OR = [
        { nama: { contains: q, mode: 'insensitive' } },
        { deskripsi: { contains: q, mode: 'insensitive' } },
      ];
    }

    return this.prisma.kegiatan.findMany({
      where,
      include: {
        cabang: {
          select: {
            id: true,
            nama: true,
            wilayahId: true,
            wilayah: { select: { id: true, nama: true } },
          },
        },
        _count: { select: { sesi: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  async findOne(user: AuthUser, id: string) {
    const kegiatan = await this.prisma.kegiatan.findUnique({
      where: { id },
      include: {
        cabang: {
          select: {
            id: true,
            nama: true,
            wilayahId: true,
            wilayah: { select: { id: true, nama: true } },
          },
        },
        sesi: {
          include: { _count: { select: { absensi: true } } },
          orderBy: { tanggal: 'desc' },
        },
      },
    });
    if (!kegiatan) {
      throw new NotFoundException('Kegiatan tidak ditemukan.');
    }

    await this.scopeService.assertCanAccessCabang(user, kegiatan.cabangId);

    const sesiWithUrls = await Promise.all(
      kegiatan.sesi.map((s) => this.attachDokumentasiUrls(s)),
    );

    return {
      ...kegiatan,
      sesi: sesiWithUrls,
    };
  }

  async create(user: AuthUser, dto: CreateKegiatanDto) {
    await this.scopeService.assertCanAccessCabang(user, dto.cabangId);
    const cabang = await this.prisma.cabangRef.findUnique({
      where: { id: dto.cabangId },
      select: { id: true },
    });
    if (!cabang) {
      throw new BadRequestException('Cabang tidak ditemukan.');
    }

    return this.prisma.kegiatan.create({
      data: {
        cabangId: dto.cabangId,
        nama: dto.nama.trim(),
        kategori: dto.kategori,
        deskripsi: dto.deskripsi?.trim() || null,
        targetGender: dto.targetGender ?? null,
        isRutin: dto.isRutin ?? true,
      },
      include: {
        cabang: {
          select: {
            id: true,
            nama: true,
            wilayahId: true,
            wilayah: { select: { id: true, nama: true } },
          },
        },
        _count: { select: { sesi: true } },
      },
    });
  }

  async update(user: AuthUser, id: string, dto: UpdateKegiatanDto) {
    const existing = await this.prisma.kegiatan.findUnique({
      where: { id },
      select: { id: true, cabangId: true },
    });
    if (!existing) {
      throw new NotFoundException('Kegiatan tidak ditemukan.');
    }

    await this.scopeService.assertCanAccessCabang(user, existing.cabangId);
    if (dto.cabangId && dto.cabangId !== existing.cabangId) {
      await this.scopeService.assertCanAccessCabang(user, dto.cabangId);
    }

    return this.prisma.kegiatan.update({
      where: { id },
      data: {
        ...(dto.cabangId !== undefined ? { cabangId: dto.cabangId } : {}),
        ...(dto.nama !== undefined ? { nama: dto.nama.trim() } : {}),
        ...(dto.kategori !== undefined ? { kategori: dto.kategori } : {}),
        ...(dto.deskripsi !== undefined
          ? { deskripsi: dto.deskripsi?.trim() || null }
          : {}),
        ...(dto.targetGender !== undefined
          ? { targetGender: dto.targetGender }
          : {}),
        ...(dto.isRutin !== undefined ? { isRutin: dto.isRutin } : {}),
      },
      include: {
        cabang: {
          select: {
            id: true,
            nama: true,
            wilayahId: true,
            wilayah: { select: { id: true, nama: true } },
          },
        },
        _count: { select: { sesi: true } },
      },
    });
  }

  async remove(user: AuthUser, id: string): Promise<{ message: string }> {
    const existing = await this.prisma.kegiatan.findUnique({
      where: { id },
      select: { id: true, cabangId: true },
    });
    if (!existing) {
      throw new NotFoundException('Kegiatan tidak ditemukan.');
    }

    await this.scopeService.assertCanAccessCabang(user, existing.cabangId);
    await this.prisma.kegiatan.delete({ where: { id } });
    return { message: 'Kegiatan berhasil dihapus.' };
  }

  async findSesiByKegiatan(
    user: AuthUser,
    kegiatanId: string,
  ): Promise<SesiWithUrls[]> {
    const kegiatan = await this.prisma.kegiatan.findUnique({
      where: { id: kegiatanId },
      select: { id: true, cabangId: true },
    });
    if (!kegiatan) {
      throw new NotFoundException('Kegiatan tidak ditemukan.');
    }
    await this.scopeService.assertCanAccessCabang(user, kegiatan.cabangId);

    const sesiList = await this.prisma.sesiKegiatan.findMany({
      where: { kegiatanId },
      include: { _count: { select: { absensi: true } } },
      orderBy: { tanggal: 'desc' },
    });

    return Promise.all(sesiList.map((s) => this.attachDokumentasiUrls(s)));
  }

  async createSesi(
    user: AuthUser,
    kegiatanId: string,
    dto: CreateSesiDto,
  ): Promise<SesiWithUrls> {
    const kegiatan = await this.prisma.kegiatan.findUnique({
      where: { id: kegiatanId },
      select: { id: true, cabangId: true },
    });
    if (!kegiatan) {
      throw new NotFoundException('Kegiatan tidak ditemukan.');
    }
    await this.scopeService.assertCanAccessCabang(user, kegiatan.cabangId);

    const created = await this.prisma.sesiKegiatan.create({
      data: {
        kegiatanId,
        tanggal: new Date(dto.tanggal),
        lokasi: dto.lokasi?.trim() || null,
        pemimpinMateri: dto.pemimpinMateri?.trim() || null,
        catatan: dto.catatan?.trim() || null,
      },
      include: { _count: { select: { absensi: true } } },
    });

    return this.attachDokumentasiUrls(created);
  }

  async updateSesi(
    user: AuthUser,
    kegiatanId: string,
    sesiId: string,
    dto: UpdateSesiDto,
  ): Promise<SesiWithUrls> {
    const sesi = await this.prisma.sesiKegiatan.findFirst({
      where: { id: sesiId, kegiatanId },
      include: { kegiatan: { select: { cabangId: true } } },
    });
    if (!sesi) {
      throw new NotFoundException('Sesi kegiatan tidak ditemukan.');
    }
    await this.scopeService.assertCanAccessCabang(user, sesi.kegiatan.cabangId);

    const updated = await this.prisma.sesiKegiatan.update({
      where: { id: sesiId },
      data: {
        ...(dto.tanggal !== undefined ? { tanggal: new Date(dto.tanggal) } : {}),
        ...(dto.lokasi !== undefined
          ? { lokasi: dto.lokasi?.trim() || null }
          : {}),
        ...(dto.pemimpinMateri !== undefined
          ? { pemimpinMateri: dto.pemimpinMateri?.trim() || null }
          : {}),
        ...(dto.catatan !== undefined
          ? { catatan: dto.catatan?.trim() || null }
          : {}),
      },
      include: { _count: { select: { absensi: true } } },
    });

    return this.attachDokumentasiUrls(updated);
  }

  async removeSesi(
    user: AuthUser,
    kegiatanId: string,
    sesiId: string,
  ): Promise<{ message: string }> {
    const sesi = await this.prisma.sesiKegiatan.findFirst({
      where: { id: sesiId, kegiatanId },
      include: { kegiatan: { select: { cabangId: true } } },
    });
    if (!sesi) {
      throw new NotFoundException('Sesi kegiatan tidak ditemukan.');
    }
    await this.scopeService.assertCanAccessCabang(user, sesi.kegiatan.cabangId);

    await this.prisma.sesiKegiatan.delete({ where: { id: sesiId } });
    for (const key of sesi.dokumentasiKeys) {
      await this.storageService.deleteFile(key).catch(() => undefined);
    }

    return { message: 'Sesi kegiatan berhasil dihapus.' };
  }

  async uploadDokumentasi(
    user: AuthUser,
    kegiatanId: string,
    sesiId: string,
    file: UploadedFilePayload,
  ): Promise<SesiWithUrls> {
    const sesi = await this.prisma.sesiKegiatan.findFirst({
      where: { id: sesiId, kegiatanId },
      include: { kegiatan: { select: { cabangId: true } } },
    });
    if (!sesi) {
      throw new NotFoundException('Sesi kegiatan tidak ditemukan.');
    }
    await this.scopeService.assertCanAccessCabang(user, sesi.kegiatan.cabangId);

    const uploaded = await this.storageService.uploadFile(
      file,
      'dokumentasi',
      'image',
    );

    const updated = await this.prisma.sesiKegiatan.update({
      where: { id: sesiId },
      data: {
        dokumentasiKeys: { push: uploaded.key },
      },
      include: { _count: { select: { absensi: true } } },
    });

    return this.attachDokumentasiUrls(updated);
  }
}
