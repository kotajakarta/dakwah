import {
  AppModuleKey,
  DataScope,
  Gender,
  KategoriKegiatan,
  PrismaClient,
  Role,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as dotenv from 'dotenv';
import { resolve } from 'path';

dotenv.config({ path: resolve(process.cwd(), '..', '.env') });
dotenv.config({ path: resolve(process.cwd(), '.env') });

const prisma = new PrismaClient();

interface DefaultScopeDef {
  kode: string;
  nama: string;
  deskripsi: string;
  dataScope: DataScope;
  permissions: Record<
    AppModuleKey,
    { canView: boolean; canCreate: boolean; canUpdate: boolean; canDelete: boolean }
  >;
}

const ALL_TRUE = {
  canView: true,
  canCreate: true,
  canUpdate: true,
  canDelete: true,
};
const VIEW_ONLY = {
  canView: true,
  canCreate: false,
  canUpdate: false,
  canDelete: false,
};
const NONE = {
  canView: false,
  canCreate: false,
  canUpdate: false,
  canDelete: false,
};

const DEFAULT_SCOPES: DefaultScopeDef[] = [
  {
    kode: 'SUPER_ADMIN',
    nama: 'Super Admin',
    deskripsi: 'Akses penuh seluruh wilayah, cabang, modul, dan manajemen scope.',
    dataScope: DataScope.ALL,
    permissions: {
      DASHBOARD: ALL_TRUE,
      WILAYAH_CABANG: ALL_TRUE,
      ANGGOTA: ALL_TRUE,
      KEGIATAN: ALL_TRUE,
      ABSENSI: ALL_TRUE,
      LAPORAN: ALL_TRUE,
      USERS: ALL_TRUE,
    },
  },
  {
    kode: 'ADMIN_WILAYAH',
    nama: 'Admin Wilayah',
    deskripsi: 'Mengelola data cabang, anggota, kegiatan, absensi, dan user dalam satu wilayah.',
    dataScope: DataScope.WILAYAH,
    permissions: {
      DASHBOARD: VIEW_ONLY,
      WILAYAH_CABANG: VIEW_ONLY,
      ANGGOTA: ALL_TRUE,
      KEGIATAN: ALL_TRUE,
      ABSENSI: ALL_TRUE,
      LAPORAN: VIEW_ONLY,
      USERS: ALL_TRUE,
    },
  },
  {
    kode: 'ADMIN_CABANG',
    nama: 'Admin Cabang',
    deskripsi: 'Mengelola anggota, kegiatan, dan absensi pada satu cabang.',
    dataScope: DataScope.CABANG,
    permissions: {
      DASHBOARD: VIEW_ONLY,
      WILAYAH_CABANG: VIEW_ONLY,
      ANGGOTA: ALL_TRUE,
      KEGIATAN: ALL_TRUE,
      ABSENSI: ALL_TRUE,
      LAPORAN: VIEW_ONLY,
      USERS: NONE,
    },
  },
  {
    kode: 'PETUGAS_ABSENSI',
    nama: 'Petugas Absensi',
    deskripsi: 'Melihat daftar anggota/kegiatan dan mencatat sesi serta absensi cabang.',
    dataScope: DataScope.CABANG,
    permissions: {
      DASHBOARD: VIEW_ONLY,
      WILAYAH_CABANG: VIEW_ONLY,
      ANGGOTA: VIEW_ONLY,
      KEGIATAN: {
        canView: true,
        canCreate: true,
        canUpdate: true,
        canDelete: false,
      },
      ABSENSI: {
        canView: true,
        canCreate: true,
        canUpdate: true,
        canDelete: false,
      },
      LAPORAN: VIEW_ONLY,
      USERS: NONE,
    },
  },
];

interface DefaultKegiatanDef {
  nama: string;
  kategori: KategoriKegiatan;
  deskripsi: string;
  targetGender: Gender | null;
  isRutin: boolean;
}

/**
 * Master kegiatan dakwah yang berlaku untuk semua cabang.
 * Cabang tinggal membuat sesi pelaksanaan dan mengisi absensi.
 */
const DEFAULT_KEGIATAN: DefaultKegiatanDef[] = [
  {
    nama: 'Hatim Naksi dan Qadiri',
    kategori: KategoriKegiatan.PEMBACAAN_ZIKIR,
    deskripsi: 'Pembacaan Hatim Naksibendi dan Qadiri.',
    targetGender: null,
    isRutin: true,
  },
  {
    nama: 'Seminar Akhwat',
    kategori: KategoriKegiatan.SEMINAR,
    deskripsi: 'Seminar dakwah khusus akhwat.',
    targetGender: Gender.AKHWAT,
    isRutin: true,
  },
  {
    nama: 'Seminar Ihvan',
    kategori: KategoriKegiatan.SEMINAR,
    deskripsi: 'Seminar dakwah khusus ikhwan.',
    targetGender: Gender.IKHWAN,
    isRutin: true,
  },
];

async function main(): Promise<void> {
  const scopeByKode = new Map<string, string>();

  for (const def of DEFAULT_SCOPES) {
    const scope = await prisma.accessScope.upsert({
      where: { kode: def.kode },
      update: {
        nama: def.nama,
        deskripsi: def.deskripsi,
        dataScope: def.dataScope,
        isSystem: true,
      },
      create: {
        kode: def.kode,
        nama: def.nama,
        deskripsi: def.deskripsi,
        dataScope: def.dataScope,
        isSystem: true,
      },
    });
    scopeByKode.set(def.kode, scope.id);

    for (const mod of Object.values(AppModuleKey)) {
      const perm = def.permissions[mod];
      await prisma.scopePermission.upsert({
        where: {
          scopeId_module: {
            scopeId: scope.id,
            module: mod,
          },
        },
        update: {},
        create: {
          scopeId: scope.id,
          module: mod,
          canView: perm.canView,
          canCreate: perm.canCreate,
          canUpdate: perm.canUpdate,
          canDelete: perm.canDelete,
        },
      });
    }
  }

  const email = (process.env.SEED_ADMIN_EMAIL || 'admin@dakwah.local')
    .trim()
    .toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD || 'AdminDakwah123!';
  const nama = process.env.SEED_ADMIN_NAME || 'Super Admin Dakwah';
  const passwordHash = await bcrypt.hash(password, 12);
  const superAdminScopeId = scopeByKode.get('SUPER_ADMIN') ?? null;

  await prisma.user.upsert({
    where: { email },
    update: {
      scopeId: superAdminScopeId,
    },
    create: {
      email,
      passwordHash,
      nama,
      role: Role.SUPER_ADMIN,
      scopeId: superAdminScopeId,
      isActive: true,
    },
  });

  // Hubungkan user existing yang belum punya scopeId berdasarkan role-nya
  const unlinkedUsers = await prisma.user.findMany({
    where: { scopeId: null },
    select: { id: true, role: true },
  });
  for (const u of unlinkedUsers) {
    const mappedScopeId = scopeByKode.get(u.role);
    if (mappedScopeId) {
      await prisma.user.update({
        where: { id: u.id },
        data: { scopeId: mappedScopeId },
      });
    }
  }

  // Master kegiatan: hanya dibuat jika belum ada, perubahan dari admin tidak ditimpa
  for (const def of DEFAULT_KEGIATAN) {
    await prisma.kegiatan.upsert({
      where: { nama: def.nama },
      update: {},
      create: {
        nama: def.nama,
        kategori: def.kategori,
        deskripsi: def.deskripsi,
        targetGender: def.targetGender,
        isRutin: def.isRutin,
      },
    });
  }

  console.log(
    `Seed selesai: ${DEFAULT_SCOPES.length} scope sistem, ${DEFAULT_KEGIATAN.length} master kegiatan & akun SUPER_ADMIN siap.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error('Gagal menjalankan seed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
