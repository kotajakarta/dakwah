# Matriks Hak Akses untuk User SSO — Implementation Plan

> **For agentic workers:** Executed inline in the main session (per user rules) using `superpowers:executing-plans`, TDD, and `verification-before-completion`. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Izin modul user SSO dibaca dari `AccessScope`/`ScopePermission` (dikelola di `/users`), sementara isolasi data tetap dari klaim SSO.

**Architecture:** Service baru `SsoScopeResolver` di modul `auth` (global) memetakan hasil `mapSsoClaimsToAuthContext` + `activeRoleCode` ke scope DB secara bertingkat dengan cache 60 detik. `JwtStrategy` dan `AuthService.getMeFromSso` memakai resolver; `ScopesService` menginvalidasi cache saat scope berubah.

**Tech Stack:** NestJS 11, Prisma, Jest (`ts-jest`), React 19.

**Spec:** `docs/superpowers/specs/2026-12-13-sso-scope-matrix-design.md`

## Global Constraints
- `role`, `dataScope`, `wilayahId`, `cabangId` selalu dari SSO; `AccessScope.dataScope` diabaikan untuk user SSO.
- `SUPER_ADMIN` selalu akses penuh (lewat `mapScopePermissions`).
- Cache TTL 60 detik; `invalidate()` mengosongkan seluruh cache.
- Tidak ada perubahan skema/migrasi. Tidak ada `any`; fungsi ekspor bertipe return eksplisit.
- Log tidak memuat token atau PII.

## Review Focus
- `activeRoleCode` kosong/null/huruf kecil/spasi → langsung lewati tahap 1, cocokkan ke role lokal; huruf kecil dinormalisasi ke kapital.
- Query DB gagal (DB down) → request tetap terautentikasi dengan matriks hardcoded, bukan 500.
- Scope cocok tetapi tidak memiliki baris `ScopePermission` → semua izin `false` (kecuali SUPER_ADMIN), bukan fallback hardcoded.
- Shadow user sudah tersinkron di proses ini lalu scope yang cocok berubah → `User.scopeId` ikut diperbarui (kunci cache sinkronisasi memuat `scopeId`).
- `/auth/me` saat `/oauth/userinfo` gagal → tetap memakai hasil resolver yang sudah ada di `AuthUser` (tidak memanggil ulang dengan data kosong).

---

### Task 1: `SsoScopeResolver` (TDD)
**Files:**
- Create: `backend/src/auth/sso-scope.resolver.ts`
- Test: `backend/src/auth/sso-scope.resolver.spec.ts`
- Modify: `backend/src/auth/auth.module.ts` (provide + export)

**Interfaces:**
- Consumes: `MappedSsoAuthContext` (`sso-mapper.ts`), `mapScopePermissions`, `ModulePermissionMap` (`auth.types.ts`).
- Produces:
  - `export interface ResolvedSsoScope { scopeId: string | null; scopeKode: string; scopeNama: string; permissions: ModulePermissionMap }`
  - `SsoScopeResolver.resolve(mapped: MappedSsoAuthContext, activeRoleCode?: string | null): Promise<ResolvedSsoScope>`
  - `SsoScopeResolver.invalidate(): void`
  - Konstruktor: `(prisma: PrismaService)`; opsional parameter kedua `now: () => number = Date.now` untuk test TTL.

- [x] Step 1: Tulis test (mock `prisma.accessScope.findUnique` dengan `include: { permissions: true }`):
  - `memakai scope DB yang kodenya sama dengan activeRoleCode` → `activeRoleCode: 'koordinator_zikir '` + scope `KOORDINATOR_ZIKIR` dengan izin ANGGOTA view saja → `scopeId` scope itu, `permissions.ANGGOTA.view === true`, `permissions.KEGIATAN.view === false`; dipanggil dengan `where: { kode: 'KOORDINATOR_ZIKIR' }`.
  - `fallback ke scope sistem sesuai role lokal` → kode SSO tidak ada di DB, scope `PETUGAS_ABSENSI` ada → `scopeKode === 'PETUGAS_ABSENSI'`.
  - `fallback ke matriks hardcoded jika tidak ada scope` → `scopeId === null`, `permissions` sama dengan `mapped.permissions`.
  - `SUPER_ADMIN tetap akses penuh walau matriks DB kosong` → semua flag `true`.
  - `scope tanpa baris permission menghasilkan semua false` (role PETUGAS_ABSENSI).
  - `fallback hardcoded jika query DB gagal` → `findUnique` reject → hasil hardcoded, tidak throw.
  - `cache 60 detik dan invalidate` → dua panggilan beruntun = 1 set query; setelah `now` maju 60_001 ms query lagi; setelah `invalidate()` query lagi.
- [x] Step 2: `npx jest src/auth/sso-scope.resolver.spec.ts` → FAIL (modul tidak ada).
- [x] Step 3: Implementasi resolver. Cache `Map<string, { scope: ScopeWithPermissions | null; expiresAt: number }>` per kode; kegagalan query tidak di-cache.
- [x] Step 4: Jalankan test → PASS. Tambahkan ke `AuthModule` providers & exports.

### Task 2: Pakai resolver di `JwtStrategy`, `AuthService`, shadow user (TDD)
**Files:**
- Modify: `backend/src/auth/jwt.strategy.ts`, `backend/src/auth/auth.service.ts`
- Test: `backend/src/auth/auth.service.spec.ts`

**Interfaces:**
- Consumes: `SsoScopeResolver.resolve` (Task 1).
- Produces: `AuthService` konstruktor `(prisma, config, scopeResolver: SsoScopeResolver)`; `ensureShadowUser(payload, displayName?, forceSync = false, scopeId: string | null = null): Promise<void>` menyimpan `scopeId` di create/update; kunci cache sinkronisasi `${sub}:${scopeId ?? ''}`.

- [x] Step 1: Perbarui test yang ada (kirim mock resolver) dan tambahkan:
  - `ensureShadowUser menyimpan scopeId hasil resolver` → upsert create/update berisi `scopeId: 'scope-1'`.
  - `ensureShadowUser menyinkronkan ulang jika scopeId berubah` → panggilan kedua dengan `scopeId` berbeda memanggil upsert lagi; dengan `scopeId` sama tidak.
  - `getMeFromSso memakai scope DB dari resolver` → resolver mengembalikan `{ scopeId: 'scope-9', scopeKode: 'ADMIN_CABANG', scopeNama: 'Admin Cabang', permissions }` → `me.scopeId === 'scope-9'`, `me.scope.id === 'scope-9'`, `me.permissions` sama, `me.dataScope === CABANG`.
  - Test fallback userinfo gagal: resolver tidak dipanggil; `me.permissions` = `authUser.permissions`, `me.scopeId` = `authUser.scopeId`.
- [x] Step 2: `npx jest src/auth/auth.service.spec.ts` → FAIL.
- [x] Step 3: Implementasi: `getMeFromSso` memanggil resolver hanya bila userinfo berhasil; respons `scope.id` = `scopeId ?? scopeKode`. `JwtStrategy` inject `SsoScopeResolver`, isi `scopeId/scopeKode/scopeNama/permissions` dari resolver, teruskan `scopeId` ke `ensureShadowUser`.
- [x] Step 4: Test → PASS; `npm --workspace=backend run test` seluruhnya PASS.

### Task 3: Invalidasi cache dari `ScopesService` + keterangan UI
**Files:**
- Modify: `backend/src/scopes/scopes.service.ts` (inject `SsoScopeResolver`, panggil `invalidate()` setelah create, update, remove berhasil)
- Test: `backend/src/scopes/scopes.service.spec.ts` (baru)
- Modify: `frontend/src/components/users/ScopeMatrixTab.tsx` (keterangan di bawah judul "Daftar Scope" dan di bawah input "Kode Scope")

- [x] Step 1: Test `update memanggil invalidate resolver` dan `remove memanggil invalidate resolver` (mock prisma minimal, actor scope ALL).
- [x] Step 2: Jalankan → FAIL.
- [x] Step 3: Implementasi + teks UI: "Kode scope dicocokkan dengan kode role SSO; jika tidak ada yang cocok dipakai scope sistem sesuai role." dan pada form kode: "Samakan dengan kode role di SSO agar berlaku untuk role tersebut."
- [x] Step 4: Test → PASS.

### Task 4: Verifikasi & dokumentasi
- [x] `npm run typecheck`, `npm run test`, `npm run build`.
- [x] Perbarui `dakwah.md` (bagian Autentikasi & Hak Akses) dengan aturan resolver.
- [x] `git diff --stat` + tabel review keamanan.
