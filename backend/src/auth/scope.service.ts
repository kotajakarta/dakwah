import { ForbiddenException, Injectable } from '@nestjs/common';
import { DataScope } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from './auth.types';

export interface ScopedCabangFilter {
  wilayahId?: string;
  cabangId?: string;
}

/**
 * ScopeService menegakkan isolasi data (dataScope) di layer service/query:
 * - ALL: akses seluruh wilayah & cabang
 * - WILAYAH: terbatas pada wilayah miliknya
 * - CABANG: terbatas pada cabang miliknya
 */
@Injectable()
export class ScopeService {
  constructor(private readonly prisma: PrismaService) {}

  resolveScopeFilter(
    user: AuthUser,
    requested?: { wilayahId?: string; cabangId?: string },
  ): ScopedCabangFilter {
    if (user.dataScope === DataScope.ALL) {
      return {
        wilayahId: requested?.wilayahId || undefined,
        cabangId: requested?.cabangId || undefined,
      };
    }

    if (user.dataScope === DataScope.WILAYAH) {
      if (!user.wilayahId) {
        throw new ForbiddenException(
          'Akun scope wilayah belum dihubungkan ke wilayah mana pun.',
        );
      }
      if (requested?.wilayahId && requested.wilayahId !== user.wilayahId) {
        throw new ForbiddenException(
          'Anda hanya dapat mengakses data pada wilayah Anda.',
        );
      }
      return {
        wilayahId: user.wilayahId,
        cabangId: requested?.cabangId || undefined,
      };
    }

    if (!user.cabangId) {
      throw new ForbiddenException(
        'Akun Anda belum dihubungkan ke cabang mana pun.',
      );
    }
    if (requested?.cabangId && requested.cabangId !== user.cabangId) {
      throw new ForbiddenException(
        'Anda hanya dapat mengakses data pada cabang Anda.',
      );
    }

    return {
      cabangId: user.cabangId,
    };
  }

  /**
   * Hanya akun dengan dataScope ALL (admin pusat) yang boleh mengelola
   * data master yang berlaku lintas cabang, seperti master kegiatan dakwah.
   */
  assertGlobalScope(user: AuthUser, message?: string): void {
    if (user.dataScope !== DataScope.ALL) {
      throw new ForbiddenException(
        message ?? 'Hanya admin pusat yang dapat melakukan tindakan ini.',
      );
    }
  }

  async assertCanAccessCabang(user: AuthUser, cabangId: string): Promise<void> {
    if (user.dataScope === DataScope.ALL) {
      return;
    }

    if (user.dataScope === DataScope.WILAYAH) {
      if (!user.wilayahId) {
        throw new ForbiddenException(
          'Akun scope wilayah belum dihubungkan ke wilayah.',
        );
      }
      const cabang = await this.prisma.cabangRef.findUnique({
        where: { id: cabangId },
        select: { wilayahId: true },
      });
      if (!cabang || cabang.wilayahId !== user.wilayahId) {
        throw new ForbiddenException(
          'Cabang tersebut berada di luar wilayah akses Anda.',
        );
      }
      return;
    }

    if (!user.cabangId || user.cabangId !== cabangId) {
      throw new ForbiddenException(
        'Anda tidak memiliki akses ke cabang tersebut.',
      );
    }
  }
}
