# Desain Integrasi Pusdatin Centralized SSO (Aplikasi Divisi Dakwah)

Tanggal: 2026-12-13

## 1. Tujuan & Alasan
Mengganti sistem autentikasi lokal (email + password + JWT HS256 lokal) pada aplikasi Divisi Dakwah dengan **Pusdatin Centralized SSO** (OAuth 2.0 Authorization Code + PKCE S256 + OIDC RS256) menggunakan klien publik terdaftar `pusdatin-spa`. Dengan ini pengguna cukup login satu kali di halaman terpusat SSO (termasuk dukungan 2FA), sementara role, wilayah, dan cabang langsung mengikuti data terpusat dari SSO.

## 2. Goals, Non-Goals, & Anti-Goals
- **Goals**:
  - Menghapus seluruh alur login email/password lokal di frontend dan backend (`POST /api/auth/login`).
  - Mengimplementasikan OAuth 2.0 Authorization Code + PKCE (`S256`) + validasi `state` di frontend SPA React/Vite (`client_id: pusdatin-spa`).
  - Menangani auto-refresh `access_token` menggunakan `refresh_token` (`offline_access`) saat token 15 menit kedaluwarsa, serta Single Logout (`/oauth/revoke` + `/oauth/logout`).
  - Memverifikasi `access_token` RS256 dari SSO secara lokal di backend NestJS menggunakan JWKS (`/.well-known/jwks.json`) dengan validasi ketat `iss`, `aud`, `exp`, dan `algorithms: ['RS256']`.
  - Memetakan role, `dataScope` (`ALL`/`WILAYAH`/`CABANG`), `wilayahId`, `cabangId`, dan matriks permission modul Dakwah langsung dari klaim SSO.
  - Menyinkronkan shadow record `User` (`id = sub` dari SSO) di database lokal agar relasi foreign key `Absensi.dicatatOlehId` tetap terjaga tanpa mengubah skema database secara destruktif.
- **Non-Goals**:
  - Tidak mendukung dual-login (lokal + SSO bersamaan).
  - Tidak mengelola password, 2FA, atau pembuatan akun lokal di aplikasi Dakwah.
  - Tidak mengubah kontrak API modul bisnis (`anggota`, `kegiatan`, `absensi`, `laporan`, `cabang-wilayah`).
- **Anti-Goals**:
  - Tidak pernah menyimpan `clientSecret` di kode, frontend bundle, `.env`, atau repositori (aplikasi memakai klien `public` `pusdatin-spa`).
  - Tidak menerbitkan JWT lokal kedua setelah login SSO.
  - Tidak menghapus/mereset data tabel `User` atau tabel lain di PostgreSQL.

## 3. Batasan & Konteks Teknis
- **Registrasi Klien SSO**: `clientId: "pusdatin-spa"`, `type: "public"`, `allowedScopes: ["openid", "profile", "rbac", "offline_access"]`.
- **Redirect URI**: `${window.location.origin}/auth/callback` (cocok dengan wildcard domain produksi di `clients.json`; untuk development lokal `http://localhost:5173/auth/callback` perlu terdaftar di `clients.json` server SSO atau diakses melalui domain yang di-whitelist).
- **Stack**: NestJS 11 + Passport JWT + Prisma (PostgreSQL) di `backend/`, React 19 + Vite 6 + TypeScript + Axios di `frontend/`.
- **Database**: Tabel `Absensi` memiliki FK `dicatatOlehId -> User.id`. Tabel `User` tetap dipertahankan sebagai shadow cache identitas SSO.

## 4. Pendekatan yang Dipertimbangkan
1. **Pendekatan A (Dipilih): Backend sebagai OIDC Resource Server (JWKS) + Auto-Sync Shadow User**
   - Frontend menjalankan PKCE S256 ke SSO, mengirim `access_token` SSO sebagai `Authorization: Bearer` ke backend Dakwah, dan me-refresh token otomatis saat 401.
   - Backend memverifikasi JWT RS256 langsung via JWKS (`/.well-known/jwks.json`), memetakan role/scope dari klaim SSO, dan melakukan upsert shadow `User` untuk FK `Absensi`.
   - *Trade-off*: Memerlukan mekanisme refresh token di frontend karena masa aktif `access_token` 15 menit, tetapi bersih, tanpa dual-token, dan sesuai standar `api-sso.md` §6.1–6.2.
2. **Pendekatan B (Ditolak): Token Exchange ke JWT Lokal**
   - Frontend mengirim token SSO ke backend untuk ditukar menjadi JWT HS256 lokal.
   - *Alasan ditolak*: Menciptakan dua sistem sesi/token terpisah dan sesi lokal bisa tetap hidup setelah sesi SSO dicabut.

## 5. Rancangan Detail

### 5.1. Konfigurasi Environment
- **Backend** (root `.env` & `backend/.env.example`):
  - `SSO_ISSUER` (contoh: `https://sso.yts.sch.id` atau `http://localhost:4000`)
  - `SSO_CLIENT_ID` (default: `pusdatin-spa`)
  - `JWT_SECRET` dan `JWT_EXPIRES_IN` tidak lagi dibutuhkan untuk autentikasi.
- **Frontend** (root `.env` via `envDir: '..'` di `frontend/vite.config.ts` & `frontend/.env.example`):
  - `VITE_SSO_ISSUER` (contoh: `https://sso.yts.sch.id` atau `http://localhost:4000`)
  - `VITE_SSO_CLIENT_ID` (default: `pusdatin-spa`)

### 5.2. Backend (NestJS)
1. **Verifikasi JWT RS256 via JWKS (`JwtStrategy`)**:
   - Menggunakan `jwks-rsa` (`passportJwtSecret`) bersama `passport-jwt` yang sudah terpasang.
   - Konfigurasi wajib: `jwksUri: ${SSO_ISSUER}/.well-known/jwks.json`, `cache: true`, `rateLimit: true`, `issuer: SSO_ISSUER`, `audience: SSO_CLIENT_ID`, `algorithms: ['RS256']`.
   - Payload `access_token` SSO yang dibaca: `sub`, `username`, `userScope`, `divisi`, `wilayahId`, `cabangId`, `activeRoleCode`, `scope`, `sid`.
2. **Pemetaan Role, DataScope, & Permission dari SSO (`sso-mapper.ts`)**:
   - **`dataScope`**:
     - `userScope` ∈ `{'PUSAT', 'GLOBAL', 'ALL'}` atau `activeRoleCode` ∈ `{'SUPER_ADMIN', 'ADMIN_PUSAT'}` → `DataScope.ALL`
     - `userScope === 'WILAYAH'` atau `activeRoleCode` mengandung `'WILAYAH'` → `DataScope.WILAYAH`
     - Lainnya → `DataScope.CABANG`
   - **`role`**:
     - `DataScope.ALL` → `Role.SUPER_ADMIN`
     - `DataScope.WILAYAH` → `Role.ADMIN_WILAYAH`
     - `DataScope.CABANG` dengan `activeRoleCode` mengandung `'ADMIN'` → `Role.ADMIN_CABANG`
     - Lainnya → `Role.PETUGAS_ABSENSI`
   - **`permissions` (`ModulePermissionMap`)**:
     - `SUPER_ADMIN`: akses penuh semua modul (`DASHBOARD`, `WILAYAH_CABANG`, `ANGGOTA`, `KEGIATAN`, `ABSENSI`, `LAPORAN`, `USERS`).
     - `ADMIN_WILAYAH` & `ADMIN_CABANG`: `view/create/update/delete` pada `ANGGOTA`, `KEGIATAN`, `ABSENSI`; `view` pada `DASHBOARD`, `WILAYAH_CABANG`, `LAPORAN`; tidak ada akses `USERS`.
     - `PETUGAS_ABSENSI`: `view` pada `DASHBOARD`, `WILAYAH_CABANG`, `ANGGOTA`, `KEGIATAN`, `LAPORAN`; `view/create/update` pada `ABSENSI`; tidak ada akses `USERS`.
   - `AuthUser.wilayahId` dan `AuthUser.cabangId` diambil langsung dari klaim SSO sehingga `ScopeService` menegakkan isolasi data wilayah/cabang secara ketat.
3. **Auto-Sync Shadow `User`**:
   - Pada `JwtStrategy.validate` (dengan cache in-memory per `sub` agar tidak menulis DB di setiap request) dan pada `GET /api/auth/me` (memperkaya nama lengkap via `GET {SSO_ISSUER}/oauth/userinfo` jika tersedia):
   - Melakukan `upsert` pada tabel `User` dengan `id: sub`, `email: "${username}@sso.pusdatin.local"`, `passwordHash: "!SSO_MANAGED_ACCOUNT!"`, `nama`, `role`, `isActive: true`, serta `wilayahId`/`cabangId` hanya jika ID tersebut ada di `WilayahRef`/`CabangRef` (mencegah error FK sebelum sync cabang dijalankan).
   - Menangani kasus unik email bila `username` berubah dengan aman.
4. **Endpoint Auth (`AuthController`)**:
   - Menghapus `POST /api/auth/login` dan `LoginDto`.
   - Mempertahankan `GET /api/auth/me` (dilindungi `JwtAuthGuard`) yang mengembalikan profil lengkap user (termasuk `username`, `nama`, `role`, `dataScope`, `wilayah`, `cabang`, `permissions`, `ssoRoleCode`).

### 5.3. Frontend (React + Vite SPA)
1. **Modul SSO (`frontend/src/lib/sso.ts`)**:
   - `startSsoLogin()`: generate `state` (24 byte acak) dan `code_verifier` (48 byte acak), hitung `code_challenge` (SHA-256 Base64URL), simpan ke `sessionStorage`, lalu redirect ke `${VITE_SSO_ISSUER}/oauth/authorize` dengan scope `openid profile rbac offline_access`.
   - `handleSsoCallback()`: validasi `code` & `state` terhadap `sessionStorage` (langsung dihapus setelah dibaca), tukar ke `POST ${VITE_SSO_ISSUER}/oauth/token` (`grant_type: authorization_code`), kembalikan token.
   - `refreshSsoToken(refreshToken)`: tukar ke `POST ${VITE_SSO_ISSUER}/oauth/token` (`grant_type: refresh_token`), simpan `access_token` + `refresh_token` baru (mendukung Refresh Token Rotation).
   - `logoutSso(refreshToken)`: panggil `POST ${VITE_SSO_ISSUER}/oauth/revoke` secara best-effort, bersihkan storage token lokal, lalu redirect ke `${VITE_SSO_ISSUER}/oauth/logout?client_id=...&post_logout_redirect_uri=${origin}/login`.
2. **Penyimpanan Token & Auto-Refresh (`frontend/src/lib/api.ts`)**:
   - Menyimpan `access_token` dan `refresh_token` di `localStorage` (dengan single-flight promise lock agar beberapa request 401 bersamaan hanya memicu satu kali refresh token).
   - Jika refresh gagal, hapus token lokal dan kirim event `dakwah:unauthorized` untuk kembali ke `/login`.
3. **Routing & UI**:
   - **`/login` (`LoginPage.tsx`)**: Menghapus form email/password; menampilkan kartu branding Divisi Dakwah + tombol **"Masuk dengan SSO Pusdatin"** serta pesan error bila callback gagal atau sesi berakhir.
   - **`/auth/callback` (`AuthCallbackPage.tsx`)**: Halaman loading pemrosesan callback PKCE (terproteksi dari double-invocation React StrictMode via `useRef`), lalu memanggil `refreshMe()` dan mengarahkan ke `/`.
   - **`AppShell.tsx`**: Logout memicu Single Logout SSO; menu **Manajemen User (`/users`)** disembunyikan dari navigasi karena pengelolaan akun, role, dan scope kini sepenuhnya dikelola di SSO Pusdatin.

## 6. Keputusan yang Diambil Builder (untuk Konfirmasi)
- Menu **Manajemen User (`/users`)** disembunyikan dari sidebar navigasi (endpoint backend `users` & `scopes` tidak dihapus agar tidak merusak test/kode lama, tetapi tidak menjadi bagian alur autentikasi).
- `frontend/vite.config.ts` diberi `envDir: '..'` agar variabel `VITE_SSO_ISSUER` dan `VITE_SSO_CLIENT_ID` bisa ditaruh di satu file `.env` root bersama konfigurasi backend.
- Verifikasi JWKS di backend menggunakan `jwks-rsa` + `passport-jwt` agar kompatibel 100% dengan CommonJS dan Jest (`ts-jest`) tanpa konfigurasi ESM tambahan.
