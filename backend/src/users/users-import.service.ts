import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DataScope, Prisma, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { readSheet, SheetNotFoundError } from 'read-excel-file/universal';
import writeXlsxFile, { type Row } from 'write-excel-file/universal';
import { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';

export interface UploadedExcelFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

export interface ImportRowError {
  row: number;
  field: string;
  message: string;
}

export interface ImportUsersResult {
  importedCount: number;
}

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_IMPORT_ROWS = 500;
const XLSX_MAGIC_BYTES = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const ALLOWED_MIME_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream',
  'application/zip',
]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface PreparedUserRow {
  nama: string;
  email: string;
  password: string;
  role: Role;
  scopeId: string;
  wilayahId: string | null;
  cabangId: string | null;
  isActive: boolean;
}

@Injectable()
export class UsersImportService {
  constructor(private readonly prisma: PrismaService) {}

  private mapScopeToRole(scopeKode: string, dataScope: DataScope): Role {
    if (scopeKode === 'SUPER_ADMIN') return Role.SUPER_ADMIN;
    if (scopeKode === 'ADMIN_WILAYAH') return Role.ADMIN_WILAYAH;
    if (scopeKode === 'ADMIN_CABANG') return Role.ADMIN_CABANG;
    if (scopeKode === 'PETUGAS_ABSENSI') return Role.PETUGAS_ABSENSI;
    if (dataScope === DataScope.WILAYAH) return Role.ADMIN_WILAYAH;
    return Role.PETUGAS_ABSENSI;
  }

  private normalizeCell(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'number' || typeof value === 'boolean') {
      return String(value).trim();
    }
    if (value instanceof Date) return value.toISOString();
    return '';
  }

  private parseAktif(raw: string): boolean | null {
    if (!raw) return true;
    const upper = raw.trim().toUpperCase();
    if (['YA', 'YES', 'TRUE', '1', 'AKTIF'].includes(upper)) return true;
    if (['TIDAK', 'NO', 'FALSE', '0', 'NONAKTIF'].includes(upper)) return false;
    return null;
  }

  private validateUploadedFile(file: UploadedExcelFile): void {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('File Excel wajib diunggah.');
    }
    if (file.size > MAX_FILE_SIZE_BYTES || file.buffer.length > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException('Ukuran file maksimal 5MB.');
    }
    if (!file.originalname.toLowerCase().endsWith('.xlsx')) {
      throw new BadRequestException('Format file harus berekstensi .xlsx.');
    }
    if (file.mimetype && !ALLOWED_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException(
        'Tipe file tidak valid. Unggah file Excel (.xlsx).',
      );
    }
    if (
      file.buffer.length < 4 ||
      !file.buffer.subarray(0, 4).equals(XLSX_MAGIC_BYTES)
    ) {
      throw new BadRequestException(
        'Isi file tidak valid atau bukan file Excel (.xlsx) yang sah.',
      );
    }
  }

  async generateTemplate(actor: AuthUser): Promise<Buffer> {
    const canManageAll =
      actor.dataScope === DataScope.ALL || actor.role === Role.SUPER_ADMIN;

    const [scopes, wilayahs, cabangs] = await Promise.all([
      this.prisma.accessScope.findMany({
        where: canManageAll ? undefined : { dataScope: DataScope.CABANG },
        select: { id: true, kode: true, nama: true, dataScope: true },
        orderBy: [{ isSystem: 'desc' }, { nama: 'asc' }],
      }),
      this.prisma.wilayahRef.findMany({
        where:
          actor.dataScope === DataScope.WILAYAH && actor.wilayahId
            ? { id: actor.wilayahId }
            : actor.dataScope === DataScope.CABANG && actor.wilayahId
              ? { id: actor.wilayahId }
              : undefined,
        select: { id: true, nama: true },
        orderBy: { nama: 'asc' },
      }),
      this.prisma.cabangRef.findMany({
        where:
          actor.dataScope === DataScope.CABANG && actor.cabangId
            ? { id: actor.cabangId }
            : actor.dataScope === DataScope.WILAYAH && actor.wilayahId
              ? { wilayahId: actor.wilayahId }
              : undefined,
        select: { id: true, nama: true, wilayahId: true },
        orderBy: { nama: 'asc' },
      }),
    ]);

    const wilayahMap = new Map(wilayahs.map((w) => [w.id, w.nama]));
    const defaultScope =
      scopes.find((s) => s.kode === 'PETUGAS_ABSENSI') ?? scopes[0];
    const sampleCabang = cabangs[0];
    const sampleWilayahNama = sampleCabang?.wilayahId
      ? (wilayahMap.get(sampleCabang.wilayahId) ?? wilayahs[0]?.nama ?? '')
      : (wilayahs[0]?.nama ?? '');

    const headerStyle = {
      fontWeight: 'bold' as const,
      backgroundColor: '#E2E8F0',
    };

    const usersSheetData: Row[] = [
      [
        { value: 'nama', type: String, ...headerStyle },
        { value: 'email', type: String, ...headerStyle },
        { value: 'password', type: String, ...headerStyle },
        { value: 'scope_kode', type: String, ...headerStyle },
        { value: 'wilayah', type: String, ...headerStyle },
        { value: 'cabang', type: String, ...headerStyle },
        { value: 'aktif', type: String, ...headerStyle },
      ],
      [
        { value: 'Contoh Petugas', type: String },
        { value: 'contoh.petugas@dakwah.local', type: String },
        { value: 'Password123', type: String },
        { value: defaultScope?.kode ?? 'PETUGAS_ABSENSI', type: String },
        { value: sampleWilayahNama, type: String },
        { value: sampleCabang?.nama ?? '', type: String },
        { value: 'YA', type: String },
      ],
    ];

    const refSheetData: Row[] = [
      [
        {
          value: 'PETUNJUK PENGISIAN IMPORT USER',
          type: String,
          fontWeight: 'bold' as const,
        },
      ],
      [
        {
          value:
            '1. Isi data pada sheet "Users" mulai baris ke-2 (hapus/ganti baris contoh sebelum import).',
          type: String,
        },
      ],
      [
        {
          value:
            '2. Kolom wajib: nama (min. 2 karakter), email (unik), password (min. 8 karakter), scope_kode.',
          type: String,
        },
      ],
      [
        {
          value:
            '3. Untuk scope ALL: kosongkan wilayah & cabang. Untuk scope WILAYAH: isi wilayah. Untuk scope CABANG: isi wilayah & cabang.',
          type: String,
        },
      ],
      [
        {
          value:
            '4. Kolom aktif opsional: isi YA atau TIDAK (jika kosong otomatis YA). Seluruh import dibatalkan jika ada 1 baris saja yang tidak valid.',
          type: String,
        },
      ],
      [],
      [
        { value: 'DAFTAR SCOPE HAK AKSES', type: String, fontWeight: 'bold' as const },
      ],
      [
        { value: 'scope_kode', type: String, ...headerStyle },
        { value: 'nama_scope', type: String, ...headerStyle },
        { value: 'cakupan_data', type: String, ...headerStyle },
      ],
      ...scopes.map<Row>((s) => [
        { value: s.kode, type: String },
        { value: s.nama, type: String },
        { value: s.dataScope, type: String },
      ]),
      [],
      [
        { value: 'DAFTAR WILAYAH & CABANG', type: String, fontWeight: 'bold' as const },
      ],
      [
        { value: 'wilayah', type: String, ...headerStyle },
        { value: 'cabang', type: String, ...headerStyle },
      ],
      ...cabangs.map<Row>((c) => [
        {
          value: c.wilayahId ? (wilayahMap.get(c.wilayahId) ?? '') : '',
          type: String,
        },
        { value: c.nama, type: String },
      ]),
    ];

    const arrayBuffer = await writeXlsxFile([
      {
        sheet: 'Users',
        data: usersSheetData,
        columns: [
          { width: 24 },
          { width: 30 },
          { width: 18 },
          { width: 22 },
          { width: 24 },
          { width: 28 },
          { width: 10 },
        ],
      },
      {
        sheet: 'Referensi',
        data: refSheetData,
        columns: [{ width: 30 }, { width: 32 }, { width: 18 }],
      },
    ]).toArrayBuffer();

    return Buffer.from(arrayBuffer);
  }

  async importUsers(
    actor: AuthUser,
    file: UploadedExcelFile,
  ): Promise<ImportUsersResult> {
    this.validateUploadedFile(file);

    if (actor.dataScope === DataScope.WILAYAH && !actor.wilayahId) {
      throw new ForbiddenException('Akun Anda belum memiliki wilayah.');
    }
    if (actor.dataScope === DataScope.CABANG && !actor.cabangId) {
      throw new ForbiddenException('Akun Anda belum memiliki cabang.');
    }

    let rawRows: unknown[][];
    try {
      rawRows = await readSheet(file.buffer, 'Users');
    } catch (err) {
      if (err instanceof SheetNotFoundError) {
        try {
          rawRows = await readSheet(file.buffer, 1);
        } catch {
          throw new BadRequestException(
            'File Excel tidak dapat dibaca. Pastikan format file .xlsx valid.',
          );
        }
      } else {
        throw new BadRequestException(
          'File Excel tidak dapat dibaca. Pastikan format file .xlsx valid.',
        );
      }
    }

    if (!rawRows || rawRows.length < 2) {
      throw new BadRequestException(
        'File tidak memiliki baris data user untuk diimport.',
      );
    }

    const headerMap = new Map<string, number>();
    rawRows[0].forEach((cell, idx) => {
      const key = this.normalizeCell(cell).toLowerCase();
      if (key) headerMap.set(key, idx);
    });

    const namaIdx = headerMap.get('nama');
    const emailIdx = headerMap.get('email');
    const passwordIdx = headerMap.get('password');
    const scopeIdx = headerMap.get('scope_kode') ?? headerMap.get('scope');
    const wilayahIdx = headerMap.get('wilayah');
    const cabangIdx = headerMap.get('cabang');
    const aktifIdx = headerMap.get('aktif');

    const missingHeaders: string[] = [];
    if (namaIdx === undefined) missingHeaders.push('nama');
    if (emailIdx === undefined) missingHeaders.push('email');
    if (passwordIdx === undefined) missingHeaders.push('password');
    if (scopeIdx === undefined) missingHeaders.push('scope_kode');

    if (missingHeaders.length > 0) {
      throw new BadRequestException(
        `Kolom wajib tidak ditemukan pada header Excel: ${missingHeaders.join(', ')}. Gunakan template resmi.`,
      );
    }

    const nonEmptyRows: Array<{ excelRow: number; cells: unknown[] }> = [];
    for (let i = 1; i < rawRows.length; i += 1) {
      const cells = rawRows[i];
      const hasAnyValue = cells.some((c) => this.normalizeCell(c).length > 0);
      if (hasAnyValue) {
        nonEmptyRows.push({ excelRow: i + 1, cells });
      }
    }

    if (nonEmptyRows.length === 0) {
      throw new BadRequestException(
        'File tidak memiliki baris data user untuk diimport.',
      );
    }

    if (nonEmptyRows.length > MAX_IMPORT_ROWS) {
      throw new BadRequestException(
        `Maksimal ${MAX_IMPORT_ROWS} baris user per sekali import.`,
      );
    }

    const normalizedEmails = nonEmptyRows
      .map((r) => this.normalizeCell(r.cells[emailIdx!]).toLowerCase())
      .filter(Boolean);

    const [scopes, wilayahs, cabangs, existingUsers] = await Promise.all([
      this.prisma.accessScope.findMany({
        select: { id: true, kode: true, nama: true, dataScope: true },
      }),
      this.prisma.wilayahRef.findMany({
        select: { id: true, nama: true },
      }),
      this.prisma.cabangRef.findMany({
        select: { id: true, nama: true, wilayahId: true },
      }),
      normalizedEmails.length > 0
        ? this.prisma.user.findMany({
            where: { email: { in: Array.from(new Set(normalizedEmails)) } },
            select: { email: true },
          })
        : Promise.resolve([]),
    ]);

    const scopeByKode = new Map(scopes.map((s) => [s.kode.toLowerCase(), s]));
    const scopeByNama = new Map(scopes.map((s) => [s.nama.toLowerCase(), s]));
    const wilayahById = new Map(wilayahs.map((w) => [w.id.toLowerCase(), w]));
    const wilayahByNama = new Map(
      wilayahs.map((w) => [w.nama.trim().toLowerCase(), w]),
    );
    const cabangById = new Map(cabangs.map((c) => [c.id.toLowerCase(), c]));
    const cabangsByNama = new Map<string, typeof cabangs>();
    for (const c of cabangs) {
      const key = c.nama.trim().toLowerCase();
      const list = cabangsByNama.get(key) ?? [];
      list.push(c);
      cabangsByNama.set(key, list);
    }

    const existingEmailSet = new Set(
      existingUsers.map((u) => u.email.toLowerCase()),
    );
    const seenEmailInFile = new Map<string, number>();

    const errors: ImportRowError[] = [];
    const prepared: PreparedUserRow[] = [];

    const canManageAll =
      actor.dataScope === DataScope.ALL || actor.role === Role.SUPER_ADMIN;

    for (const { excelRow, cells } of nonEmptyRows) {
      const rowErrorsStart = errors.length;

      const nama = this.normalizeCell(cells[namaIdx!]);
      const emailRaw = this.normalizeCell(cells[emailIdx!]);
      const email = emailRaw.toLowerCase();
      const password = this.normalizeCell(cells[passwordIdx!]);
      const scopeRaw = this.normalizeCell(cells[scopeIdx!]);
      const wilayahRaw =
        wilayahIdx !== undefined ? this.normalizeCell(cells[wilayahIdx]) : '';
      const cabangRaw =
        cabangIdx !== undefined ? this.normalizeCell(cells[cabangIdx]) : '';
      const aktifRaw =
        aktifIdx !== undefined ? this.normalizeCell(cells[aktifIdx]) : '';

      if (!nama || nama.length < 2) {
        errors.push({
          row: excelRow,
          field: 'nama',
          message: 'Nama wajib diisi minimal 2 karakter.',
        });
      }

      if (!email || !EMAIL_REGEX.test(email)) {
        errors.push({
          row: excelRow,
          field: 'email',
          message: 'Format email tidak valid.',
        });
      } else {
        const firstSeenRow = seenEmailInFile.get(email);
        if (firstSeenRow !== undefined) {
          errors.push({
            row: excelRow,
            field: 'email',
            message: `Email duplikat dengan baris ${firstSeenRow} di file ini.`,
          });
        } else {
          seenEmailInFile.set(email, excelRow);
        }

        if (existingEmailSet.has(email)) {
          errors.push({
            row: excelRow,
            field: 'email',
            message: 'Email sudah terdaftar di sistem.',
          });
        }
      }

      if (!password || password.length < 8) {
        errors.push({
          row: excelRow,
          field: 'password',
          message: 'Password wajib minimal 8 karakter.',
        });
      }

      const isActive = this.parseAktif(aktifRaw);
      if (isActive === null) {
        errors.push({
          row: excelRow,
          field: 'aktif',
          message: 'Kolom aktif harus bernilai YA atau TIDAK (atau kosong).',
        });
      }

      const scope =
        scopeByKode.get(scopeRaw.toLowerCase()) ??
        scopeByNama.get(scopeRaw.toLowerCase()) ??
        null;

      let resolvedWilayahId: string | null = null;
      let resolvedCabangId: string | null = null;

      if (!scope) {
        errors.push({
          row: excelRow,
          field: 'scope_kode',
          message: `Scope "${scopeRaw || '(kosong)'}" tidak ditemukan.`,
        });
      } else if (!canManageAll && scope.dataScope !== DataScope.CABANG) {
        errors.push({
          row: excelRow,
          field: 'scope_kode',
          message: 'Anda hanya dapat mengimport user dengan scope tingkat cabang.',
        });
      } else if (scope.dataScope === DataScope.ALL) {
        resolvedWilayahId = null;
        resolvedCabangId = null;
      } else if (scope.dataScope === DataScope.WILAYAH) {
        const wilayah =
          wilayahById.get(wilayahRaw.toLowerCase()) ??
          wilayahByNama.get(wilayahRaw.toLowerCase()) ??
          null;
        if (!wilayah) {
          errors.push({
            row: excelRow,
            field: 'wilayah',
            message: wilayahRaw
              ? `Wilayah "${wilayahRaw}" tidak ditemukan.`
              : 'Scope tingkat Wilayah wajib mengisi kolom wilayah.',
          });
        } else {
          resolvedWilayahId = wilayah.id;
        }
      } else {
        // Scope tingkat CABANG
        let matchedWilayah: { id: string; nama: string } | null = null;
        if (wilayahRaw) {
          matchedWilayah =
            wilayahById.get(wilayahRaw.toLowerCase()) ??
            wilayahByNama.get(wilayahRaw.toLowerCase()) ??
            null;
          if (!matchedWilayah) {
            errors.push({
              row: excelRow,
              field: 'wilayah',
              message: `Wilayah "${wilayahRaw}" tidak ditemukan.`,
            });
          }
        }

        if (!cabangRaw) {
          errors.push({
            row: excelRow,
            field: 'cabang',
            message: 'Scope tingkat Cabang wajib mengisi kolom cabang.',
          });
        } else {
          let matchedCabang = cabangById.get(cabangRaw.toLowerCase()) ?? null;
          if (!matchedCabang) {
            const candidates =
              cabangsByNama.get(cabangRaw.toLowerCase()) ?? [];
            if (candidates.length === 1) {
              matchedCabang = candidates[0];
            } else if (candidates.length > 1) {
              if (matchedWilayah) {
                matchedCabang =
                  candidates.find((c) => c.wilayahId === matchedWilayah!.id) ??
                  null;
              } else {
                errors.push({
                  row: excelRow,
                  field: 'cabang',
                  message: `Nama cabang "${cabangRaw}" ditemukan di lebih dari satu wilayah. Isi kolom wilayah untuk membedakan.`,
                });
              }
            }
          }

          if (!matchedCabang) {
            const alreadyAmbiguous = errors.some(
              (e) => e.row === excelRow && e.field === 'cabang',
            );
            if (!alreadyAmbiguous) {
              errors.push({
                row: excelRow,
                field: 'cabang',
                message: `Cabang "${cabangRaw}" tidak ditemukan.`,
              });
            }
          } else {
            if (
              matchedWilayah &&
              matchedCabang.wilayahId &&
              matchedWilayah.id !== matchedCabang.wilayahId
            ) {
              errors.push({
                row: excelRow,
                field: 'cabang',
                message: `Cabang "${matchedCabang.nama}" tidak termasuk dalam wilayah "${matchedWilayah.nama}".`,
              });
            }

            const finalWilayahId =
              matchedCabang.wilayahId ?? matchedWilayah?.id ?? null;

            if (
              actor.dataScope === DataScope.WILAYAH &&
              finalWilayahId !== actor.wilayahId
            ) {
              errors.push({
                row: excelRow,
                field: 'cabang',
                message:
                  'Anda hanya dapat mengimport user pada cabang di wilayah Anda.',
              });
            }

            if (
              actor.dataScope === DataScope.CABANG &&
              matchedCabang.id !== actor.cabangId
            ) {
              errors.push({
                row: excelRow,
                field: 'cabang',
                message:
                  'Anda hanya dapat mengimport user pada cabang Anda sendiri.',
              });
            }

            resolvedWilayahId = finalWilayahId;
            resolvedCabangId = matchedCabang.id;
          }
        }
      }

      if (errors.length === rowErrorsStart && scope && isActive !== null) {
        prepared.push({
          nama,
          email,
          password,
          role: this.mapScopeToRole(scope.kode, scope.dataScope),
          scopeId: scope.id,
          wilayahId: resolvedWilayahId,
          cabangId: resolvedCabangId,
          isActive,
        });
      }
    }

    if (errors.length > 0) {
      throw new BadRequestException({
        message: `Import dibatalkan karena terdapat ${errors.length} kesalahan validasi.`,
        errors,
      });
    }

    // Hash password dalam batch kecil agar tidak memblokir event loop
    const createPayload: Prisma.UserCreateManyInput[] = [];
    const batchSize = 10;
    for (let i = 0; i < prepared.length; i += batchSize) {
      const chunk = prepared.slice(i, i + batchSize);
      const hashedChunk = await Promise.all(
        chunk.map(async (item) => ({
          email: item.email,
          passwordHash: await bcrypt.hash(item.password, 12),
          nama: item.nama,
          role: item.role,
          scopeId: item.scopeId,
          wilayahId: item.wilayahId,
          cabangId: item.cabangId,
          isActive: item.isActive,
        })),
      );
      createPayload.push(...hashedChunk);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.user.createMany({
        data: createPayload,
      });
    });

    return { importedCount: createPayload.length };
  }
}
