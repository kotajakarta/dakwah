# Desain: Matriks Hak Akses (`AccessScope`) Berlaku untuk User SSO

Tanggal: 2026-12-13
Status: Disetujui

## Latar Belakang & Tujuan
Setelah migrasi ke Pusdatin SSO, hak akses modul user SSO dihitung dari matriks hardcoded di `backend/src/auth/sso-mapper.ts`. Tabel `AccessScope`/`ScopePermission` yang dikelola lewat halaman `/users` → "Scope & Matriks Hak Akses" tidak lagi dibaca saat otorisasi, sehingga mengubah matriks tidak berefek dan menyesatkan admin.

Tujuan: admin dapat mengatur izin modul (view/create/update/delete) per role SSO dari `/users` tanpa deploy ulang, dan perubahan berlaku segera.

## Goals
- Izin modul user SSO dibaca dari `AccessScope` + `ScopePermission`.
- Kode scope dapat dicocokkan dengan kode role SSO (`activeRoleCode`) untuk pengaturan per role SSO.
- 4 scope sistem hasil seed (`SUPER_ADMIN`, `ADMIN_WILAYAH`, `ADMIN_CABANG`, `PETUGAS_ABSENSI`) langsung efektif sebagai fallback.
- Perubahan matriks berlaku segera (cache diinvalidasi saat scope diubah/dihapus).

## Non-Goals
- Mengubah tab daftar user lokal (create/import) di `/users`.
- Mengubah skema database (tidak ada migrasi).

## Anti-Goals
- Matriks tidak boleh dapat memperluas isolasi data: `dataScope`, `wilayahId`, `cabangId`, dan `role` tetap dari klaim SSO.
- Admin pusat tidak boleh terkunci karena salah centang: `SUPER_ADMIN` tetap akses penuh.

## Approaches
1. **Dipilih — Resolver bertingkat, izin dari DB, isolasi dari SSO.** Cocokkan `AccessScope.kode` dengan `activeRoleCode`, fallback ke kode role lokal hasil mapping, fallback terakhir ke matriks hardcoded. Aman (isolasi tetap SSO) dan fleksibel per role SSO.
2. Ambil `dataScope` juga dari `AccessScope`. Ditolak: membuka eskalasi (akun cabang dapat akses wilayah lewat matriks).
3. Cocokkan hanya lewat role lokal. Ditolak: tidak bisa membedakan beberapa role SSO yang sama-sama dipetakan ke `PETUGAS_ABSENSI`.

## Desain
- Service baru `SsoScopeResolver` (`backend/src/auth/sso-scope.resolver.ts`), diekspor oleh `AuthModule` (global).
  - `resolve(mapped: MappedSsoAuthContext, activeRoleCode?: string | null): Promise<ResolvedSsoScope>` mengembalikan `{ scopeId, scopeKode, scopeNama, permissions }`.
  - Urutan: `AccessScope.kode === activeRoleCode.trim().toUpperCase()` → `AccessScope.kode === mapped.role` → hardcoded (`scopeId: null`, `scopeKode/scopeNama` dari mapper).
  - Permission dari DB dihitung dengan `mapScopePermissions(mapped.role, rows)` (SUPER_ADMIN → full).
  - Cache in-memory per kode (termasuk hasil "tidak ada"), TTL 60 detik. `invalidate(): void` mengosongkan cache.
  - Kegagalan query DB → fallback hardcoded + log warning (tanpa data sensitif).
- `JwtStrategy.validate` dan `AuthService.getMeFromSso` memakai resolver; `AuthUser.scopeId/scopeKode/scopeNama/permissions` dan respons `/auth/me` (`scopeId`, `scope`) diisi dari hasil resolver.
- `AuthService.ensureShadowUser` menerima `scopeId` dan menyimpannya ke `User.scopeId`.
- `ScopesService.update` dan `ScopesService.remove`/`create` memanggil `SsoScopeResolver.invalidate()`.
- Frontend: panel Scope di `UsersPage.tsx` diberi keterangan bahwa kode scope dicocokkan dengan kode role SSO.

## Diserahkan ke Builder
- Nama method internal, bentuk cache, dan teks keterangan UI.
