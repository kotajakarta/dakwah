import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Gender, Prisma, StatusAbsensi } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../auth/scope.service';
import { AuthUser } from '../auth/auth.types';
import { BulkAbsensiDto } from './absensi.dto';

export interface AbsensiPesertaItem {
  anggota: {
    id: string;
    nomorInduk: string | null;
    namaLengkap: string;
    gender: Gender;
    noHp: string | null;
    isActive: boolean;
  };
  absensi: {
    id: string;
    status: StatusAbsensi;
    waktuCheckIn: Date | null;
    keterangan: string | null;
    updatedAt: Date;
  } | null;
}

export interface AbsensiSesiResponse {
  sesi: {
    id: string;
    kegiatanId: string;
    tanggal: Date;
    lokasi: string | null;
    pemimpinMateri: string | null;
    catatan: string | null;
    kegiatan: {
      id: string;
      nama: string;
      kategori: string;
      targetGender: Gender | null;
      cabangId: string;
      cabang: {
        id: string;
        nama: string;
        wilayah: { id: string; nama: string } | null;
      };
    };
  };
  ringkasan: {
    totalPeserta: number;
    hadir: number;
    izin: number;
    sakit: number;
    alpha: number;
    belumDicatat: number;
  };
  items: AbsensiPesertaItem[];
}

@Injectable()
export class AbsensiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: ScopeService,
  ) {}

  async getBySesi(
    user: AuthUser,
    sesiId: string,
  ): Promise<AbsensiSesiResponse> {
    const sesi = await this.prisma.sesiKegiatan.findUnique({
      where: { id: sesiId },
      include: {
        kegiatan: {
          include: {
            cabang: {
              select: {
                id: true,
                nama: true,
                wilayah: { select: { id: true, nama: true } },
              },
            },
          },
        },
      },
    });

    if (!sesi) {
      throw new NotFoundException('Sesi kegiatan tidak ditemukan.');
    }

    await this.scopeService.assertCanAccessCabang(user, sesi.kegiatan.cabangId);

    const anggotaWhere: Prisma.AnggotaWhereInput = {
      cabangId: sesi.kegiatan.cabangId,
      isActive: true,
      ...(sesi.kegiatan.targetGender
        ? { gender: sesi.kegiatan.targetGender }
        : {}),
    };

    const [anggotaList, existingAbsensi] = await Promise.all([
      this.prisma.anggota.findMany({
        where: anggotaWhere,
        select: {
          id: true,
          nomorInduk: true,
          namaLengkap: true,
          gender: true,
          noHp: true,
          isActive: true,
        },
        orderBy: [{ namaLengkap: 'asc' }],
      }),
      this.prisma.absensi.findMany({
        where: { sesiKegiatanId: sesiId },
        include: {
          anggota: {
            select: {
              id: true,
              nomorInduk: true,
              namaLengkap: true,
              gender: true,
              noHp: true,
              isActive: true,
            },
          },
        },
      }),
    ]);

    const absensiByAnggota = new Map(
      existingAbsensi.map((row) => [row.anggotaId, row]),
    );

    const mergedAnggotaMap = new Map(anggotaList.map((a) => [a.id, a]));
    for (const row of existingAbsensi) {
      if (!mergedAnggotaMap.has(row.anggotaId)) {
        mergedAnggotaMap.set(row.anggotaId, row.anggota);
      }
    }

    const sortedAnggota = Array.from(mergedAnggotaMap.values()).sort((a, b) =>
      a.namaLengkap.localeCompare(b.namaLengkap, 'id'),
    );

    let hadir = 0;
    let izin = 0;
    let sakit = 0;
    let alpha = 0;
    let belumDicatat = 0;

    const items: AbsensiPesertaItem[] = sortedAnggota.map((anggota) => {
      const record = absensiByAnggota.get(anggota.id);
      if (!record) {
        belumDicatat += 1;
        return { anggota, absensi: null };
      }

      if (record.status === StatusAbsensi.HADIR) hadir += 1;
      else if (record.status === StatusAbsensi.IZIN) izin += 1;
      else if (record.status === StatusAbsensi.SAKIT) sakit += 1;
      else if (record.status === StatusAbsensi.ALPHA) alpha += 1;

      return {
        anggota,
        absensi: {
          id: record.id,
          status: record.status,
          waktuCheckIn: record.waktuCheckIn,
          keterangan: record.keterangan,
          updatedAt: record.updatedAt,
        },
      };
    });

    return {
      sesi: {
        id: sesi.id,
        kegiatanId: sesi.kegiatanId,
        tanggal: sesi.tanggal,
        lokasi: sesi.lokasi,
        pemimpinMateri: sesi.pemimpinMateri,
        catatan: sesi.catatan,
        kegiatan: {
          id: sesi.kegiatan.id,
          nama: sesi.kegiatan.nama,
          kategori: sesi.kegiatan.kategori,
          targetGender: sesi.kegiatan.targetGender,
          cabangId: sesi.kegiatan.cabangId,
          cabang: sesi.kegiatan.cabang,
        },
      },
      ringkasan: {
        totalPeserta: items.length,
        hadir,
        izin,
        sakit,
        alpha,
        belumDicatat,
      },
      items,
    };
  }

  async bulkUpsert(
    user: AuthUser,
    sesiId: string,
    dto: BulkAbsensiDto,
  ): Promise<AbsensiSesiResponse> {
    const sesi = await this.prisma.sesiKegiatan.findUnique({
      where: { id: sesiId },
      include: {
        kegiatan: {
          select: {
            id: true,
            cabangId: true,
            targetGender: true,
          },
        },
      },
    });

    if (!sesi) {
      throw new NotFoundException('Sesi kegiatan tidak ditemukan.');
    }

    await this.scopeService.assertCanAccessCabang(user, sesi.kegiatan.cabangId);

    const uniqueIds = Array.from(new Set(dto.items.map((i) => i.anggotaId)));
    const validAnggota = await this.prisma.anggota.findMany({
      where: {
        id: { in: uniqueIds },
        cabangId: sesi.kegiatan.cabangId,
        ...(sesi.kegiatan.targetGender
          ? { gender: sesi.kegiatan.targetGender }
          : {}),
      },
      select: { id: true },
    });

    if (validAnggota.length !== uniqueIds.length) {
      throw new BadRequestException(
        'Terdapat anggota yang tidak sesuai dengan cabang atau target gender kegiatan ini.',
      );
    }

    const now = new Date();
    const dedupedItems = new Map(dto.items.map((item) => [item.anggotaId, item]));

    await this.prisma.$transaction(
      Array.from(dedupedItems.values()).map((item) =>
        this.prisma.absensi.upsert({
          where: {
            sesiKegiatanId_anggotaId: {
              sesiKegiatanId: sesiId,
              anggotaId: item.anggotaId,
            },
          },
          create: {
            sesiKegiatanId: sesiId,
            anggotaId: item.anggotaId,
            status: item.status,
            waktuCheckIn: item.status === StatusAbsensi.HADIR ? now : null,
            keterangan: item.keterangan?.trim() || null,
            dicatatOlehId: user.id,
          },
          update: {
            status: item.status,
            waktuCheckIn: item.status === StatusAbsensi.HADIR ? now : null,
            keterangan: item.keterangan?.trim() || null,
            dicatatOlehId: user.id,
          },
        }),
      ),
    );

    return this.getBySesi(user, sesiId);
  }
}
