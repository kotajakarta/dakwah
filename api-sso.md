# Dokumentasi Integrasi Pusdatin Centralized SSO (`api-sso.md`)

Dokumen ini adalah spesifikasi teknis dan panduan integrasi bagi **developer** maupun **AI Agent** untuk menghubungkan aplikasi baru (SPA/Frontend maupun Backend/BFF) ke layanan **Pusdatin Centralized SSO Identity Provider** yang berada di folder `sso/`.

---

## 1. Konteks Cepat & Arsitektur

- **Lokasi Modul**: Folder `sso/` (service standalone Node.js + TypeScript + Express, terpisah penuh tanpa mengubah kode `pusdatin-app`).
- **Standar Protokol**: OAuth 2.0 **Authorization Code Flow** + **PKCE (S256)** + **OpenID Connect (OIDC)** dengan tanda tangan JWT **RS256** dan publikasi **JWKS**.
- **Sumber Kredensial**: Server SSO memverifikasi username, password, dan 2FA langsung ke backend `pusdatin-app` (`POST /api/v1/auth/login` dan `POST /api/v1/auth/2fa/verify-login`).
- **Halaman Login Terpusat & Sekali Login (Single Sign-On)**:
  - Pengguna login **satu kali** di halaman terpusat milik server SSO (`GET /oauth/authorize` → `POST /login` → opsional `POST /login/2fa`).
  - Setelah berhasil, server SSO menetapkan cookie sesi `HttpOnly` (`pusdatin_sso_sid`) pada domain SSO.
  - Saat pengguna membuka Aplikasi B dan diarahkan ke `/oauth/authorize`, server SSO mendeteksi sesi aktif dan **langsung mengembalikan authorization `code`** tanpa meminta login ulang.
- **Dukungan 2FA**: Jika akun di `pusdatin-app` mengaktifkan 2FA, halaman terpusat SSO otomatis menampilkan formulir verifikasi kode 6 digit Authenticator / kode cadangan sebelum menerbitkan sesi dan `code`.
- **Single Logout**: Memanggil `/oauth/logout` menghapus sesi terpusat SSO dan membersihkan cookie `pusdatin_sso_sid`.

### Diagram Alur Autentikasi

```text
[Browser Pengguna]         [Aplikasi Klien (SPA/BFF)]          [Server SSO (:4000)]         [pusdatin-app API (:8080)]
        |                               |                               |                                |
        |-- 1. Klik Login ------------->|                               |                                |
        |<-- 2. Redirect /oauth/authorize (+ PKCE S256, state) ---------|                                |
        |                               |                               |                                |
        |-- 3. GET /oauth/authorize ----------------------------------->|                                |
        |      (Jika cookie SSO aktif -> langsung loncat ke langkah 6)  |                                |
        |<-- 4. Tampilkan Halaman Login Terpusat (+ CSRF token) --------|                                |
        |-- 5. POST /login (username, password) ----------------------->|-- POST /auth/login ----------->|
        |      (Jika requires2FA -> POST /login/2fa)                    |<-- { token, user + RBAC } -----|
        |                               |                               |                                |
        |<-- 6. Set-Cookie SSO + Redirect redirect_uri?code=...&state=..|                                |
        |-- 7. Kirim code ke callback ->|                               |                                |
        |                               |-- 8. POST /oauth/token ------>|                                |
        |                               |      (code + code_verifier)   |                                |
        |                               |<-- 9. access_token, id_token, |                                |
        |                               |       refresh_token ----------|                                |
        |                               |-- 10. GET /oauth/userinfo --->|                                |
        |                               |<-- 11. Profil + RBAC user ----|                                |
```

---

## 2. Base URL & Menjalankan Server SSO

### Base URL

| Environment | Base URL (`SSO_ISSUER`) |
|---|---|
| Lokal / Development | `http://localhost:4000` |
| Produksi (contoh) | `https://sso.yts.sch.id` |

### Cara Menjalankan Secara Lokal

```bash
cd sso
./dev.sh
```

Script `sso/dev.sh` otomatis menyalin `.env.example` → `.env` dan `clients.example.json` → `clients.json` jika belum ada, lalu menjalankan `npm run dev`.

Untuk build & produksi:

```bash
cd sso
npm run build
npm start
```

### Environment Variables Server SSO (`sso/.env`)

| Variable | Default | Keterangan |
|---|---|---|
| `NODE_ENV` | `development` | Set `production` di server produksi (`cookieSecure` otomatis `true`). |
| `SSO_PORT` | `4000` | Port HTTP server SSO. |
| `SSO_ISSUER` | `http://localhost:4000` | URL publik server SSO (dipakai sebagai claim `iss` dan discovery URL). |
| `SSO_COOKIE_NAME` | `pusdatin_sso_sid` | Nama cookie sesi SSO (`HttpOnly`, `SameSite=Lax`). |
| `SSO_COOKIE_DOMAIN` | *(kosong)* | Opsional, isi jika perlu berbagi cookie di subdomain tertentu. |
| `SSO_SESSION_TTL_SECONDS` | `28800` | Masa aktif sesi SSO terpusat (8 jam). |
| `SSO_ACCESS_TOKEN_TTL_SECONDS` | `900` | Masa aktif `access_token` & `id_token` (15 menit). |
| `SSO_REFRESH_TOKEN_TTL_SECONDS` | `604800` | Masa aktif `refresh_token` (7 hari). |
| `SSO_AUTH_CODE_TTL_SECONDS` | `60` | Masa aktif authorization `code` sekali pakai (60 detik). |
| `PUSDATIN_API_BASE_URL` | `http://localhost:8080/api/v1` | URL backend `pusdatin-app`. |
| `PUSDATIN_API_TIMEOUT_MS` | `10000` | Timeout request ke backend `pusdatin-app` (ms). |
| `REDIS_URL` | *(kosong)* | Opsional. Jika kosong memakai in-memory store (hanya untuk development). **Wajib diisi Redis di produksi** agar sesi tahan restart & mendukung multi-instance. |
| `SSO_PRIVATE_KEY_PEM` | *(kosong)* | Private key RSA PKCS#8 PEM untuk signing `RS256` (opsional; jika kosong akan auto-generate ke `SSO_KEY_FILE`). |
| `SSO_PUBLIC_KEY_PEM` | *(kosong)* | Public key RSA SPKI PEM (opsional; otomatis diturunkan dari private key jika kosong). |
| `SSO_KEY_ID` | `pusdatin-sso-key-1` | Nilai `kid` pada header JWT dan JWKS. |
| `SSO_KEY_FILE` | `./data/sso-rsa-key.pem` | Lokasi file kunci RSA otomatis (permission `0600`). |
| `SSO_CORS_ORIGINS` | *(otomatis dari `clients.json`)* | Origin tambahan (dipisah koma) untuk endpoint CORS. |
| `SSO_CLIENTS_FILE` | `./clients.json` | Path file JSON daftar aplikasi klien terdaftar. |
| `SSO_CLIENTS_JSON` | *(kosong)* | Alternatif konfigurasi klien via inline JSON environment variable. |

---

## 3. Registrasi Aplikasi Klien (`sso/clients.json`)

Setiap aplikasi yang ingin menggunakan Pusdatin SSO **wajib** didaftarkan di `sso/clients.json` (atau env `SSO_CLIENTS_JSON`).

### Tipe Klien

1. **`public`** (SPA React/Vite, Mobile App, Desktop App):
   - Tidak memiliki `clientSecret`.
   - **Wajib** menggunakan **PKCE (`code_challenge_method=S256`)** pada `/oauth/authorize` dan mengirim `code_verifier` pada `/oauth/token`.
2. **`confidential`** (Backend Web App, Next.js/Express BFF, Laravel, NestJS):
   - **Wajib** memiliki `clientSecret` minimal 16 karakter (disarankan >= 32 karakter acak).
   - Autentikasi klien via HTTP Basic Auth (`Authorization: Basic base64(clientId:clientSecret)`) atau body (`client_id` + `client_secret`).
   - Boleh juga menambahkan PKCE S256 (direkomendasikan).
   - Memiliki akses ke endpoint `/oauth/introspect`.

### Contoh `sso/clients.json`

```json
[
  {
    "clientId": "aplikasi-keuangan-spa",
    "name": "Sistem Keuangan Yayasan",
    "type": "public",
    "redirectUris": [
      "http://localhost:5173/auth/callback",
      "https://keuangan.yts.sch.id/auth/callback"
    ],
    "postLogoutRedirectUris": [
      "http://localhost:5173",
      "https://keuangan.yts.sch.id"
    ],
    "allowedScopes": ["openid", "profile", "rbac", "offline_access"]
  },
  {
    "clientId": "aplikasi-hr-backend",
    "clientSecret": "ganti-dengan-secret-acak-minimal-32-karakter",
    "name": "Portal HR Backend",
    "type": "confidential",
    "redirectUris": [
      "https://hr.yts.sch.id/api/auth/sso/callback"
    ],
    "postLogoutRedirectUris": [
      "https://hr.yts.sch.id"
    ],
    "allowedScopes": ["openid", "profile", "rbac", "offline_access"]
  }
]
```

### Daftar Scope yang Didukung

| Scope | Efek |
|---|---|
| `openid` | Menghasilkan `id_token` (JWT RS256) pada response `/oauth/token`. |
| `profile` | Menyertakan profil dasar pengguna (`username`, `operatorName`, `scope`, `divisi`, `wilayah`, `cabang`) pada `/oauth/userinfo`. |
| `rbac` | Menyertakan detail RBAC lengkap pada `/oauth/userinfo`: `activeAssignmentId`, `activeRole`, `activeScopes`, `isGlobalScope`, `genderScope`, `permissions`, dan `availableAssignments`. |
| `offline_access` | Menghasilkan `refresh_token` pada response `/oauth/token` untuk memperbarui `access_token` tanpa redirect ulang. |

---

## 4. Referensi Endpoint API

### 4.1. Health Check

`GET /health`

```json
{
  "status": "OK",
  "service": "Pusdatin Centralized SSO Identity Provider",
  "issuer": "http://localhost:4000",
  "timestamp": "2026-12-12T15:30:00.000Z"
}
```

---

### 4.2. OIDC Discovery

`GET /.well-known/openid-configuration`

Mengembalikan metadata standar OpenID Connect untuk auto-discovery oleh library OIDC (seperti `oidc-client-ts`, `openid-client`, NextAuth, Passport, dll.).

```json
{
  "issuer": "http://localhost:4000",
  "authorization_endpoint": "http://localhost:4000/oauth/authorize",
  "token_endpoint": "http://localhost:4000/oauth/token",
  "userinfo_endpoint": "http://localhost:4000/oauth/userinfo",
  "introspection_endpoint": "http://localhost:4000/oauth/introspect",
  "revocation_endpoint": "http://localhost:4000/oauth/revoke",
  "end_session_endpoint": "http://localhost:4000/oauth/logout",
  "jwks_uri": "http://localhost:4000/.well-known/jwks.json",
  "response_types_supported": ["code"],
  "subject_types_supported": ["public"],
  "id_token_signing_alg_values_supported": ["RS256"],
  "grant_types_supported": ["authorization_code", "refresh_token"],
  "code_challenge_methods_supported": ["S256"],
  "scopes_supported": ["openid", "profile", "rbac", "offline_access"],
  "token_endpoint_auth_methods_supported": ["client_secret_post", "client_secret_basic", "none"]
}
```

---

### 4.3. JSON Web Key Set (JWKS)

`GET /.well-known/jwks.json`

Mengembalikan public key RSA (`RS256`) untuk memverifikasi `access_token` dan `id_token` secara lokal tanpa perlu memanggil server SSO pada setiap request.

Header: `Cache-Control: public, max-age=300`

```json
{
  "keys": [
    {
      "kty": "RSA",
      "n": "...",
      "e": "AQAB",
      "alg": "RS256",
      "use": "sig",
      "kid": "pusdatin-sso-key-1"
    }
  ]
}
```

---

### 4.4. Authorization Endpoint (Pintu Masuk Login Terpusat)

`GET /oauth/authorize`

Arahkan browser pengguna ke endpoint ini (full-page redirect, **jangan** di dalam `iframe` karena header `X-Frame-Options: DENY` dan `frame-ancestors 'none'`).

#### Query Parameters

| Parameter | Wajib | Keterangan |
|---|---|---|
| `response_type` | Ya | Harus bernilai `code`. |
| `client_id` | Ya | ID aplikasi yang terdaftar di `clients.json`. |
| `redirect_uri` | Ya | Harus cocok persis (*exact match*) dengan whitelist `redirectUris` milik klien. |
| `scope` | Opsional | Default `openid profile`. Contoh: `openid profile rbac offline_access`. |
| `state` | Sangat disarankan | String acak milik aplikasi klien untuk proteksi CSRF saat callback. |
| `nonce` | Opsional | String acak yang akan disisipkan ke klaim `nonce` pada `id_token`. |
| `code_challenge` | Wajib untuk `public` | Base64URL(`SHA256(code_verifier)`). |
| `code_challenge_method` | Wajib jika ada `code_challenge` | Hanya mendukung `S256`. |
| `prompt` | Opsional | Kirim `prompt=login` untuk memaksa menampilkan halaman login meskipun sesi SSO masih aktif. |

#### Perilaku Response

- **Jika sesi SSO belum ada** (atau `prompt=login`): Menampilkan halaman HTML login terpusat (`200 OK`). Setelah pengguna login (dan menyelesaikan 2FA jika aktif), server SSO melakukan redirect `302` ke:
  ```text
  <redirect_uri>?code=<opaque_auth_code>&state=<state>
  ```
- **Jika sesi SSO sudah aktif di browser**: Server SSO langsung redirect `302` ke `<redirect_uri>?code=...&state=...` tanpa meminta password lagi (**Single Sign-On**).
- **Jika parameter tidak valid**: Mengembalikan halaman error HTML (`400 Bad Request`).

---

### 4.5. Token Endpoint

`POST /oauth/token`

Content-Type: `application/x-www-form-urlencoded` atau `application/json`.
Rate limit: 20 request/menit per IP.

#### A. Menukar Authorization Code (`grant_type=authorization_code`)

| Field | Wajib | Keterangan |
|---|---|---|
| `grant_type` | Ya | `authorization_code` |
| `code` | Ya | Authorization code sekali pakai dari callback (berlaku 60 detik). |
| `redirect_uri` | Ya | Harus sama persis dengan `redirect_uri` saat `/oauth/authorize`. |
| `client_id` | Ya* | *Atau dikirim lewat header `Authorization: Basic ...`. |
| `client_secret` | Wajib untuk `confidential`* | *Atau dikirim lewat header `Authorization: Basic ...`. |
| `code_verifier` | Wajib jika PKCE digunakan | String 43–128 karakter (`[A-Za-z0-9-._~]`) pasangan dari `code_challenge`. |

**Response `200 OK`**:

```json
{
  "access_token": "eyJhbGciOiJSUzI1NiIsImtpZCI6InB1c2RhdGluLXNzby1rZXktMSJ9...",
  "token_type": "Bearer",
  "expires_in": 900,
  "scope": "openid profile rbac offline_access",
  "id_token": "eyJhbGciOiJSUzI1NiIsImtpZCI6InB1c2RhdGluLXNzby1rZXktMSJ9...",
  "refresh_token": "opaque_random_token..."
}
```

*(Field `id_token` muncul jika scope mencakup `openid`; `refresh_token` muncul jika scope mencakup `offline_access`.)*

#### B. Memperbarui Access Token (`grant_type=refresh_token`)

Server SSO menerapkan **Refresh Token Rotation**: `refresh_token` lama langsung dihapus dan diganti dengan `refresh_token` baru pada response.

| Field | Wajib | Keterangan |
|---|---|---|
| `grant_type` | Ya | `refresh_token` |
| `refresh_token` | Ya | Refresh token aktif milik klien ini. |
| `client_id` | Ya* | *Atau via Basic Auth. |
| `client_secret` | Wajib untuk `confidential`* | *Atau via Basic Auth. |

**Response `200 OK`**: Format sama seperti `authorization_code` (dengan `access_token`, `id_token` baru, dan `refresh_token` baru).

---

### 4.6. UserInfo Endpoint

`GET /oauth/userinfo`

Header wajib: `Authorization: Bearer <access_token>`

**Response `200 OK`** (dengan scope `openid profile rbac` dan sesi SSO aktif):

```json
{
  "sub": "user-uuid",
  "username": "admin.cabang",
  "preferred_username": "admin.cabang",
  "name": "Ustadz Ahmad",
  "operatorName": "Ustadz Ahmad",
  "scope": "CABANG",
  "divisi": "PESANTREN",
  "staffId": "staff-uuid",
  "wilayahId": "wilayah-uuid",
  "wilayahName": "Jawa Barat",
  "cabangId": "cabang-uuid",
  "cabangName": "Cabang Bandung",
  "cabangKode": "BDG01",
  "twoFactorEnabled": false,
  "activeAssignmentId": "assignment-uuid",
  "activeRole": {
    "id": "role-uuid",
    "code": "ADMIN_CABANG",
    "name": "Admin Cabang",
    "level": 3
  },
  "activeScopes": ["PESANTREN"],
  "isGlobalScope": false,
  "genderScope": null,
  "permissions": {
    "siswa": {
      "canCreate": true,
      "canRead": true,
      "canUpdate": true,
      "canDelete": false,
      "canExport": true,
      "canManageFiles": true
    }
  },
  "availableAssignments": [
    {
      "id": "assignment-uuid",
      "role": { "id": "role-uuid", "code": "ADMIN_CABANG", "name": "Admin Cabang", "level": 3 },
      "wilayah": { "id": "wilayah-uuid", "name": "Jawa Barat" },
      "cabang": { "id": "cabang-uuid", "name": "Cabang Bandung", "kode": "BDG01" },
      "scopes": [{ "id": "s-1", "code": "PESANTREN", "name": "Pesantren", "isGlobal": false, "genderScope": null }],
      "isDefault": true
    }
  ]
}
```

> **Catatan**: Jika scope tidak menyertakan `rbac`, field RBAC (`activeAssignmentId`, `activeRole`, `activeScopes`, `isGlobalScope`, `genderScope`, `permissions`, `availableAssignments`) tidak ikut dikembalikan. Jika cookie sesi SSO sudah kedaluwarsa namun `access_token` masih valid, endpoint mengembalikan profil ringkas dari klaim JWT.

---

### 4.7. Token Introspection (Khusus Confidential Client)

`POST /oauth/introspect`

Digunakan oleh backend/resource server untuk mengecek apakah `access_token` masih aktif. Hanya mengizinkan klien bertipe `confidential`.

Request body (`application/json` atau `application/x-www-form-urlencoded`):

```json
{
  "token": "<access_token>",
  "client_id": "aplikasi-hr-backend",
  "client_secret": "<client_secret>"
}
```

**Response `200 OK` (aktif)**:

```json
{
  "active": true,
  "sub": "user-uuid",
  "username": "admin.cabang",
  "scope": "openid profile rbac",
  "client_id": "aplikasi-keuangan-spa",
  "userScope": "CABANG",
  "divisi": "PESANTREN",
  "wilayahId": "wilayah-uuid",
  "cabangId": "cabang-uuid",
  "activeRoleCode": "ADMIN_CABANG",
  "exp": 1797090065,
  "iat": 1797089165,
  "iss": "http://localhost:4000",
  "aud": "aplikasi-keuangan-spa"
}
```

**Response `200 OK` (tidak valid / kedaluwarsa)**:

```json
{ "active": false }
```

---

### 4.8. Token Revocation

`POST /oauth/revoke`

Mencabut `refresh_token` milik klien pemanggil (misalnya sebelum logout).

```json
{
  "token": "<refresh_token>",
  "client_id": "aplikasi-keuangan-spa"
}
```

*(Untuk confidential client, sertakan juga `client_secret` atau Basic Auth.)*

**Response `200 OK`**: `{ "revoked": true }`

---

### 4.9. Single Logout

`GET /oauth/logout` atau `POST /oauth/logout`

Menghapus sesi terpusat di store SSO dan membersihkan cookie `pusdatin_sso_sid`.

#### Parameter Opsional (Query untuk GET / Body untuk POST)

| Parameter | Keterangan |
|---|---|
| `client_id` | Wajib diisi jika menyertakan `post_logout_redirect_uri`. |
| `post_logout_redirect_uri` | URL tujuan setelah logout. Harus cocok persis dengan `postLogoutRedirectUris` milik `client_id`. |

- Jika `post_logout_redirect_uri` valid → Redirect `302` ke URL tersebut.
- Jika tidak disertakan → Menampilkan halaman konfirmasi logout HTML (`200 OK`).
- Jika tidak ada di whitelist → `400 Bad Request`.

---

## 5. Struktur Klaim JWT

Semua token ditandatangani dengan **`RS256`** dan header `kid` sesuai `SSO_KEY_ID`.

### `access_token` Claims

```json
{
  "sub": "user-uuid",
  "username": "admin.cabang",
  "scope": "openid profile rbac offline_access",
  "client_id": "aplikasi-keuangan-spa",
  "userScope": "CABANG",
  "divisi": "PESANTREN",
  "wilayahId": "wilayah-uuid",
  "cabangId": "cabang-uuid",
  "activeRoleCode": "ADMIN_CABANG",
  "sid": "session-id",
  "iss": "http://localhost:4000",
  "aud": "aplikasi-keuangan-spa",
  "iat": 1797089165,
  "exp": 1797090065
}
```

### `id_token` Claims

```json
{
  "sub": "user-uuid",
  "preferred_username": "admin.cabang",
  "name": "Ustadz Ahmad",
  "nonce": "random-nonce-jika-dikirim",
  "sid": "session-id",
  "user_scope": "CABANG",
  "divisi": "PESANTREN",
  "wilayah_id": "wilayah-uuid",
  "wilayah_name": "Jawa Barat",
  "cabang_id": "cabang-uuid",
  "cabang_name": "Cabang Bandung",
  "cabang_kode": "BDG01",
  "role": { "id": "role-uuid", "code": "ADMIN_CABANG", "name": "Admin Cabang", "level": 3 },
  "iss": "http://localhost:4000",
  "aud": "aplikasi-keuangan-spa",
  "iat": 1797089165,
  "exp": 1797090065
}
```

---

## 6. Contoh Implementasi di Aplikasi Klien

### 6.1. Frontend SPA (React + Vite / TypeScript — Public Client + PKCE)

```ts
// src/lib/sso.ts
const SSO_ISSUER = import.meta.env.VITE_SSO_ISSUER; // contoh: http://localhost:4000
const SSO_CLIENT_ID = import.meta.env.VITE_SSO_CLIENT_ID; // contoh: pusdatin-portal-demo
const SSO_REDIRECT_URI = `${window.location.origin}/auth/callback`;

function base64UrlEncode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function generateRandomString(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

async function computeS256Challenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

export async function startSsoLogin(): Promise<void> {
  const state = generateRandomString(24);
  const codeVerifier = generateRandomString(48); // >= 43 karakter (RFC 7636)
  const codeChallenge = await computeS256Challenge(codeVerifier);

  sessionStorage.setItem('sso_state', state);
  sessionStorage.setItem('sso_code_verifier', codeVerifier);

  const url = new URL(`${SSO_ISSUER}/oauth/authorize`);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', SSO_CLIENT_ID);
  url.searchParams.set('redirect_uri', SSO_REDIRECT_URI);
  url.searchParams.set('scope', 'openid profile rbac offline_access');
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');

  window.location.href = url.toString();
}

export async function handleSsoCallback(): Promise<{
  tokens: { access_token: string; id_token?: string; refresh_token?: string; expires_in: number };
  user: Record<string, unknown>;
}> {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const returnedState = params.get('state');

  const expectedState = sessionStorage.getItem('sso_state');
  const codeVerifier = sessionStorage.getItem('sso_code_verifier');
  sessionStorage.removeItem('sso_state');
  sessionStorage.removeItem('sso_code_verifier');

  if (!code || !returnedState || returnedState !== expectedState || !codeVerifier) {
    throw new Error('Callback SSO tidak valid atau state tidak cocok.');
  }

  const tokenRes = await fetch(`${SSO_ISSUER}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      client_id: SSO_CLIENT_ID,
      redirect_uri: SSO_REDIRECT_URI,
      code,
      code_verifier: codeVerifier,
    }),
  });

  if (!tokenRes.ok) {
    throw new Error('Gagal menukar authorization code menjadi token.');
  }

  const tokens = await tokenRes.json();

  const userRes = await fetch(`${SSO_ISSUER}/oauth/userinfo`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  if (!userRes.ok) {
    throw new Error('Gagal mengambil profil user dari SSO.');
  }

  const user = await userRes.json();
  return { tokens, user };
}

export function logoutSso(): void {
  const url = new URL(`${SSO_ISSUER}/oauth/logout`);
  url.searchParams.set('client_id', SSO_CLIENT_ID);
  url.searchParams.set('post_logout_redirect_uri', window.location.origin);
  window.location.href = url.toString();
}
```

---

### 6.2. Verifikasi Access Token di Backend Resource Server (Node.js + `jose`)

Gunakan JWKS agar backend Anda dapat memverifikasi JWT secara lokal (cepat dan tanpa beban ke server SSO pada setiap request):

```ts
import { createRemoteJWKSet, jwtVerify } from 'jose';

const SSO_ISSUER = process.env.SSO_ISSUER!; // contoh: https://sso.yts.sch.id
const EXPECTED_AUDIENCE = process.env.SSO_CLIENT_ID!; // contoh: aplikasi-keuangan-spa

const JWKS = createRemoteJWKSet(new URL(`${SSO_ISSUER}/.well-known/jwks.json`));

export async function verifySsoAccessToken(bearerToken: string) {
  const { payload } = await jwtVerify(bearerToken, JWKS, {
    issuer: SSO_ISSUER,
    audience: EXPECTED_AUDIENCE,
    algorithms: ['RS256'],
  });
  return payload;
}
```

---

### 6.3. Penukaran Token di Backend (Confidential Client)

```ts
const tokenRes = await fetch(`${process.env.SSO_ISSUER}/oauth/token`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/x-www-form-urlencoded',
    Authorization: `Basic ${Buffer.from(
      `${process.env.SSO_CLIENT_ID}:${process.env.SSO_CLIENT_SECRET}`,
    ).toString('base64')}`,
  },
  body: new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: process.env.SSO_REDIRECT_URI!,
  }),
});
```

---

## 7. Daftar Error Umum

| HTTP Status | `error` | Penyebab |
|---|---|---|
| `400` | `invalid_request` | Parameter wajib (`code`, `redirect_uri`, `refresh_token`) kosong. |
| `400` | `invalid_grant` | `code` sudah dipakai/kedaluwarsa, `redirect_uri` tidak cocok, `code_verifier` PKCE salah, atau `refresh_token` sudah dicabut/dirotasi. |
| `400` | `unsupported_grant_type` | `grant_type` bukan `authorization_code` atau `refresh_token`. |
| `401` | `invalid_client` | `client_id` tidak terdaftar atau `client_secret` salah. |
| `401` | `invalid_token` | Header `Authorization: Bearer ...` tidak ada, signature tidak valid, atau token kedaluwarsa. |
| `403` | *(HTML)* | CSRF token pada formulir `/login` atau `/login/2fa` tidak valid / sudah dipakai. |
| `429` | `too_many_requests` | Melebihi rate limit (20 request/menit/IP) pada endpoint login/token. |

---

## 8. Checklist Keamanan untuk Aplikasi Klien

1. **Selalu verifikasi `state`** pada halaman callback untuk mencegah Login CSRF.
2. **Selalu gunakan PKCE (`S256`)** untuk semua SPA/public client (dan sangat disarankan juga untuk confidential client).
3. **Jangan simpan `client_secret` di frontend**; hanya klien bertipe `confidential` di server/backend yang boleh memegang `client_secret`.
4. **Selalu validasi `iss`, `aud`, `exp`, dan algoritma `RS256`** saat memverifikasi JWT di resource server.
5. **Gunakan HTTPS di produksi** untuk server SSO maupun semua aplikasi klien agar cookie sesi `Secure` dan `code` terlindungi.
6. **Gunakan Redis (`REDIS_URL`) di produksi** agar sesi SSO, CSRF token, auth code, dan refresh token persisten dan aman untuk horizontal scaling.
