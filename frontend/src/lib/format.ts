import type {
  AppModuleKey,
  DataScope,
  Gender,
  KategoriKegiatan,
  Role,
  StatusAbsensi,
  StatusNikah,
  StatusPasangan,
  StatusTekamul,
  StatusZikir,
} from '../types/api';

const numberFormatter = new Intl.NumberFormat('id-ID');
const dateFormatter = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const dateTimeFormatter = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '-';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '-';
  return dateFormatter.format(d);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '-';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '-';
  return dateTimeFormatter.format(d);
}

export function formatMonthLabel(ym: string): string {
  const [year, month] = ym.split('-').map(Number);
  if (!year || !month) return ym;
  const d = new Date(year, month - 1, 1);
  return new Intl.DateTimeFormat('id-ID', {
    month: 'short',
    year: '2-digit',
  }).format(d);
}

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN_WILAYAH: 'Admin Wilayah',
  ADMIN_CABANG: 'Admin Cabang',
  PETUGAS_ABSENSI: 'Petugas Absensi',
};

export const GENDER_LABELS: Record<Gender, string> = {
  IKHWAN: 'Ikhwan',
  AKHWAT: 'Akhwat',
};

export const STATUS_TEKAMUL_LABELS: Record<StatusTekamul, string> = {
  LULUS_TEKAMUL: 'Lulus Tekamul',
  TIDAK_TEKAMUL: 'Tidak Tekamul',
};

export const STATUS_ZIKIR_LABELS: Record<StatusZikir, string> = {
  RABITALI: 'Rabitali',
  TESBIHLI: 'Tesbihli',
  BELUM_KEDUANYA: 'Belum Keduanya',
};

export const STATUS_NIKAH_LABELS: Record<StatusNikah, string> = {
  BELUM_MENIKAH: 'Belum Menikah',
  SUDAH_MENIKAH: 'Sudah Menikah',
};

export const STATUS_PASANGAN_LABELS: Record<StatusPasangan, string> = {
  HOCA_EFENDI: 'Hoca Efendi',
  LAINNYA: 'Lainnya',
};

export const KATEGORI_LABELS: Record<KategoriKegiatan, string> = {
  PEMBACAAN_ZIKIR: 'Pembacaan Zikir',
  KAJIAN_RUTIN: 'Kajian Rutin',
  DAUROH: 'Dauroh',
  BAKTI_SOSIAL: 'Bakti Sosial',
  SEMINAR: 'Seminar',
  LAINNYA: 'Lainnya',
};

export const STATUS_ABSENSI_LABELS: Record<StatusAbsensi, string> = {
  HADIR: 'Hadir',
  IZIN: 'Izin',
  SAKIT: 'Sakit',
  ALPHA: 'Alpha',
};

export const DATA_SCOPE_LABELS: Record<DataScope, string> = {
  ALL: 'Pusat (Semua Wilayah & Cabang)',
  WILAYAH: 'Wilayah',
  CABANG: 'Cabang',
};

export const APP_MODULES_ORDERED: Array<{
  key: AppModuleKey;
  label: string;
  description: string;
}> = [
  {
    key: 'DASHBOARD',
    label: 'Dashboard',
    description: 'Ringkasan statistik & grafik kehadiran',
  },
  {
    key: 'WILAYAH_CABANG',
    label: 'Wilayah & Cabang',
    description: 'Data wilayah/cabang & sinkronisasi eSantri',
  },
  {
    key: 'ANGGOTA',
    label: 'Ikhwan & Akhwat',
    description: 'Master data anggota & foto profil',
  },
  {
    key: 'KEGIATAN',
    label: 'Kegiatan Dakwah',
    description: 'Program kegiatan, sesi, & foto dokumentasi',
  },
  {
    key: 'ABSENSI',
    label: 'Absensi Sesi',
    description: 'Pencatatan kehadiran massal per sesi',
  },
  {
    key: 'LAPORAN',
    label: 'Laporan Kehadiran',
    description: 'Rekap kehadiran & ekspor CSV',
  },
  {
    key: 'USERS',
    label: 'Manajemen User & Scope',
    description: 'Kelola akun pengguna, scope, & matriks izin',
  },
];

export function extractApiError(
  error: unknown,
  fallback = 'Terjadi kesalahan. Silakan coba lagi.',
): string {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const resp = (
      error as { response?: { data?: { message?: string | string[] } } }
    ).response;
    const msg = resp?.data?.message;
    if (Array.isArray(msg) && msg.length > 0) {
      return msg[0];
    }
    if (typeof msg === 'string' && msg.trim()) {
      return msg;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}
