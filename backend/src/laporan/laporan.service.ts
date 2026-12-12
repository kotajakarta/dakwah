import { Injectable } from '@nestjs/common';
import {
  Gender,
  KategoriKegiatan,
  Prisma,
  StatusAbsensi,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../auth/scope.service';
import { AuthUser } from '../auth/auth.types';
import { DashboardQueryDto, LaporanKehadiranQueryDto } from './laporan.dto';

interface StatusCounter {
  hadir: number;
  izin: number;
  sakit: number;
  alpha: number;
}

function emptyCounter(): StatusCounter {
  return { hadir: 0, izin: 0, sakit: 0, alpha: 0 };
}

function incrementCounter(counter: StatusCounter, status: StatusAbsensi): void {
  if (status === StatusAbsensi.HADIR) counter.hadir += 1;
  else if (status === StatusAbsensi.IZIN) counter.izin += 1;
  else if (status === StatusAbsensi.SAKIT) counter.sakit += 1;
  else if (status === StatusAbsensi.ALPHA) counter.alpha += 1;
}

function calcPersentase(counter: StatusCounter): {
  total: number;
  persentaseHadir: number;
} {
  const total = counter.hadir + counter.izin + counter.sakit + counter.alpha;
  const persentaseHadir =
    total > 0 ? Math.round((counter.hadir / total) * 1000) / 10 : 0;
  return { total, persentaseHadir };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

@Injectable()
export class LaporanService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeService: ScopeService,
  ) {}

  async getDashboard(user: AuthUser, query: DashboardQueryDto) {
    const scope = this.scopeService.resolveScopeFilter(user, {
      wilayahId: query.wilayahId,
      cabangId: query.cabangId,
    });

    const cabangWhere: Prisma.CabangRefWhereInput = { isActive: true };
    if (scope.cabangId) {
      cabangWhere.id = scope.cabangId;
    } else if (scope.wilayahId) {
      cabangWhere.wilayahId = scope.wilayahId;
    }

    const anggotaWhere: Prisma.AnggotaWhereInput = { isActive: true };
    const kegiatanWhere: Prisma.KegiatanWhereInput = {};
    if (scope.cabangId) {
      anggotaWhere.cabangId = scope.cabangId;
      kegiatanWhere.cabangId = scope.cabangId;
    } else if (scope.wilayahId) {
      anggotaWhere.cabang = { wilayahId: scope.wilayahId };
      kegiatanWhere.cabang = { wilayahId: scope.wilayahId };
    }

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

    const sesiScopeWhere: Prisma.SesiKegiatanWhereInput = scope.cabangId
      ? { kegiatan: { cabangId: scope.cabangId } }
      : scope.wilayahId
        ? { kegiatan: { cabang: { wilayahId: scope.wilayahId } } }
        : {};

    const [
      totalIkhwan,
      totalAkhwat,
      totalCabangAktif,
      totalWilayah,
      totalKegiatan,
      totalSesiBulanIni,
      absensiEnamBulan,
      sesiTerbaruRaw,
    ] = await Promise.all([
      this.prisma.anggota.count({
        where: { ...anggotaWhere, gender: Gender.IKHWAN },
      }),
      this.prisma.anggota.count({
        where: { ...anggotaWhere, gender: Gender.AKHWAT },
      }),
      this.prisma.cabangRef.count({ where: cabangWhere }),
      this.prisma.wilayahRef.count({
        where: scope.wilayahId ? { id: scope.wilayahId } : undefined,
      }),
      this.prisma.kegiatan.count({ where: kegiatanWhere }),
      this.prisma.sesiKegiatan.count({
        where: {
          ...sesiScopeWhere,
          tanggal: { gte: startOfMonth },
        },
      }),
      this.prisma.absensi.findMany({
        where: {
          sesiKegiatan: {
            ...sesiScopeWhere,
            tanggal: { gte: sixMonthsAgo },
          },
        },
        select: {
          status: true,
          sesiKegiatanId: true,
          sesiKegiatan: {
            select: {
              tanggal: true,
              kegiatan: {
                select: { kategori: true },
              },
            },
          },
        },
      }),
      this.prisma.sesiKegiatan.findMany({
        where: sesiScopeWhere,
        include: {
          kegiatan: {
            select: {
              id: true,
              nama: true,
              kategori: true,
              targetGender: true,
              cabang: {
                select: {
                  id: true,
                  nama: true,
                  wilayah: { select: { id: true, nama: true } },
                },
              },
            },
          },
          absensi: {
            select: { status: true },
          },
        },
        orderBy: { tanggal: 'desc' },
        take: 6,
      }),
    ]);

    const bulanIniCounter = emptyCounter();
    const kategoriMap = new Map<
      KategoriKegiatan,
      { counter: StatusCounter; sesiIds: Set<string> }
    >();
    const trenMap = new Map<string, StatusCounter>();

    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      trenMap.set(key, emptyCounter());
    }

    for (const row of absensiEnamBulan) {
      const tgl = row.sesiKegiatan.tanggal;
      if (tgl >= startOfMonth) {
        incrementCounter(bulanIniCounter, row.status);
      }

      const kategori = row.sesiKegiatan.kegiatan.kategori;
      const existingKat = kategoriMap.get(kategori) ?? {
        counter: emptyCounter(),
        sesiIds: new Set<string>(),
      };
      incrementCounter(existingKat.counter, row.status);
      existingKat.sesiIds.add(row.sesiKegiatanId);
      kategoriMap.set(kategori, existingKat);

      const monthKey = `${tgl.getFullYear()}-${String(tgl.getMonth() + 1).padStart(2, '0')}`;
      const existingMonth = trenMap.get(monthKey);
      if (existingMonth) {
        incrementCounter(existingMonth, row.status);
      }
    }

    const bulanIniStats = calcPersentase(bulanIniCounter);

    const kehadiranPerKategori = Object.values(KategoriKegiatan).map(
      (kategori) => {
        const entry = kategoriMap.get(kategori);
        const counter = entry?.counter ?? emptyCounter();
        const stats = calcPersentase(counter);
        return {
          kategori,
          totalSesi: entry?.sesiIds.size ?? 0,
          ...counter,
          totalCatatan: stats.total,
          persentaseHadir: stats.persentaseHadir,
        };
      },
    );

    const trenKehadiran = Array.from(trenMap.entries()).map(
      ([bulan, counter]) => {
        const stats = calcPersentase(counter);
        return {
          bulan,
          ...counter,
          total: stats.total,
          persentaseHadir: stats.persentaseHadir,
        };
      },
    );

    const sesiTerbaru = sesiTerbaruRaw.map((sesi) => {
      const counter = emptyCounter();
      for (const a of sesi.absensi) {
        incrementCounter(counter, a.status);
      }
      const stats = calcPersentase(counter);
      return {
        id: sesi.id,
        tanggal: sesi.tanggal,
        lokasi: sesi.lokasi,
        pemimpinMateri: sesi.pemimpinMateri,
        kegiatan: sesi.kegiatan,
        ...counter,
        totalCatatan: stats.total,
        persentaseHadir: stats.persentaseHadir,
      };
    });

    return {
      ringkasan: {
        totalIkhwan,
        totalAkhwat,
        totalAnggota: totalIkhwan + totalAkhwat,
        totalCabangAktif,
        totalWilayah,
        totalKegiatan,
        totalSesiBulanIni,
        persentaseKehadiranBulanIni: bulanIniStats.persentaseHadir,
      },
      kehadiranPerKategori,
      trenKehadiran,
      sesiTerbaru,
    };
  }

  async getLaporanKehadiran(user: AuthUser, query: LaporanKehadiranQueryDto) {
    const scope = this.scopeService.resolveScopeFilter(user, {
      wilayahId: query.wilayahId,
      cabangId: query.cabangId,
    });

    const tanggalFilter: Prisma.DateTimeFilter = {};
    if (query.tanggalMulai) {
      tanggalFilter.gte = new Date(query.tanggalMulai);
    }
    if (query.tanggalSelesai) {
      const end = new Date(query.tanggalSelesai);
      end.setHours(23, 59, 59, 999);
      tanggalFilter.lte = end;
    }

    const kegiatanWhere: Prisma.KegiatanWhereInput = {};
    if (scope.cabangId) {
      kegiatanWhere.cabangId = scope.cabangId;
    } else if (scope.wilayahId) {
      kegiatanWhere.cabang = { wilayahId: scope.wilayahId };
    }
    if (query.kegiatanId) {
      kegiatanWhere.id = query.kegiatanId;
    }
    if (query.kategori) {
      kegiatanWhere.kategori = query.kategori;
    }

    const where: Prisma.AbsensiWhereInput = {
      sesiKegiatan: {
        kegiatan: kegiatanWhere,
        ...(Object.keys(tanggalFilter).length > 0
          ? { tanggal: tanggalFilter }
          : {}),
      },
      ...(query.gender ? { anggota: { gender: query.gender } } : {}),
    };

    const records = await this.prisma.absensi.findMany({
      where,
      include: {
        anggota: {
          select: {
            id: true,
            nomorInduk: true,
            namaLengkap: true,
            gender: true,
            cabang: {
              select: {
                id: true,
                nama: true,
                wilayah: { select: { id: true, nama: true } },
              },
            },
          },
        },
        sesiKegiatan: {
          select: {
            id: true,
            tanggal: true,
            kegiatan: {
              select: {
                id: true,
                nama: true,
                kategori: true,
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
        },
      },
    });

    const totalCounter = emptyCounter();
    const sesiIdSet = new Set<string>();

    const anggotaMap = new Map<
      string,
      {
        anggotaId: string;
        nomorInduk: string | null;
        namaLengkap: string;
        gender: Gender;
        cabangNama: string;
        wilayahNama: string;
        counter: StatusCounter;
      }
    >();

    const kegiatanMap = new Map<
      string,
      {
        kegiatanId: string;
        nama: string;
        kategori: KategoriKegiatan;
        cabangNama: string;
        sesiIds: Set<string>;
        counter: StatusCounter;
      }
    >();

    const cabangMap = new Map<
      string,
      {
        cabangId: string;
        cabangNama: string;
        wilayahNama: string;
        sesiIds: Set<string>;
        counter: StatusCounter;
      }
    >();

    const wilayahMap = new Map<
      string,
      {
        wilayahId: string;
        wilayahNama: string;
        cabangIds: Set<string>;
        counter: StatusCounter;
      }
    >();

    for (const row of records) {
      incrementCounter(totalCounter, row.status);
      sesiIdSet.add(row.sesiKegiatanId);

      // Per Anggota
      const ang = row.anggota;
      const angEntry = anggotaMap.get(ang.id) ?? {
        anggotaId: ang.id,
        nomorInduk: ang.nomorInduk,
        namaLengkap: ang.namaLengkap,
        gender: ang.gender,
        cabangNama: ang.cabang.nama,
        wilayahNama: ang.cabang.wilayah?.nama ?? '-',
        counter: emptyCounter(),
      };
      incrementCounter(angEntry.counter, row.status);
      anggotaMap.set(ang.id, angEntry);

      // Per Kegiatan
      const keg = row.sesiKegiatan.kegiatan;
      const kegEntry = kegiatanMap.get(keg.id) ?? {
        kegiatanId: keg.id,
        nama: keg.nama,
        kategori: keg.kategori,
        cabangNama: keg.cabang.nama,
        sesiIds: new Set<string>(),
        counter: emptyCounter(),
      };
      kegEntry.sesiIds.add(row.sesiKegiatanId);
      incrementCounter(kegEntry.counter, row.status);
      kegiatanMap.set(keg.id, kegEntry);

      // Per Cabang
      const cab = keg.cabang;
      const cabEntry = cabangMap.get(cab.id) ?? {
        cabangId: cab.id,
        cabangNama: cab.nama,
        wilayahNama: cab.wilayah?.nama ?? '-',
        sesiIds: new Set<string>(),
        counter: emptyCounter(),
      };
      cabEntry.sesiIds.add(row.sesiKegiatanId);
      incrementCounter(cabEntry.counter, row.status);
      cabangMap.set(cab.id, cabEntry);

      // Per Wilayah
      const wilId = cab.wilayah?.id ?? 'TANPA_WILAYAH';
      const wilNama = cab.wilayah?.nama ?? 'Tanpa Wilayah';
      const wilEntry = wilayahMap.get(wilId) ?? {
        wilayahId: wilId,
        wilayahNama: wilNama,
        cabangIds: new Set<string>(),
        counter: emptyCounter(),
      };
      wilEntry.cabangIds.add(cab.id);
      incrementCounter(wilEntry.counter, row.status);
      wilayahMap.set(wilId, wilEntry);
    }

    const totalStats = calcPersentase(totalCounter);

    const perAnggota = Array.from(anggotaMap.values())
      .map((entry) => {
        const stats = calcPersentase(entry.counter);
        return {
          anggotaId: entry.anggotaId,
          nomorInduk: entry.nomorInduk,
          namaLengkap: entry.namaLengkap,
          gender: entry.gender,
          cabangNama: entry.cabangNama,
          wilayahNama: entry.wilayahNama,
          ...entry.counter,
          total: stats.total,
          persentaseHadir: stats.persentaseHadir,
        };
      })
      .sort((a, b) => b.persentaseHadir - a.persentaseHadir);

    const perKegiatan = Array.from(kegiatanMap.values())
      .map((entry) => {
        const stats = calcPersentase(entry.counter);
        return {
          kegiatanId: entry.kegiatanId,
          nama: entry.nama,
          kategori: entry.kategori,
          cabangNama: entry.cabangNama,
          totalSesi: entry.sesiIds.size,
          ...entry.counter,
          total: stats.total,
          persentaseHadir: stats.persentaseHadir,
        };
      })
      .sort((a, b) => b.total - a.total);

    const perCabang = Array.from(cabangMap.values())
      .map((entry) => {
        const stats = calcPersentase(entry.counter);
        return {
          cabangId: entry.cabangId,
          cabangNama: entry.cabangNama,
          wilayahNama: entry.wilayahNama,
          totalSesi: entry.sesiIds.size,
          ...entry.counter,
          total: stats.total,
          persentaseHadir: stats.persentaseHadir,
        };
      })
      .sort((a, b) => b.persentaseHadir - a.persentaseHadir);

    const perWilayah = Array.from(wilayahMap.values())
      .map((entry) => {
        const stats = calcPersentase(entry.counter);
        return {
          wilayahId: entry.wilayahId,
          wilayahNama: entry.wilayahNama,
          totalCabang: entry.cabangIds.size,
          ...entry.counter,
          total: stats.total,
          persentaseHadir: stats.persentaseHadir,
        };
      })
      .sort((a, b) => b.persentaseHadir - a.persentaseHadir);

    return {
      ringkasan: {
        totalSesi: sesiIdSet.size,
        totalCatatan: totalStats.total,
        ...totalCounter,
        persentaseHadir: totalStats.persentaseHadir,
      },
      perAnggota,
      perKegiatan,
      perCabang,
      perWilayah,
    };
  }

  async exportLaporanCsv(
    user: AuthUser,
    query: LaporanKehadiranQueryDto,
  ): Promise<string> {
    const laporan = await this.getLaporanKehadiran(user, query);
    const headers = [
      'Nomor Induk',
      'Nama Lengkap',
      'Gender',
      'Wilayah',
      'Cabang',
      'Hadir',
      'Izin',
      'Sakit',
      'Alpha',
      'Total Sesi',
      'Persentase Hadir (%)',
    ];

    const lines = [headers.map(escapeCsvCell).join(',')];
    for (const row of laporan.perAnggota) {
      lines.push(
        [
          row.nomorInduk ?? '',
          row.namaLengkap,
          row.gender,
          row.wilayahNama,
          row.cabangNama,
          row.hadir,
          row.izin,
          row.sakit,
          row.alpha,
          row.total,
          row.persentaseHadir,
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    }

    return '\uFEFF' + lines.join('\r\n');
  }
}
