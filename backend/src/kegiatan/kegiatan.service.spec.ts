import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { DataScope, KategoriKegiatan, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../auth/scope.service';
import { StorageService } from '../storage/storage.service';
import { AuthUser, buildFullPermissionMap } from '../auth/auth.types';
import { KegiatanService } from './kegiatan.service';

function makeUser(overrides: Partial<AuthUser>): AuthUser {
  return {
    id: 'u1',
    email: 'a@b.c',
    nama: 'User',
    role: Role.SUPER_ADMIN,
    scopeId: 's1',
    scopeKode: 'SUPER_ADMIN',
    scopeNama: 'Super Admin',
    dataScope: DataScope.ALL,
    wilayahId: null,
    cabangId: null,
    permissions: buildFullPermissionMap(),
    ...overrides,
  };
}

const superAdmin = makeUser({});
const adminWilayah = makeUser({
  id: 'u2',
  role: Role.ADMIN_WILAYAH,
  scopeKode: 'ADMIN_WILAYAH',
  dataScope: DataScope.WILAYAH,
  wilayahId: 'wil-1',
});
const adminCabang = makeUser({
  id: 'u3',
  role: Role.ADMIN_CABANG,
  scopeKode: 'ADMIN_CABANG',
  dataScope: DataScope.CABANG,
  wilayahId: 'wil-1',
  cabangId: 'cab-1',
});

describe('KegiatanService', () => {
  const prisma = {
    kegiatan: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    sesiKegiatan: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      count: jest.fn(),
    },
    cabangRef: {
      findUnique: jest.fn(),
    },
  };
  const storage = {
    getPresignedUrl: jest.fn(),
    uploadFile: jest.fn(),
    deleteFile: jest.fn(),
  };
  const scopeService = new ScopeService(prisma as unknown as PrismaService);
  const service = new KegiatanService(
    prisma as unknown as PrismaService,
    scopeService,
    storage as unknown as StorageService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('master kegiatan', () => {
    const dto = {
      nama: 'Seminar Akhwat',
      kategori: KategoriKegiatan.SEMINAR,
    };

    it('admin cabang tidak boleh membuat master kegiatan', async () => {
      await expect(service.create(adminCabang, dto)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.kegiatan.create).not.toHaveBeenCalled();
    });

    it('admin wilayah tidak boleh membuat master kegiatan', async () => {
      await expect(service.create(adminWilayah, dto)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('admin pusat membuat master kegiatan tanpa cabang', async () => {
      prisma.kegiatan.create.mockResolvedValue({ id: 'k1', ...dto });
      await service.create(superAdmin, dto);
      const arg = prisma.kegiatan.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(arg.data).not.toHaveProperty('cabangId');
      expect(arg.data.nama).toBe('Seminar Akhwat');
    });

    it('nama kegiatan duplikat menghasilkan ConflictException', async () => {
      prisma.kegiatan.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );
      await expect(service.create(superAdmin, dto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('admin cabang tidak boleh mengubah master kegiatan', async () => {
      await expect(
        service.update(adminCabang, 'k1', { nama: 'Ganti' }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.kegiatan.update).not.toHaveBeenCalled();
    });

    it('menolak hapus master kegiatan yang sudah punya sesi', async () => {
      prisma.kegiatan.findUnique.mockResolvedValue({
        id: 'k1',
        _count: { sesi: 2 },
      });
      await expect(service.remove(superAdmin, 'k1')).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.kegiatan.delete).not.toHaveBeenCalled();
    });
  });

  describe('sesi per cabang', () => {
    beforeEach(() => {
      prisma.kegiatan.findUnique.mockResolvedValue({ id: 'k1' });
      prisma.cabangRef.findUnique.mockResolvedValue({
        id: 'cab-1',
        wilayahId: 'wil-1',
      });
      prisma.sesiKegiatan.create.mockImplementation(
        (args: { data: Record<string, unknown> }) =>
          Promise.resolve({ id: 's1', dokumentasiKeys: [], ...args.data }),
      );
    });

    it('admin cabang membuat sesi untuk cabangnya sendiri tanpa kirim cabangId', async () => {
      await service.createSesi(adminCabang, 'k1', { tanggal: '2026-12-13' });
      const arg = prisma.sesiKegiatan.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(arg.data.cabangId).toBe('cab-1');
      expect(arg.data.kegiatanId).toBe('k1');
    });

    it('admin cabang ditolak membuat sesi untuk cabang lain', async () => {
      await expect(
        service.createSesi(adminCabang, 'k1', {
          tanggal: '2026-12-13',
          cabangId: 'cab-2',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.sesiKegiatan.create).not.toHaveBeenCalled();
    });

    it('admin pusat wajib memilih cabang saat membuat sesi', async () => {
      await expect(
        service.createSesi(superAdmin, 'k1', { tanggal: '2026-12-13' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('admin wilayah ditolak membuat sesi untuk cabang di luar wilayahnya', async () => {
      prisma.cabangRef.findUnique.mockResolvedValue({
        id: 'cab-9',
        wilayahId: 'wil-9',
      });
      await expect(
        service.createSesi(adminWilayah, 'k1', {
          tanggal: '2026-12-13',
          cabangId: 'cab-9',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('detail kegiatan hanya menampilkan sesi cabang milik admin cabang', async () => {
      prisma.kegiatan.findUnique.mockResolvedValue({
        id: 'k1',
        nama: 'Hatim',
      });
      prisma.sesiKegiatan.findMany.mockResolvedValue([]);
      await service.findOne(adminCabang, 'k1', {});
      const arg = prisma.sesiKegiatan.findMany.mock.calls[0][0] as {
        where: Record<string, unknown>;
      };
      expect(arg.where).toEqual({ kegiatanId: 'k1', cabangId: 'cab-1' });
    });
  });
});
