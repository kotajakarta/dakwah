dakwah.md — Panduan & Spesifikasi Pengembangan Web App Divisi Dakwah
Dokumen ini adalah panduan resmi bagi Agen AI untuk membangun aplikasi web Divisi Dakwah secara bertahap, terstruktur, dan siap produksi.
---
1. Aturan Wajib Agen AI (Agent Rules)
Baca `api-cabang.md` Terlebih Dahulu: Sebelum membuat modul wilayah/cabang atau migrasi database, WAJIB membaca file `api-cabang.md` di root proyek. Seluruh endpoint, header autentikasi, format request/response, dan prosedur sinkronisasi wilayah-cabang harus mengikuti `api-cabang.md` secara ketat.
Baca `api-sso.md` untuk Autentikasi: Login aplikasi sepenuhnya memakai Pusdatin Centralized SSO. Perubahan modul `auth` (frontend maupun backend) wajib mengikuti `api-sso.md`. Klien SSO adalah klien publik `pusdatin-spa`; dilarang menyimpan `clientSecret` di kode, `.env`, atau bundle frontend.
Package Manager: Gunakan NPM (`npm install`, `npm run ...`) secara eksklusif. Dilarang menggunakan `pnpm`, `yarn`, atau `bun`.
Strict TypeScript: Aktifkan `strict: true` di `tsconfig.json` (backend & frontend). Dilarang menggunakan tipe `any` secara sembarangan.
Verifikasi Otomatis: Setiap selesai mengerjakan satu fitur atau fase, jalankan verifikasi tipe dan build (`npx tsc --noEmit` dan `npm run build`) untuk memastikan nol error sebelum melanjutkan.
Keamanan Database: Dilarang keras menjalankan perintah destruktif (`prisma migrate reset`, `DROP DATABASE`, `TRUNCATE`) pada database yang sudah berisi data tanpa meminta konfirmasi eksplisit dari pengguna.
Eksekusi Bertahap: Kerjakan sesuai urutan fase di Bagian 7. Setelah menyelesaikan satu fase, laporkan ringkasan perubahan dan tunggu konfirmasi pengguna sebelum lanjut ke fase berikutnya (kecuali diminta langsung lanjut).
---
2. Tech Stack & Arsitektur
Frontend: React + Vite + TypeScript + Tailwind CSS + TanStack Query + React Router + Axios
Backend: NestJS + TypeScript + Prisma ORM + Class-Validator + Passport JWT (verifikasi RS256 via JWKS dengan `jwks-rsa`)
Autentikasi: Pusdatin Centralized SSO — OAuth 2.0 Authorization Code + PKCE (S256) di frontend, OIDC Resource Server di backend
Database: PostgreSQL
Object Storage: S3-Compatible Storage (menggunakan `@aws-sdk/client-s3` dan `@aws-sdk/s3-request-presigner` dengan `forcePathStyle: true`)
Struktur Proyek:
```text
  .
  ├── api-cabang.md        # Spesifikasi API Wilayah & Cabang (wajib dibaca)
  ├── api-sso.md           # Spesifikasi Pusdatin Centralized SSO (wajib dibaca untuk modul auth)
  ├── dakwah.md            # Dokumen ini
  ├── docs/                # Spesifikasi desain & rencana implementasi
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
`Kegiatan` adalah master program dakwah yang bersifat global: dibuat, diubah, dan dihapus hanya oleh akun scope pusat (`ALL`), lalu berlaku untuk semua cabang. Nama kegiatan unik.
Kategori: `PEMBACAAN_ZIKIR`, `KAJIAN_RUTIN`, `DAUROH`, `BAKTI_SOSIAL`, `SEMINAR`, `LAINNYA`.
Pengaturan target peserta (`IKHWAN`, `AKHWAT`, atau `NULL` untuk umum).
`SesiKegiatan` adalah pelaksanaan kegiatan oleh satu cabang pada satu tanggal (cabang pelaksana, lokasi, pemimpin materi/zikir, catatan, dan upload foto dokumentasi ke S3).
Akun scope `CABANG` selalu membuat sesi untuk cabangnya sendiri; akun scope `ALL`/`WILAYAH` wajib memilih cabang pelaksana yang masih dalam cakupannya.
Daftar sesi pada setiap kegiatan otomatis tersaring sesuai cakupan akun (pusat melihat semua cabang, wilayah melihat cabang di wilayahnya, cabang hanya melihat sesinya sendiri).
Kegiatan yang sudah memiliki sesi di cabang mana pun tidak dapat dihapus.
Absensi Program (`Absensi`):
Absensi massal (bulk upsert) per sesi kegiatan dengan status: `HADIR`, `IZIN`, `SAKIT`, `ALPHA`.
Daftar peserta pada halaman absensi otomatis tersaring berdasarkan cabang pelaksana sesi dan target gender kegiatan.
Rekapitulasi persentase kehadiran per anggota, per kegiatan, per cabang, dan per wilayah, plus ekspor CSV.
Autentikasi & Hak Akses (RBAC):
Login hanya lewat Pusdatin SSO (tidak ada login email/password lokal). Frontend menjalankan alur PKCE, menyimpan `access_token` & `refresh_token`, melakukan refresh otomatis saat `401` (single-flight karena SSO menerapkan Refresh Token Rotation), dan Single Logout.
Backend memverifikasi `access_token` secara lokal lewat JWKS SSO: algoritma `RS256` saja, serta wajib cek `iss`, `aud`, dan `exp`.
Role, `dataScope`, dan permission modul dipetakan langsung dari klaim SSO (`userScope`, `activeRoleCode`):
- `PUSAT`/`GLOBAL`/`ALL` atau role `SUPER_ADMIN`/`ADMIN_PUSAT` → `SUPER_ADMIN`, scope `ALL`, akses penuh.
- `WILAYAH` atau role yang mengandung `WILAYAH` → `ADMIN_WILAYAH`, scope `WILAYAH`.
- Selain itu scope `CABANG`: role yang mengandung `ADMIN` → `ADMIN_CABANG`, lainnya → `PETUGAS_ABSENSI`.
Izin modul (view/create/update/delete) dibaca dari matriks `AccessScope`/`ScopePermission` yang dikelola di menu Hak Akses (`/hak-akses`), dengan urutan pencocokan: (1) `AccessScope.kode` sama dengan `activeRoleCode` SSO (huruf kapital), (2) `AccessScope.kode` sama dengan role lokal hasil pemetaan (4 scope sistem hasil seed), (3) matriks bawaan di kode. Hasil pencocokan di-cache 60 detik dan langsung diinvalidasi saat scope dibuat/diubah/dihapus. `dataScope` milik `AccessScope` diabaikan untuk akun SSO, dan `SUPER_ADMIN` selalu akses penuh.
Setiap request terautentikasi menyinkronkan shadow record `User` lokal (upsert) agar FK `Absensi.dicatatOlehId` tetap valid. `wilayahId`/`cabangId` dari SSO tetap dipakai untuk isolasi data walaupun belum ada di `WilayahRef`/`CabangRef` lokal.
Isolasi data (`ScopeService`): `ADMIN_WILAYAH` hanya mengakses cabang di wilayahnya; `ADMIN_CABANG` & `PETUGAS_ABSENSI` hanya mengakses data cabangnya. Kepemilikan cabang divalidasi di layer service, bukan hanya dari parameter route.
---
4. Desain Database (Prisma Schema)
Gunakan struktur dasar berikut di `backend/prisma/schema.prisma` (sesuaikan tipe ID `WilayahRef` dan `CabangRef` dengan format ID di `api-cabang.md`):
`WilayahRef`: `id` (PK dari API), `nama`, `syncedAt`
`CabangRef`: `id` (PK dari API), `wilayahId?` (FK), `nama`, `namaResmi?`, `namaGlodemy?`, `alamatProvName?`, `alamatKabName?`, `alamatKecName?`, `isActive`, `syncedAt`
`AccessScope`: `id`, `kode` (unique), `nama`, `deskripsi?`, `dataScope` (`ALL` | `WILAYAH` | `CABANG`), `isSystem`
`ScopePermission`: `id`, `scopeId` (FK), `module` (`AppModuleKey`), `canView`, `canCreate`, `canUpdate`, `canDelete` — dengan constraint `@@unique([scopeId, module])`.
`User`: `id`, `email` (unique), `passwordHash`, `nama`, `role`, `scopeId?`, `wilayahId?`, `cabangId?`, `isActive` — untuk akun SSO, record ini adalah shadow record yang di-upsert otomatis dari klaim SSO; `passwordHash` hanya berisi sentinel karena password dikelola oleh SSO. Tidak ada endpoint CRUD/import user; record dibuat dan diperbarui hanya oleh sinkronisasi SSO.
`Anggota`: `id`, `cabangId` (FK), `nomorInduk?` (unique), `namaLengkap`, `gender` (`IKHWAN` | `AKHWAT`), `noHp?`, `alamat?`, `tanggalLahir?`, `statusTekamul`, `statusZikir`, `statusNikah`, `namaPasangan?`, `statusPasangan?`, `fotoKey?`, `isActive`
`Kegiatan` (master global, tanpa cabang): `id`, `nama` (unique), `kategori`, `deskripsi?`, `targetGender?`, `isRutin`
`SesiKegiatan` (pelaksanaan per cabang): `id`, `kegiatanId` (FK, `onDelete: Restrict`), `cabangId` (FK ke `CabangRef`, `onDelete: Restrict`), `tanggal`, `lokasi?`, `pemimpinMateri?`, `catatan?`, `dokumentasiKeys` (`String[]`)
`Absensi`: `id`, `sesiKegiatanId` (FK), `anggotaId` (FK), `status` (`HADIR` | `IZIN` | `SAKIT` | `ALPHA`), `waktuCheckIn?`, `keterangan?`, `dicatatOlehId?` — dengan constraint `@@unique([sesiKegiatanId, anggotaId])`.
---
5. Standar Backend (NestJS)
Modularisasi: Pisahkan modul menjadi `auth`, `scopes`, `cabang-wilayah`, `anggota`, `kegiatan`, `absensi`, `laporan`, `storage`, dan `prisma`.
SSO: Gunakan environment variables `SSO_ISSUER` (trailing slash dinormalisasi) dan `SSO_CLIENT_ID` (`pusdatin-spa`, dipakai sebagai `aud`). Frontend memakai `VITE_SSO_ISSUER` dan `VITE_SSO_CLIENT_ID`.
Validasi: Aktifkan global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
Storage S3:
Gunakan environment variables: `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`.
Validasi MIME type (hanya gambar/PDF sesuai kebutuhan) dan batas ukuran file (maks 5MB).
Sediakan fungsi `getPresignedUrl(key)` untuk menampilkan gambar secara aman di frontend.
Endpoint Inti:
`GET /api/auth/me` (login via Pusdatin SSO: OAuth 2.0 PKCE di frontend, verifikasi JWT RS256/JWKS di backend; tidak ada endpoint login lokal)
`GET /api/wilayah`, `GET /api/cabang?wilayahId=...`, `POST /api/cabang/sync`
`GET/POST/PATCH/DELETE /api/anggota`
`GET /api/kegiatan`, `GET /api/kegiatan/:id` (sesi di dalamnya tersaring sesuai cakupan akun)
`POST/PATCH/DELETE /api/kegiatan` (khusus scope `ALL`)
`GET/POST /api/kegiatan/:id/sesi`, `PATCH/DELETE /api/kegiatan/:id/sesi/:sesiId`, `POST /api/kegiatan/:id/sesi/:sesiId/dokumentasi`
`GET/POST/PATCH/DELETE /api/scopes` (matriks hak akses; tulis khusus scope `ALL`)
`GET /api/sesi/:sesiId/absensi`, `POST /api/sesi/:sesiId/absensi/bulk`
`GET /api/laporan/dashboard`, `GET /api/laporan/kehadiran`, `GET /api/laporan/kehadiran/csv` (filter wilayah, cabang, rentang tanggal)
---
6. Standar Frontend (React + Vite)
Tata Letak: Sidebar navigasi responsif (desktop & mobile) dengan menu: Dashboard, Wilayah & Cabang, Ikhwan/Akhwat, Kegiatan Dakwah, Absensi, Laporan, dan Hak Akses (grup Pengaturan, route `/hak-akses`; `/users` dialihkan ke sana; tampil hanya untuk akun dengan izin modul `USERS` view). Halaman Hak Akses hanya berisi matriks scope; tidak ada manajemen akun user karena akun dikelola di Pusdatin SSO. Perubahan matriks hanya dapat dilakukan akun scope `ALL`.
Login: Halaman Login hanya berisi tombol "Masuk dengan SSO Pusdatin"; callback ditangani di route `/auth/callback` (aman terhadap double-invoke React StrictMode agar `code` tidak ditukar dua kali, dan menolak `state` tidak cocok atau parameter `error` dari SSO).
Kegiatan: Form master kegiatan hanya tampil untuk akun scope `ALL`. Form sesi menampilkan pilihan cabang pelaksana untuk akun scope `ALL`/`WILAYAH`.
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
Implementasi `AuthModule` (verifikasi JWT SSO via JWKS + `PermissionsGuard` + `ScopeService`) sesuai `api-sso.md`.
Implementasi CRUD `Anggota` (Ikhwan/Akhwat) + upload foto ke S3.
Bangun halaman Login, Layout Sidebar, halaman Wilayah/Cabang (+ tombol Sync), dan halaman CRUD Ikhwan/Akhwat di frontend.
Verifikasi `npx tsc --noEmit` & `npm run build`.
[ ] Fase 3: Kegiatan Dakwah & Absensi Program
Implementasi CRUD `Kegiatan` (master global, khusus pusat) dan `SesiKegiatan` per cabang (+ upload foto dokumentasi ke S3).
Implementasi endpoint `Absensi` (get by sesi & bulk upsert).
Bangun halaman Kegiatan, detail Sesi, dan antarmuka Absensi Massal 1-klik di frontend.
Verifikasi `npx tsc --noEmit` & `npm run build`.
[ ] Fase 4: Dashboard & Rekap Laporan
Buat endpoint statistik dashboard (total Ikhwan/Akhwat, jumlah cabang aktif, grafik kehadiran program zikir/kajian).
Buat halaman Dashboard dan halaman Laporan Kehadiran dengan filter Wilayah/Cabang/Tanggal serta ekspor CSV.
Verifikasi akhir `npx tsc --noEmit` & `npm run build` di backend dan frontend.