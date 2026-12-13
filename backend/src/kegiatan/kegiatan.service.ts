import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataScope, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScopedCabangFilter, ScopeService } from '../auth/scope.service';
import { AuthUser } from '../auth/auth.types';
import { StorageService, UploadedFilePayload } from '../storage/storage.service';
import {
  CreateKegiatanDto,
  CreateSesiDto,
  KegiatanDetailQueryDto,
  ListKegiatanQueryDto,
  UpdateKegiatanDto,
  UpdateSesiDto,
} from './kegiatan.dto';

const CABANG_SELECT = {
  id: true,
  nama: true,
  wilayahId: true,
  wilayah: { select: { id: true, nama: true } },
} satisfies Prisma.CabangRefSelect;

export interface SesiWithUrls {
  id: string;
  kegiatanId: string;
  cabangId: string;
  tanggal: Date;
  lokasi: string | null;
  pemimpinMateri: string | null;
  catatan: string | null;
  dokumentasiKeys: string[];
  dokumentasiUrls: string[];
  createdAt: Date;
  updatedAt: Date;
  cabang?: {
    id: string;
    nama: string;
    wilayahId: string | null;
    wilayah: { id: string; nama: string } | null;
  };
  _count?: { absensi: number };
}

const MASTER_FORBIDDEN_MESSAGE =
  'Master kegiatan dakwah hanya dapat dikelola oleh admin pusat.';

function buildSesiScopeWhere(
  scope: ScopedCabangFilter,
): Prisma.SesiKegiatanWhereInput {
  if (scope.cabangId) {
    return { cabangId: scope.cabangId };
  }
  if (scope.wilayahId) {
    return { cabang: { wilayahId: scope.wilayahId } };
  }
  return {};
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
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

  /**
   * Daftar master kegiatan berlaku untuk semua cabang. Jumlah sesi dihitung
   * sesuai cakupan data user (dan filter wilayah/cabang yang diminta).
   */
  async findAll(user: AuthUser, query: ListKegiatanQueryDto) {
    const scope = this.scopeService.resolveScopeFilter(user, {
      wilayahId: query.wilayahId,
      cabangId: query.cabangId,
    });
    const sesiWhere = buildSesiScopeWhere(scope);

    const where: Prisma.KegiatanWhereInput = {};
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
        _count: { select: { sesi: { where: sesiWhere } } },
      },
      orderBy: [{ nama: 'asc' }],
    });
  }

  async findOne(user: AuthUser, id: string, query: KegiatanDetailQueryDto) {
    const scope = this.scopeService.resolveScopeFilter(user, {
      wilayahId: query.wilayahId,
      cabangId: query.cabangId,
    });

    const kegiatan = await this.prisma.kegiatan.findUnique({ where: { id } });
    if (!kegiatan) {
      throw new NotFoundException('Kegiatan tidak ditemukan.');
    }

    const sesi = await this.prisma.sesiKegiatan.findMany({
      where: { kegiatanId: id, ...buildSesiScopeWhere(scope) },
      include: {
        cabang: { select: CABANG_SELECT },
        _count: { select: { absensi: true } },
      },
      orderBy: { tanggal: 'desc' },
    });

    const sesiWithUrls = await Promise.all(
      sesi.map((s) => this.attachDokumentasiUrls(s)),
    );

    return {
      ...kegiatan,
      sesi: sesiWithUrls,
    };
  }

  async create(user: AuthUser, dto: CreateKegiatanDto) {
    this.scopeService.assertGlobalScope(user, MASTER_FORBIDDEN_MESSAGE);

    try {
      return await this.prisma.kegiatan.create({
        data: {
          nama: dto.nama.trim(),
          kategori: dto.kategori,
          deskripsi: dto.deskripsi?.trim() || null,
          targetGender: dto.targetGender ?? null,
          isRutin: dto.isRutin ?? true,
        },
        include: { _count: { select: { sesi: true } } },
      });
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Nama kegiatan sudah digunakan.');
      }
      throw error;
    }
  }

  async update(user: AuthUser, id: string, dto: UpdateKegiatanDto) {
    this.scopeService.assertGlobalScope(user, MASTER_FORBIDDEN_MESSAGE);

    const existing = await this.prisma.kegiatan.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Kegiatan tidak ditemukan.');
    }

    try {
      return await this.prisma.kegiatan.update({
        where: { id },
        data: {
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
        include: { _count: { select: { sesi: true } } },
      });
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Nama kegiatan sudah digunakan.');
      }
      throw error;
    }
  }

  async remove(user: AuthUser, id: string): Promise<{ message: string }> {
    this.scopeService.assertGlobalScope(user, MASTER_FORBIDDEN_MESSAGE);

    const existing = await this.prisma.kegiatan.findUnique({
      where: { id },
      select: { id: true, _count: { select: { sesi: true } } },
    });
    if (!existing) {
      throw new NotFoundException('Kegiatan tidak ditemukan.');
    }
    if (existing._count.sesi > 0) {
      throw new BadRequestException(
        'Kegiatan tidak dapat dihapus karena sudah memiliki sesi pelaksanaan di cabang.',
      );
    }

    await this.prisma.kegiatan.delete({ where: { id } });
    return { message: 'Kegiatan berhasil dihapus.' };
  }

  async findSesiByKegiatan(
    user: AuthUser,
    kegiatanId: string,
    query: KegiatanDetailQueryDto,
  ): Promise<SesiWithUrls[]> {
    const scope = this.scopeService.resolveScopeFilter(user, {
      wilayahId: query.wilayahId,
      cabangId: query.cabangId,
    });

    const kegiatan = await this.prisma.kegiatan.findUnique({
      where: { id: kegiatanId },
      select: { id: true },
    });
    if (!kegiatan) {
      throw new NotFoundException('Kegiatan tidak ditemukan.');
    }

    const sesiList = await this.prisma.sesiKegiatan.findMany({
      where: { kegiatanId, ...buildSesiScopeWhere(scope) },
      include: {
        cabang: { select: CABANG_SELECT },
        _count: { select: { absensi: true } },
      },
      orderBy: { tanggal: 'desc' },
    });

    return Promise.all(sesiList.map((s) => this.attachDokumentasiUrls(s)));
  }

  /**
   * Cabang tujuan sesi: akun scope CABANG selalu memakai cabangnya sendiri,
   * akun scope ALL/WILAYAH wajib memilih cabang yang masih dalam cakupannya.
   */
  private async resolveTargetCabangId(
    user: AuthUser,
    requestedCabangId?: string,
  ): Promise<string> {
    const cabangId =
      user.dataScope === DataScope.CABANG
        ? (requestedCabangId ?? user.cabangId ?? undefined)
        : requestedCabangId;

    if (!cabangId) {
      throw new BadRequestException(
        'Cabang pelaksana sesi wajib dipilih.',
      );
    }

    await this.scopeService.assertCanAccessCabang(user, cabangId);

    const cabang = await this.prisma.cabangRef.findUnique({
      where: { id: cabangId },
      select: { id: true },
    });
    if (!cabang) {
      throw new BadRequestException('Cabang tidak ditemukan.');
    }
    return cabang.id;
  }

  async createSesi(
    user: AuthUser,
    kegiatanId: string,
    dto: CreateSesiDto,
  ): Promise<SesiWithUrls> {
    const kegiatan = await this.prisma.kegiatan.findUnique({
      where: { id: kegiatanId },
      select: { id: true },
    });
    if (!kegiatan) {
      throw new NotFoundException('Kegiatan tidak ditemukan.');
    }

    const cabangId = await this.resolveTargetCabangId(user, dto.cabangId);

    const created = await this.prisma.sesiKegiatan.create({
      data: {
        kegiatanId,
        cabangId,
        tanggal: new Date(dto.tanggal),
        lokasi: dto.lokasi?.trim() || null,
        pemimpinMateri: dto.pemimpinMateri?.trim() || null,
        catatan: dto.catatan?.trim() || null,
      },
      include: {
        cabang: { select: CABANG_SELECT },
        _count: { select: { absensi: true } },
      },
    });

    return this.attachDokumentasiUrls(created);
  }

  private async findSesiInScope(
    user: AuthUser,
    kegiatanId: string,
    sesiId: string,
  ) {
    const sesi = await this.prisma.sesiKegiatan.findFirst({
      where: { id: sesiId, kegiatanId },
    });
    if (!sesi) {
      throw new NotFoundException('Sesi kegiatan tidak ditemukan.');
    }
    await this.scopeService.assertCanAccessCabang(user, sesi.cabangId);
    return sesi;
  }

  async updateSesi(
    user: AuthUser,
    kegiatanId: string,
    sesiId: string,
    dto: UpdateSesiDto,
  ): Promise<SesiWithUrls> {
    await this.findSesiInScope(user, kegiatanId, sesiId);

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
      include: {
        cabang: { select: CABANG_SELECT },
        _count: { select: { absensi: true } },
      },
    });

    return this.attachDokumentasiUrls(updated);
  }

  async removeSesi(
    user: AuthUser,
    kegiatanId: string,
    sesiId: string,
  ): Promise<{ message: string }> {
    const sesi = await this.findSesiInScope(user, kegiatanId, sesiId);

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
    await this.findSesiInScope(user, kegiatanId, sesiId);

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
      include: {
        cabang: { select: CABANG_SELECT },
        _count: { select: { absensi: true } },
      },
    });

    return this.attachDokumentasiUrls(updated);
  }
}
