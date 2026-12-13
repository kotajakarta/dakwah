# Integrasi Pusdatin Centralized SSO Implementation Plan

> **For agentic workers:** Executed inline in the main session (per user rules) using TDD (`test-driven-development`) and `verification-before-completion`.

**Goal:** Mengganti sistem autentikasi email/password lokal di aplikasi Divisi Dakwah dengan Pusdatin Centralized SSO (OAuth 2.0 Authorization Code + PKCE S256 + OIDC RS256 JWKS) menggunakan klien publik `pusdatin-spa`.

**Architecture:** Frontend SPA React/Vite menjalankan alur OAuth 2.0 PKCE S256 ke server SSO, menyimpan `access_token` & `refresh_token`, melakukan auto-refresh pada 401, dan melakukan Single Logout. Backend NestJS bertindak sebagai OIDC Resource Server yang memverifikasi JWT RS256 secara lokal melalui JWKS (`jwks-rsa` + `passport-jwt`), memetakan role/dataScope/permission langsung dari klaim SSO, dan menyinkronkan shadow record `User` untuk menjaga integritas FK `Absensi.dicatatOlehId`.

**Tech Stack:** NestJS 11, `passport-jwt`, `jwks-rsa`, Prisma (PostgreSQL), Jest (`ts-jest`), React 19, Vite 6, TypeScript, Axios.

**Spec:** `docs/superpowers/specs/2026-12-13-sso-integration-design.md`

## Global Constraints
- Tidak ada `clientSecret` di kode, `.env`, atau frontend bundle (klien `public`: `pusdatin-spa`).
- Tidak menghapus/mereset database atau data tabel `User`.
- Validasi JWT backend wajib memeriksa `iss`, `aud`, `exp`, dan algoritma `RS256` saja.
- Trailing slash pada `SSO_ISSUER` / `VITE_SSO_ISSUER` dinormalisasi sebelum dipakai.
- Tidak menggunakan `any` di TypeScript; semua fungsi yang diekspor memiliki tipe return eksplisit.

## Review Focus
- `SSO_ISSUER` dengan trailing slash (`https://sso.yts.sch.id/`) tidak boleh menghasilkan URL `//oauth/...` atau gagal validasi `iss`.
- User SSO yang `wilayahId`/`cabangId`-nya belum ada di tabel lokal `WilayahRef`/`CabangRef` tidak boleh gagal saat upsert shadow `User`, namun `AuthUser` tetap membawa `wilayahId`/`cabangId` dari SSO agar `ScopeService` tetap menegakkan isolasi data.
- React StrictMode double-invoke di `/auth/callback` tidak boleh menukar `code` sekali pakai dua kali.
- Beberapa request API paralel yang menerima `401` saat `access_token` kedaluwarsa hanya boleh memicu satu kali refresh token (single-flight lock) karena SSO menerapkan Refresh Token Rotation.
- Callback SSO dengan `state` tidak cocok atau `error` parameter dari SSO harus ditolak dengan pesan jelas tanpa menyimpan token.

---

### Task 1: Dependensi & Konfigurasi Environment
**Files:**
- Modify: `backend/package.json` (tambah `jwks-rsa`)
- Modify: `backend/.env.example`, `frontend/.env.example`, `.env` (tambah `SSO_ISSUER`, `SSO_CLIENT_ID`, `VITE_SSO_ISSUER`, `VITE_SSO_CLIENT_ID`)
- Modify: `frontend/vite.config.ts` (tambah `envDir: '..'`)
- Modify: `frontend/src/vite-env.d.ts` (tambah tipe `VITE_SSO_ISSUER`, `VITE_SSO_CLIENT_ID`)

- [x] Install `jwks-rsa` pada workspace `backend` dan cek `npm audit`.
- [x] Perbarui `.env.example` backend/frontend, `.env` root (nilai non-rahasia `SSO_ISSUER`, `SSO_CLIENT_ID`, `VITE_SSO_ISSUER`, `VITE_SSO_CLIENT_ID`), `frontend/vite.config.ts`, dan `frontend/src/vite-env.d.ts`.

### Task 2: Pemetaan Klaim SSO ke Role, DataScope, & Permission (TDD)
**Files:**
- Create: `backend/src/auth/sso-mapper.spec.ts`
- Create: `backend/src/auth/sso-mapper.ts`
- Modify: `backend/src/auth/auth.types.ts`

**Interfaces:**
- Produces: `SsoAccessTokenPayload`, `SsoUserInfoResponse`, `normalizeIssuer(issuer: string): string`, `mapSsoClaimsToAuthContext(claims: SsoAccessTokenPayload): { role: Role; dataScope: DataScope; permissions: ModulePermissionMap; scopeKode: string; scopeNama: string }`.

- [x] Write failing tests in `backend/src/auth/sso-mapper.spec.ts` covering: `PUSAT`/`SUPER_ADMIN`, `WILAYAH`/`ADMIN_WILAYAH`, `CABANG`/`ADMIN_CABANG`, `CABANG`/petugas/operator, fallback unknown role, and `normalizeIssuer` trailing slash removal.
- [x] Run Jest and verify RED.
- [x] Implement `backend/src/auth/sso-mapper.ts` and update `AuthUser` / `SsoAccessTokenPayload` in `backend/src/auth/auth.types.ts`.
- [x] Run Jest and verify GREEN.

### Task 3: Backend Auth — JWKS Verification, Shadow User Sync, & Hapus Login Lokal (TDD)
**Files:**
- Create: `backend/src/auth/auth.service.spec.ts`
- Modify: `backend/src/auth/auth.service.ts`
- Modify: `backend/src/auth/jwt.strategy.ts`
- Modify: `backend/src/auth/auth.controller.ts`
- Modify: `backend/src/auth/auth.module.ts`

**Interfaces:**
- Produces: `AuthService.ensureShadowUser(payload: SsoAccessTokenPayload, displayName?: string): Promise<void>`, `AuthService.getMeFromSso(user: AuthUser, bearerToken?: string): Promise<MeUserResponse>`.
- Removes: `POST /api/auth/login`, `AuthService.login`, `LoginDto`, `JwtModule` HS256 signing.

- [x] Write failing tests in `backend/src/auth/auth.service.spec.ts` covering: shadow user upsert when `wilayahId`/`cabangId` exists vs does not exist in ref tables, `getMeFromSso` enriching `nama`/`wilayah`/`cabang` from `/oauth/userinfo` with graceful fallback if userinfo fails, and `AuthUser` retaining SSO `wilayahId`/`cabangId`.
- [x] Run Jest and verify RED.
- [x] Implement `auth.service.ts`, `jwt.strategy.ts` (JWKS RS256 via `jwks-rsa` + `passport-jwt`), `auth.controller.ts` (`GET /auth/me` only), and `auth.module.ts`.
- [x] Run full backend Jest suite (`npm --workspace=backend run test`) and verify GREEN.

### Task 4: Frontend SSO Client, Token Refresh Interceptor, & AuthContext
**Files:**
- Create: `frontend/src/lib/sso.ts`
- Modify: `frontend/src/lib/api.ts`
- Modify: `frontend/src/context/AuthContext.tsx`
- Modify: `frontend/src/types/api.ts`

- [x] Implement `frontend/src/lib/sso.ts` (`getSsoConfig`, `startSsoLogin`, `handleSsoCallback`, `refreshSsoToken`, `logoutSso`, token storage helpers).
- [x] Update `frontend/src/lib/api.ts` with single-flight `refresh_token` rotation on `401` and clean logout fallback.
- [x] Update `frontend/src/context/AuthContext.tsx` (`loginWithSso`, `logout` via Single Logout, `refreshMe`) and `AuthUser` type in `frontend/src/types/api.ts`.

### Task 5: Frontend UI — LoginPage, AuthCallbackPage, App Routing, & AppShell
**Files:**
- Modify: `frontend/src/pages/LoginPage.tsx`
- Create: `frontend/src/pages/AuthCallbackPage.tsx`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/components/layout/AppShell.tsx`

- [x] Replace `LoginPage.tsx` email/password form with SSO login button and error banner.
- [x] Create `AuthCallbackPage.tsx` with StrictMode-safe `useRef` guard, callback token exchange, `refreshMe()`, and navigation to `/`.
- [x] Register `/auth/callback` route in `App.tsx`.
- [x] Update `AppShell.tsx` to trigger Single Logout, display `username` cleanly, and hide `/users` from navigation.

### Task 6: Verification & Security Audit
- [x] Run `npm run typecheck`, `npm run test`, `npm run build`, and `npm audit`.
- [x] Review `git diff --stat` and produce Security Review table (OWASP Top 10 / ASVS).
