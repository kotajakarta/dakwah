dakwah.md — Panduan & Spesifikasi Pengembangan Web App Divisi Dakwah
Dokumen ini adalah panduan resmi bagi Agen AI untuk membangun aplikasi web Divisi Dakwah secara bertahap, terstruktur, dan siap produksi.
---
1. Aturan Wajib Agen AI (Agent Rules)
Baca `api-cabang.md` Terlebih Dahulu: Sebelum membuat modul wilayah/cabang atau migrasi database, WAJIB membaca file `api-cabang.md` di root proyek. Seluruh endpoint, header autentikasi, format request/response, dan prosedur sinkronisasi wilayah-cabang harus mengikuti `api-cabang.md` secara ketat.
Package Manager: Gunakan NPM (`npm install`, `npm run ...`) secara eksklusif. Dilarang menggunakan `pnpm`, `yarn`, atau `bun`.
Strict TypeScript: Aktifkan `strict: true` di `tsconfig.json` (backend & frontend). Dilarang menggunakan tipe `any` secara sembarangan.
Verifikasi Otomatis: Setiap selesai mengerjakan satu fitur atau fase, jalankan verifikasi tipe dan build (`npx tsc --noEmit` dan `npm run build`) untuk memastikan nol error sebelum melanjutkan.
Keamanan Database: Dilarang keras menjalankan perintah destruktif (`prisma migrate reset`, `DROP DATABASE`, `TRUNCATE`) pada database yang sudah berisi data tanpa meminta konfirmasi eksplisit dari pengguna.
Eksekusi Bertahap: Kerjakan sesuai urutan fase di Bagian 7. Setelah menyelesaikan satu fase, laporkan ringkasan perubahan dan tunggu konfirmasi pengguna sebelum lanjut ke fase berikutnya (kecuali diminta langsung lanjut).
---
2. Tech Stack & Arsitektur
Frontend: React + Vite + TypeScript + Tailwind CSS + TanStack Query + React Router + Axios
Backend: NestJS + TypeScript + Prisma ORM + Class-Validator + JWT Auth
Database: PostgreSQL
Object Storage: S3-Compatible Storage (menggunakan `@aws-sdk/client-s3` dan `@aws-sdk/s3-request-presigner` dengan `forcePathStyle: true`)
Struktur Proyek:
```text
  .
  ├── api-cabang.md        # Spesifikasi API Wilayah & Cabang (wajib dibaca)
  ├── dakwah.md            # Dokumen ini
  ├── backend/             # Aplikasi NestJS + Prisma
  └── frontend/            # Aplikasi React + Vite
  ```
---
3. Ruang Lingkup Fitur
Data Cabang Berdasarkan Wilayah:
Mengambil dan menyinkronkan data wilayah & cabang sesuai prosedur di `api-cabang.md`.
Menyimpan salinan lokal (`WilayahRef` dan `CabangRef`) di PostgreSQL sebagai cache/mirror agar relasi database tetap terjaga dan aplikasi tetap berjalan meski API eksternal lambat.
Daftar Ikhwan / Akhwat (`Anggota`):
CRUD data anggota per cabang dengan pemisahan gender (`IKHWAN` / `AKHWAT`).
Upload foto profil ke S3-compatible storage (simpan `objectKey` di DB, bukan URL mentah).
Filter berdasarkan Wilayah, Cabang, Gender, dan pencarian nama/nomor induk.
Data Kegiatan Dakwah (`Kegiatan` & `SesiKegiatan`):
Manajemen master program dakwah (contoh: `PEMBACAAN_ZIKIR`, `KAJIAN_RUTIN`, `DAUROH`, `BAKTI_SOSIAL`, `LAINNYA`).
Pengaturan target peserta (`IKHWAN`, `AKHWAT`, atau `NULL` untuk umum).
Pencatatan sesi pelaksanaan per tanggal (lokasi, pemimpin materi/zikir, catatan, dan upload foto dokumentasi ke S3).
Absensi Program (`Absensi`):
Absensi massal (bulk upsert) per sesi kegiatan dengan status: `HADIR`, `IZIN`, `SAKIT`, `ALPHA`.
Daftar peserta pada halaman absensi otomatis tersaring berdasarkan cabang dan target gender kegiatan.
Rekapitulasi persentase kehadiran per anggota, per kegiatan, per cabang, dan per wilayah, plus ekspor CSV.
Autentikasi & Hak Akses (RBAC):
Role: `SUPER_ADMIN`, `ADMIN_WILAYAH`, `ADMIN_CABANG`, `PETUGAS_ABSENSI`.
Isolasi data (ScopeGuard): `ADMIN_WILAYAH` hanya mengakses cabang di wilayahnya; `ADMIN_CABANG` & `PETUGAS_ABSENSI` hanya mengakses data cabangnya.
---
4. Desain Database (Prisma Schema)
Gunakan struktur dasar berikut di `backend/prisma/schema.prisma` (sesuaikan tipe ID `WilayahRef` dan `CabangRef` dengan format ID di `api-cabang.md`):
`WilayahRef`: `id` (PK dari API), `kode`, `nama`, `syncedAt`
`CabangRef`: `id` (PK dari API), `wilayahId` (FK), `kode`, `nama`, `alamat`, `syncedAt`
`User`: `id`, `email` (unique), `passwordHash`, `nama`, `role`, `wilayahId?`, `cabangId?`, `isActive`
`Anggota`: `id`, `cabangId` (FK), `nomorInduk?` (unique), `namaLengkap`, `gender` (`IKHWAN` | `AKHWAT`), `noHp?`, `alamat?`, `tanggalLahir?`, `fotoKey?`, `isActive`
`Kegiatan`: `id`, `cabangId` (FK), `nama`, `kategori`, `deskripsi?`, `targetGender?`, `isRutin`
`SesiKegiatan`: `id`, `kegiatanId` (FK), `tanggal`, `lokasi?`, `pemimpinMateri?`, `catatan?`, `dokumentasiKeys` (`String[]`)
`Absensi`: `id`, `sesiKegiatanId` (FK), `anggotaId` (FK), `status` (`HADIR` | `IZIN` | `SAKIT` | `ALPHA`), `waktuCheckIn?`, `keterangan?`, `dicatatOlehId?` — dengan constraint `@@unique([sesiKegiatanId, anggotaId])`.
---
5. Standar Backend (NestJS)
Modularisasi: Pisahkan modul menjadi `auth`, `users`, `cabang-wilayah`, `anggota`, `kegiatan`, `absensi`, `storage`, dan `prisma`.
Validasi: Aktifkan global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
Storage S3:
Gunakan environment variables: `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`.
Validasi MIME type (hanya gambar/PDF sesuai kebutuhan) dan batas ukuran file (maks 5MB).
Sediakan fungsi `getPresignedUrl(key)` untuk menampilkan gambar secara aman di frontend.
Endpoint Inti:
`POST /api/auth/login`, `GET /api/auth/me`
`GET /api/wilayah`, `GET /api/cabang?wilayahId=...`, `POST /api/cabang/sync`
`GET/POST/PATCH/DELETE /api/anggota`
`GET/POST/PATCH/DELETE /api/kegiatan`
`GET/POST/PATCH/DELETE /api/kegiatan/:id/sesi`
`GET /api/sesi/:sesiId/absensi`, `POST /api/sesi/:sesiId/absensi/bulk`
`GET /api/laporan/kehadiran` (filter wilayah, cabang, rentang tanggal)
---
6. Standar Frontend (React + Vite)
Tata Letak: Sidebar navigasi responsif (desktop & mobile) dengan menu: Dashboard, Wilayah & Cabang, Ikhwan/Akhwat, Kegiatan Dakwah, Absensi, Laporan, dan Manajemen User (khusus Admin).
UX Absensi Cepat:
Di halaman detail sesi kegiatan, tampilkan tabel/kartu daftar anggota dengan tombol toggle status cepat (`H`, `I`, `S`, `A`) dan tombol "Tandai Semua Hadir".
Simpan perubahan dalam satu request bulk (`POST /api/sesi/:sesiId/absensi/bulk`).
Filter Berjenjang: Dropdown Wilayah otomatis memfilter dropdown Cabang di semua halaman daftar dan laporan.
State & Error Handling: Gunakan TanStack Query untuk caching data, tampilkan loading skeleton, dan notifikasi toast untuk sukses/error.
---
7. Tahapan Eksekusi (Checklist Agen AI)
[ ] Fase 1: Inisialisasi & Fondasi
Baca `api-cabang.md`.
Inisialisasi proyek `backend/` (NestJS) dan `frontend/` (React Vite + Tailwind) menggunakan `npm`.
Buat `.env.example` di `backend/` dan `frontend/`.
Setup `PrismaModule`, skema database, dan migrasi awal.
Setup `StorageModule` (S3-compatible) dan `CabangWilayahModule` sesuai `api-cabang.md`.
Jalankan `npx tsc --noEmit` pada kedua proyek.
[ ] Fase 2: Autentikasi, RBAC & Master Ikhwan/Akhwat
Implementasi `AuthModule` (JWT + `RolesGuard` + `ScopeGuard`) dan seed akun `SUPER_ADMIN` awal.
Implementasi CRUD `Anggota` (Ikhwan/Akhwat) + upload foto ke S3.
Bangun halaman Login, Layout Sidebar, halaman Wilayah/Cabang (+ tombol Sync), dan halaman CRUD Ikhwan/Akhwat di frontend.
Verifikasi `npx tsc --noEmit` & `npm run build`.
[ ] Fase 3: Kegiatan Dakwah & Absensi Program
Implementasi CRUD `Kegiatan` dan `SesiKegiatan` (+ upload foto dokumentasi ke S3).
Implementasi endpoint `Absensi` (get by sesi & bulk upsert).
Bangun halaman Kegiatan, detail Sesi, dan antarmuka Absensi Massal 1-klik di frontend.
Verifikasi `npx tsc --noEmit` & `npm run build`.
[ ] Fase 4: Dashboard & Rekap Laporan
Buat endpoint statistik dashboard (total Ikhwan/Akhwat, jumlah cabang aktif, grafik kehadiran program zikir/kajian).
Buat halaman Dashboard dan halaman Laporan Kehadiran dengan filter Wilayah/Cabang/Tanggal serta ekspor CSV.
Verifikasi akhir `npx tsc --noEmit` & `npm run build` di backend dan frontend.