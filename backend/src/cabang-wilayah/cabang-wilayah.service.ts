import {
  BadGatewayException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CabangApiResponse,
  CabangItem,
  EsantriHealthResponse,
  SyncCabangResult,
  groupCabangByWilayah,
} from './cabang-wilayah.types';

const DEFAULT_ESANTRI_BASE_URL = 'https://esantri.yts.sch.id/api/v1';
const REQUEST_TIMEOUT_MS = 15_000;

export interface ListCabangFilter {
  wilayahId?: string;
  cabangId?: string;
  search?: string;
  includeInactive?: boolean;
}

@Injectable()
export class CabangWilayahService {
  private readonly logger = new Logger(CabangWilayahService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private getEsantriConfig(): { baseUrl: string; apiKey: string } {
    const baseUrl = (
      this.config.get<string>('ESANTRI_API_BASE_URL')?.trim() ||
      DEFAULT_ESANTRI_BASE_URL
    ).replace(/\/+$/, '');

    const apiKey =
      this.config.get<string>('EXTERNAL_PESANTREN_API_KEY')?.trim() || '';

    if (!apiKey) {
      throw new InternalServerErrorException(
        'Environment variable EXTERNAL_PESANTREN_API_KEY belum dikonfigurasi.',
      );
    }

    return { baseUrl, apiKey };
  }

  async checkExternalHealth(): Promise<EsantriHealthResponse> {
    const { baseUrl, apiKey } = this.getEsantriConfig();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch(`${baseUrl}/external/pesantren/health`, {
        method: 'GET',
        headers: {
          'X-API-KEY': apiKey,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (!res.ok) {
        this.logger.error(`Health check eSantri gagal dengan status ${res.status}`);
        throw new BadGatewayException(
          `Layanan eSantri mengembalikan status ${res.status}.`,
        );
      }

      return (await res.json()) as EsantriHealthResponse;
    } catch (error: unknown) {
      if (error instanceof BadGatewayException) {
        throw error;
      }
      this.logger.error('Gagal menghubungi health check eSantri');
      throw new BadGatewayException('Gagal menghubungi server eSantri.');
    } finally {
      clearTimeout(timeout);
    }
  }

  async fetchCabangFromEsantri(): Promise<CabangItem[]> {
    const { baseUrl, apiKey } = this.getEsantriConfig();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch(`${baseUrl}/external/pesantren/cabang`, {
        method: 'GET',
        headers: {
          'X-API-KEY': apiKey,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (!res.ok) {
        this.logger.error(`Fetch cabang eSantri gagal dengan status ${res.status}`);
        throw new BadGatewayException(
          `Gagal mengambil data cabang dari eSantri (status ${res.status}).`,
        );
      }

      const payload = (await res.json()) as CabangApiResponse;
      if (!payload.success || !Array.isArray(payload.data)) {
        throw new BadGatewayException(
          'Format response API cabang eSantri tidak sesuai.',
        );
      }

      return payload.data;
    } catch (error: unknown) {
      if (error instanceof BadGatewayException) {
        throw error;
      }
      this.logger.error('Gagal fetch data cabang dari server eSantri');
      throw new BadGatewayException(
        'Tidak dapat terhubung ke server eSantri untuk sinkronisasi cabang.',
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  async syncFromEsantri(): Promise<SyncCabangResult> {
    const cabangs = await this.fetchCabangFromEsantri();
    const { wilayahList, unassignedCabangs } = groupCabangByWilayah(cabangs);
    const now = new Date();
    const activeCabangIds = cabangs.map((item) => item.id);

    const deactivatedCount = await this.prisma.$transaction(async (tx) => {
      for (const wilayah of wilayahList) {
        await tx.wilayahRef.upsert({
          where: { id: wilayah.id },
          update: {
            nama: wilayah.name,
            syncedAt: now,
          },
          create: {
            id: wilayah.id,
            nama: wilayah.name,
            syncedAt: now,
          },
        });
      }

      for (const cabang of cabangs) {
        const resolvedWilayahId = cabang.wilayah?.id ?? null;

        await tx.cabangRef.upsert({
          where: { id: cabang.id },
          update: {
            wilayahId: resolvedWilayahId,
            nama: cabang.name,
            namaResmi: cabang.nameResmi,
            namaGlodemy: cabang.nameGlodemy,
            alamatProvName: cabang.alamatProvName,
            alamatKabName: cabang.alamatKabName,
            alamatKecName: cabang.alamatKecName,
            isActive: true,
            syncedAt: now,
          },
          create: {
            id: cabang.id,
            wilayahId: resolvedWilayahId,
            nama: cabang.name,
            namaResmi: cabang.nameResmi,
            namaGlodemy: cabang.nameGlodemy,
            alamatProvName: cabang.alamatProvName,
            alamatKabName: cabang.alamatKabName,
            alamatKecName: cabang.alamatKecName,
            isActive: true,
            syncedAt: now,
          },
        });
      }

      const deactivated = await tx.cabangRef.updateMany({
        where: {
          id: { notIn: activeCabangIds },
          isActive: true,
        },
        data: {
          isActive: false,
          syncedAt: now,
        },
      });

      return deactivated.count;
    });

    return {
      syncedWilayah: wilayahList.length,
      syncedCabang: cabangs.length,
      unassignedCabang: unassignedCabangs.length,
      deactivatedCabang: deactivatedCount,
      syncedAt: now.toISOString(),
    };
  }

  async findAllWilayah(scopedWilayahId?: string): Promise<
    Array<{
      id: string;
      nama: string;
      syncedAt: Date;
      _count: { cabangs: number };
    }>
  > {
    return this.prisma.wilayahRef.findMany({
      where: scopedWilayahId ? { id: scopedWilayahId } : undefined,
      select: {
        id: true,
        nama: true,
        syncedAt: true,
        _count: {
          select: {
            cabangs: {
              where: { isActive: true },
            },
          },
        },
      },
      orderBy: { nama: 'asc' },
    });
  }

  async findAllCabang(filter: ListCabangFilter): Promise<
    Array<{
      id: string;
      wilayahId: string | null;
      nama: string;
      namaResmi: string | null;
      namaGlodemy: string | null;
      alamatProvName: string | null;
      alamatKabName: string | null;
      alamatKecName: string | null;
      isActive: boolean;
      syncedAt: Date;
      wilayah: { id: string; nama: string } | null;
    }>
  > {
    const where: Prisma.CabangRefWhereInput = {};

    if (!filter.includeInactive) {
      where.isActive = true;
    }

    if (filter.cabangId) {
      where.id = filter.cabangId;
    }

    if (filter.wilayahId) {
      where.wilayahId = filter.wilayahId;
    }

    if (filter.search?.trim()) {
      const q = filter.search.trim();
      where.OR = [
        { nama: { contains: q, mode: 'insensitive' } },
        { namaResmi: { contains: q, mode: 'insensitive' } },
        { alamatKabName: { contains: q, mode: 'insensitive' } },
        { alamatProvName: { contains: q, mode: 'insensitive' } },
      ];
    }

    return this.prisma.cabangRef.findMany({
      where,
      select: {
        id: true,
        wilayahId: true,
        nama: true,
        namaResmi: true,
        namaGlodemy: true,
        alamatProvName: true,
        alamatKabName: true,
        alamatKecName: true,
        isActive: true,
        syncedAt: true,
        wilayah: {
          select: {
            id: true,
            nama: true,
          },
        },
      },
      orderBy: [{ wilayah: { nama: 'asc' } }, { nama: 'asc' }],
    });
  }
}
