export type Role =
  | 'SUPER_ADMIN'
  | 'ADMIN_WILAYAH'
  | 'ADMIN_CABANG'
  | 'PETUGAS_ABSENSI';

export type Gender = 'IKHWAN' | 'AKHWAT';

export type StatusTekamul = 'LULUS_TEKAMUL' | 'TIDAK_TEKAMUL';

export type StatusZikir = 'RABITALI' | 'TESBIHLI' | 'BELUM_KEDUANYA';

export type StatusNikah = 'BELUM_MENIKAH' | 'SUDAH_MENIKAH';

export type StatusPasangan = 'HOCA_EFENDI' | 'LAINNYA';

export type KategoriKegiatan =
  | 'PEMBACAAN_ZIKIR'
  | 'KAJIAN_RUTIN'
  | 'DAUROH'
  | 'BAKTI_SOSIAL'
  | 'SEMINAR'
  | 'LAINNYA';

export type StatusAbsensi = 'HADIR' | 'IZIN' | 'SAKIT' | 'ALPHA';

export type DataScope = 'ALL' | 'WILAYAH' | 'CABANG';

export type AppModuleKey =
  | 'DASHBOARD'
  | 'WILAYAH_CABANG'
  | 'ANGGOTA'
  | 'KEGIATAN'
  | 'ABSENSI'
  | 'LAPORAN'
  | 'USERS';

export type PermissionAction = 'view' | 'create' | 'update' | 'delete';

export interface ModulePermissionFlags {
  view: boolean;
  create: boolean;
  update: boolean;
  delete: boolean;
}

export type ModulePermissionMap = Record<AppModuleKey, ModulePermissionFlags>;

export interface ScopePermissionItem {
  id?: string;
  module: AppModuleKey;
  canView: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}

export interface AccessScopeItem {
  id: string;
  kode: string;
  nama: string;
  deskripsi: string | null;
  dataScope: DataScope;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
  permissions: ScopePermissionItem[];
  _count: { users: number };
}

export interface AuthUser {
  id: string;
  email: string;
  username?: string;
  nama: string;
  role: Role;
  scopeId: string | null;
  scope: {
    id: string;
    kode: string;
    nama: string;
    dataScope: DataScope;
  } | null;
  dataScope: DataScope;
  wilayahId: string | null;
  cabangId: string | null;
  wilayah?: { id: string; nama: string } | null;
  cabang?: { id: string; nama: string; wilayahId?: string | null } | null;
  permissions: ModulePermissionMap;
  ssoRoleCode?: string | null;
  divisi?: string | null;
}

export interface WilayahItem {
  id: string;
  nama: string;
  syncedAt: string;
  _count: { cabangs: number };
}

export interface CabangItem {
  id: string;
  wilayahId: string | null;
  nama: string;
  namaResmi: string | null;
  namaGlodemy: string | null;
  alamatProvName: string | null;
  alamatKabName: string | null;
  alamatKecName: string | null;
  isActive: boolean;
  syncedAt: string;
  wilayah: { id: string; nama: string } | null;
}

export interface AnggotaItem {
  id: string;
  cabangId: string;
  nomorInduk: string | null;
  namaLengkap: string;
  gender: Gender;
  noHp: string | null;
  alamat: string | null;
  tanggalLahir: string | null;
  statusTekamul: StatusTekamul;
  statusZikir: StatusZikir;
  statusNikah: StatusNikah;
  namaPasangan: string | null;
  statusPasangan: StatusPasangan | null;
  fotoKey: string | null;
  fotoUrl: string | null;
  isActive: boolean;
  createdAt: string;
  cabang: {
    id: string;
    nama: string;
    wilayahId: string | null;
    wilayah: { id: string; nama: string } | null;
  };
}

/** Master kegiatan dakwah: dibuat admin pusat, berlaku untuk semua cabang. */
export interface KegiatanItem {
  id: string;
  nama: string;
  kategori: KategoriKegiatan;
  deskripsi: string | null;
  targetGender: Gender | null;
  isRutin: boolean;
  createdAt: string;
  _count?: { sesi: number };
}

export interface SesiKegiatanItem {
  id: string;
  kegiatanId: string;
  cabangId: string;
  cabang?: {
    id: string;
    nama: string;
    wilayahId: string | null;
    wilayah: { id: string; nama: string } | null;
  };
  tanggal: string;
  lokasi: string | null;
  pemimpinMateri: string | null;
  catatan: string | null;
  dokumentasiKeys: string[];
  dokumentasiUrls: string[];
  createdAt: string;
  _count?: { absensi: number };
}

export interface KegiatanDetail extends KegiatanItem {
  sesi: SesiKegiatanItem[];
}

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
    waktuCheckIn: string | null;
    keterangan: string | null;
    updatedAt: string;
  } | null;
}

export interface AbsensiSesiResponse {
  sesi: {
    id: string;
    kegiatanId: string;
    cabangId: string;
    tanggal: string;
    lokasi: string | null;
    pemimpinMateri: string | null;
    catatan: string | null;
    kegiatan: {
      id: string;
      nama: string;
      kategori: KategoriKegiatan;
      targetGender: Gender | null;
    };
    cabang: {
      id: string;
      nama: string;
      wilayah: { id: string; nama: string } | null;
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

export interface DashboardResponse {
  ringkasan: {
    totalIkhwan: number;
    totalAkhwat: number;
    totalAnggota: number;
    totalCabangAktif: number;
    totalWilayah: number;
    totalKegiatan: number;
    totalSesiBulanIni: number;
    persentaseKehadiranBulanIni: number;
  };
  kehadiranPerKategori: Array<{
    kategori: KategoriKegiatan;
    totalSesi: number;
    hadir: number;
    izin: number;
    sakit: number;
    alpha: number;
    totalCatatan: number;
    persentaseHadir: number;
  }>;
  trenKehadiran: Array<{
    bulan: string;
    hadir: number;
    izin: number;
    sakit: number;
    alpha: number;
    total: number;
    persentaseHadir: number;
  }>;
  sesiTerbaru: Array<{
    id: string;
    tanggal: string;
    lokasi: string | null;
    pemimpinMateri: string | null;
    kegiatan: {
      id: string;
      nama: string;
      kategori: KategoriKegiatan;
      targetGender: Gender | null;
    };
    cabang: {
      id: string;
      nama: string;
      wilayah: { id: string; nama: string } | null;
    };
    hadir: number;
    izin: number;
    sakit: number;
    alpha: number;
    totalCatatan: number;
    persentaseHadir: number;
  }>;
}

export interface LaporanKehadiranResponse {
  ringkasan: {
    totalSesi: number;
    totalCatatan: number;
    hadir: number;
    izin: number;
    sakit: number;
    alpha: number;
    persentaseHadir: number;
  };
  perAnggota: Array<{
    anggotaId: string;
    nomorInduk: string | null;
    namaLengkap: string;
    gender: Gender;
    cabangNama: string;
    wilayahNama: string;
    hadir: number;
    izin: number;
    sakit: number;
    alpha: number;
    total: number;
    persentaseHadir: number;
  }>;
  perKegiatan: Array<{
    kegiatanId: string;
    nama: string;
    kategori: KategoriKegiatan;
    totalCabang: number;
    totalSesi: number;
    hadir: number;
    izin: number;
    sakit: number;
    alpha: number;
    total: number;
    persentaseHadir: number;
  }>;
  perCabang: Array<{
    cabangId: string;
    cabangNama: string;
    wilayahNama: string;
    totalSesi: number;
    hadir: number;
    izin: number;
    sakit: number;
    alpha: number;
    total: number;
    persentaseHadir: number;
  }>;
  perWilayah: Array<{
    wilayahId: string;
    wilayahNama: string;
    totalCabang: number;
    hadir: number;
    izin: number;
    sakit: number;
    alpha: number;
    total: number;
    persentaseHadir: number;
  }>;
}

export interface UserItem {
  id: string;
  email: string;
  nama: string;
  role: Role;
  scopeId: string | null;
  scope: {
    id: string;
    kode: string;
    nama: string;
    dataScope: DataScope;
  } | null;
  wilayahId: string | null;
  cabangId: string | null;
  isActive: boolean;
  createdAt: string;
  wilayah: { id: string; nama: string } | null;
  cabang: { id: string; nama: string; wilayahId: string | null } | null;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
