import { BadRequestException } from '@nestjs/common';
import { DataScope, Role } from '@prisma/client';
import writeXlsxFile from 'write-excel-file/universal';
import { readSheet } from 'read-excel-file/universal';
import type { AuthUser } from '../auth/auth.types';
import type { PrismaService } from '../prisma/prisma.service';
import { UsersImportService } from './users-import.service';

const FULL_PERMISSIONS = {
  DASHBOARD: { view: true, create: true, update: true, delete: true },
  WILAYAH_CABANG: { view: true, create: true, update: true, delete: true },
  ANGGOTA: { view: true, create: true, update: true, delete: true },
  KEGIATAN: { view: true, create: true, update: true, delete: true },
  ABSENSI: { view: true, create: true, update: true, delete: true },
  LAPORAN: { view: true, create: true, update: true, delete: true },
  USERS: { view: true, create: true, update: true, delete: true },
};

const SUPER_ADMIN_ACTOR: AuthUser = {
  id: 'actor-super',
  email: 'super@dakwah.local',
  nama: 'Super Admin',
  role: Role.SUPER_ADMIN,
  scopeId: 'scope-super',
  scopeKode: 'SUPER_ADMIN',
  scopeNama: 'Super Admin',
  dataScope: DataScope.ALL,
  wilayahId: null,
  cabangId: null,
  permissions: FULL_PERMISSIONS,
};

const WILAYAH_ACTOR: AuthUser = {
  id: 'actor-wilayah',
  email: 'wilayah@dakwah.local',
  nama: 'Admin Wilayah Jabar',
  role: Role.ADMIN_WILAYAH,
  scopeId: 'scope-wilayah',
  scopeKode: 'ADMIN_WILAYAH',
  scopeNama: 'Admin Wilayah',
  dataScope: DataScope.WILAYAH,
  wilayahId: 'wil-1',
  cabangId: null,
  permissions: FULL_PERMISSIONS,
};

async function buildXlsxBuffer(rows: Array<Array<string | null>>): Promise<Buffer> {
  const sheetData = rows.map((row) =>
    row.map((val) => ({
      value: val ?? '',
      type: String,
    })),
  );
  const arrayBuffer = await writeXlsxFile([
    { sheet: 'Users', data: sheetData },
  ]).toArrayBuffer();
  return Buffer.from(arrayBuffer);
}

function createPrismaMock() {
  const txCreateMany = jest.fn().mockResolvedValue({ count: 2 });
  const prisma = {
    accessScope: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'scope-super',
          kode: 'SUPER_ADMIN',
          nama: 'Super Admin',
          dataScope: DataScope.ALL,
        },
        {
          id: 'scope-wilayah',
          kode: 'ADMIN_WILAYAH',
          nama: 'Admin Wilayah',
          dataScope: DataScope.WILAYAH,
        },
        {
          id: 'scope-cabang',
          kode: 'ADMIN_CABANG',
          nama: 'Admin Cabang',
          dataScope: DataScope.CABANG,
        },
        {
          id: 'scope-petugas',
          kode: 'PETUGAS_ABSENSI',
          nama: 'Petugas Absensi',
          dataScope: DataScope.CABANG,
        },
      ]),
    },
    wilayahRef: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'wil-1', nama: 'Jawa Barat' },
        { id: 'wil-2', nama: 'Jawa Timur' },
      ]),
    },
    cabangRef: {
      findMany: jest.fn().mockResolvedValue([
        { id: 'cab-1', nama: 'Bandung', wilayahId: 'wil-1' },
        { id: 'cab-2', nama: 'Surabaya', wilayahId: 'wil-2' },
      ]),
    },
    user: {
      findMany: jest.fn().mockResolvedValue([{ email: 'existing@dakwah.local' }]),
    },
    $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        user: {
          createMany: txCreateMany,
        },
      }),
    ),
  };

  return { prisma, txCreateMany };
}

describe('UsersImportService', () => {
  it('generateTemplate menghasilkan file xlsx dengan sheet Users dan Referensi', async () => {
    const { prisma } = createPrismaMock();
    const service = new UsersImportService(prisma as unknown as PrismaService);

    const buffer = await service.generateTemplate(SUPER_ADMIN_ACTOR);

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true);

    const usersSheet = await readSheet(buffer, 'Users');
    expect(usersSheet[0]).toEqual([
      'nama',
      'email',
      'password',
      'scope_kode',
      'wilayah',
      'cabang',
      'aktif',
    ]);
    expect(usersSheet.length).toBeGreaterThanOrEqual(2);

    const refSheet = await readSheet(buffer, 'Referensi');
    expect(refSheet.length).toBeGreaterThan(2);
  });

  it('importUsers berhasil menyimpan seluruh baris valid dalam 1 transaksi', async () => {
    const { prisma, txCreateMany } = createPrismaMock();
    const service = new UsersImportService(prisma as unknown as PrismaService);

    const buffer = await buildXlsxBuffer([
      ['nama', 'email', 'password', 'scope_kode', 'wilayah', 'cabang', 'aktif'],
      ['Budi Santoso', 'budi@dakwah.local', 'Password123', 'PETUGAS_ABSENSI', 'Jawa Barat', 'Bandung', 'YA'],
      ['Ahmad Fauzi', 'ahmad@dakwah.local', 'Rahasia123', 'ADMIN_WILAYAH', 'Jawa Timur', '', 'TIDAK'],
    ]);

    const result = await service.importUsers(SUPER_ADMIN_ACTOR, {
      buffer,
      originalname: 'users.xlsx',
      mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      size: buffer.length,
    });

    expect(result.importedCount).toBe(2);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(txCreateMany).toHaveBeenCalledTimes(1);

    const createManyArg = txCreateMany.mock.calls[0][0] as {
      data: Array<{
        email: string;
        nama: string;
        role: Role;
        scopeId: string;
        wilayahId: string | null;
        cabangId: string | null;
        isActive: boolean;
        passwordHash: string;
      }>;
    };
    expect(createManyArg.data).toHaveLength(2);
    expect(createManyArg.data[0]).toMatchObject({
      email: 'budi@dakwah.local',
      nama: 'Budi Santoso',
      role: Role.PETUGAS_ABSENSI,
      scopeId: 'scope-petugas',
      wilayahId: 'wil-1',
      cabangId: 'cab-1',
      isActive: true,
    });
    expect(createManyArg.data[0].passwordHash).not.toBe('Password123');
    expect(createManyArg.data[1]).toMatchObject({
      email: 'ahmad@dakwah.local',
      role: Role.ADMIN_WILAYAH,
      scopeId: 'scope-wilayah',
      wilayahId: 'wil-2',
      cabangId: null,
      isActive: false,
    });
  });

  it('importUsers membatalkan seluruh import jika ada baris tidak valid (all-or-nothing)', async () => {
    const { prisma, txCreateMany } = createPrismaMock();
    const service = new UsersImportService(prisma as unknown as PrismaService);

    const buffer = await buildXlsxBuffer([
      ['nama', 'email', 'password', 'scope_kode', 'wilayah', 'cabang', 'aktif'],
      ['Valid User', 'valid@dakwah.local', 'Password123', 'PETUGAS_ABSENSI', 'Jawa Barat', 'Bandung', 'YA'],
      ['Dup DB', 'existing@dakwah.local', 'short', 'PETUGAS_ABSENSI', 'Jawa Barat', 'Surabaya', 'MAYBE'],
    ]);

    let caught: unknown;
    try {
      await service.importUsers(SUPER_ADMIN_ACTOR, {
        buffer,
        originalname: 'users.xlsx',
        mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        size: buffer.length,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(BadRequestException);
    const response = (caught as BadRequestException).getResponse() as {
      message: string;
      errors: Array<{ row: number; field: string; message: string }>;
    };
    expect(response.errors.length).toBeGreaterThanOrEqual(4);
    expect(response.errors.every((e) => e.row === 3)).toBe(true);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(txCreateMany).not.toHaveBeenCalled();
  });

  it('importUsers menolak file yang bukan .xlsx valid (magic bytes salah)', async () => {
    const { prisma } = createPrismaMock();
    const service = new UsersImportService(prisma as unknown as PrismaService);

    await expect(
      service.importUsers(SUPER_ADMIN_ACTOR, {
        buffer: Buffer.from('not a zip file'),
        originalname: 'users.xlsx',
        mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        size: 14,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('importUsers menolak ADMIN_WILAYAH membuat user di luar wilayah atau scope non-cabang', async () => {
    const { prisma } = createPrismaMock();
    const service = new UsersImportService(prisma as unknown as PrismaService);

    const buffer = await buildXlsxBuffer([
      ['nama', 'email', 'password', 'scope_kode', 'wilayah', 'cabang', 'aktif'],
      ['Salah Scope', 'salah1@dakwah.local', 'Password123', 'SUPER_ADMIN', '', '', 'YA'],
      ['Luar Wilayah', 'salah2@dakwah.local', 'Password123', 'PETUGAS_ABSENSI', 'Jawa Timur', 'Surabaya', 'YA'],
    ]);

    let caught: unknown;
    try {
      await service.importUsers(WILAYAH_ACTOR, {
        buffer,
        originalname: 'users.xlsx',
        mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        size: buffer.length,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(BadRequestException);
    const response = (caught as BadRequestException).getResponse() as {
      errors: Array<{ row: number; field: string; message: string }>;
    };
    expect(response.errors.some((e) => e.row === 2 && e.field === 'scope_kode')).toBe(true);
    expect(response.errors.some((e) => e.row === 3 && e.field === 'cabang')).toBe(true);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
