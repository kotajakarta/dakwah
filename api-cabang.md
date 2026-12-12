# Dokumentasi API Cabang & Wilayah eSantri (untuk AI Agent)

Dokumen ini merupakan spesifikasi teknis bagi **AI Agent** maupun developer yang membangun aplikasi baru untuk mengambil data master **Cabang** beserta relasi **Wilayah** dari backend eSantri (`pusdatin-app`).

---

## 1. Konteks Cepat untuk AI Agent

- **Sumber Data**: Backend eSantri (`backend-api`, modul `PesantrenExternalModule`).
- **Endpoint Utama**: `GET /api/v1/external/pesantren/cabang`
- **Endpoint Health Check**: `GET /api/v1/external/pesantren/health`
- **Autentikasi**: Wajib menggunakan API Key yang nilainya dikonfigurasi pada environment variable **`EXTERNAL_PESANTREN_API_KEY`** di `backend-api/.env` server eSantri.
- **Relasi Cabang–Wilayah**: Tidak ada endpoint `/wilayah` terpisah pada API eksternal ini. Setiap item cabang sudah menyertakan `wilayahId` dan objek `wilayah: { id, name }`. Untuk membuat dropdown/daftar **Wilayah**, lakukan ekstraksi/deduplikasi dari field `wilayah` pada response endpoint `/cabang`.
- **Filter Default Server**: Hanya mengembalikan cabang aktif (`isActive: true`), sudah terurut ascending berdasarkan `wilayah.name`, lalu `name`.
- **Aturan Keamanan Wajib**:
  - **JANGAN** pernah menuliskan nilai asli `EXTERNAL_PESANTREN_API_KEY` secara hardcode di kode sumber, dokumentasi, atau frontend bundle.
  - **SELALU** lakukan pemanggilan API ini dari sisi **server/backend** (API route, BFF, service, atau cron job) dengan membaca API Key dari environment variable `.env` aplikasi Anda.

---

## 2. Konfigurasi Dasar & Autentikasi

### Base URL

| Environment | Base URL |
|---|---|
| Produksi | `https://esantri.yts.sch.id/api/v1` |
| Lokal / Development | `http://localhost:8080/api/v1` *(sesuaikan `PORT` dan `API_PREFIX` di `backend-api/.env`)* |

### Environment Variable yang Disarankan di Aplikasi Pemanggil

Simpan di file `.env` aplikasi Anda (jangan di-commit ke git):

```env
ESANTRI_API_BASE_URL=https://esantri.yts.sch.id/api/v1
EXTERNAL_PESANTREN_API_KEY=<isi_sesuai_EXTERNAL_PESANTREN_API_KEY_di_backend_env>
```

### Header Autentikasi

Guard server (`ApiKeyGuard`) membaca `EXTERNAL_PESANTREN_API_KEY` secara dinamis dari `backend-api/.env` (perubahan key langsung aktif tanpa restart) dan menerima API Key melalui salah satu cara berikut:

1. **Header `X-API-KEY` (Direkomendasikan)**:
   ```http
   X-API-KEY: <EXTERNAL_PESANTREN_API_KEY>
   Accept: application/json
   ```
2. **Header `Authorization` (Alternatif)**:
   ```http
   Authorization: ApiKey <EXTERNAL_PESANTREN_API_KEY>
   ```
   atau
   ```http
   Authorization: Bearer <EXTERNAL_PESANTREN_API_KEY>
   ```
3. **Query Parameter `?api_key=...`** *(Tidak disarankan untuk produksi karena berisiko tercatat di server/proxy log)*.

---

## 3. Spesifikasi Endpoint

### A. Uji Koneksi (Health Check)

Memastikan layanan aktif dan `EXTERNAL_PESANTREN_API_KEY` valid.

- **Method & Path**: `GET /external/pesantren/health`
- **Full URL**: `{ESANTRI_API_BASE_URL}/external/pesantren/health`
- **Query Params**: Tidak ada
- **Response `200 OK`**:

```json
{
  "status": "OK",
  "service": "eSantri - Pesantren Division Master Data API",
  "timestamp": "2026-12-12T12:00:00.000Z",
  "version": "1.0.0"
}
```

---

### B. Ambil Daftar Cabang & Wilayah

Mengambil seluruh daftar cabang aktif beserta relasi wilayah dan informasi alamat administratif dasar.

- **Method & Path**: `GET /external/pesantren/cabang`
- **Full URL**: `{ESANTRI_API_BASE_URL}/external/pesantren/cabang`
- **Query Params**: Tidak ada (seluruh cabang aktif dikembalikan dalam satu response, tanpa paginasi).
- **Urutan Data**: `wilayah.name ASC`, kemudian `name ASC`.

#### Response `200 OK`

```json
{
  "success": true,
  "total": 2,
  "data": [
    {
      "id": "9b1c2d3e-4f5a-6b7c-8d9e-0f1a2b3c4d5e",
      "name": "CABANG SULAIMANIYAH BOGOR",
      "nameResmi": "Ponpes Sulaimaniyah Bogor",
      "nameGlodemy": "Bogor Branch",
      "alamatProvName": "Jawa Barat",
      "alamatKabName": "Kota Bogor",
      "alamatKecName": "Bogor Timur",
      "wilayahId": "1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d",
      "wilayah": {
        "id": "1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d",
        "name": "WILAYAH JAWA BARAT"
      }
    },
    {
      "id": "4e5f6a7b-8c9d-0e1f-2a3b-4c5d6e7f8a9b",
      "name": "CABANG SULAIMANIYAH BANDUNG",
      "nameResmi": "Ponpes Sulaimaniyah Bandung",
      "nameGlodemy": null,
      "alamatProvName": "Jawa Barat",
      "alamatKabName": "Kota Bandung",
      "alamatKecName": "Coblong",
      "wilayahId": "1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d",
      "wilayah": {
        "id": "1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d",
        "name": "WILAYAH JAWA BARAT"
      }
    }
  ]
}
```

#### Skema Field (`data[]`)

| Field | Tipe | Nullable | Keterangan |
|---|---|---|---|
| `id` | `string` (UUID) | Tidak | Primary key unik cabang |
| `name` | `string` | Tidak | Nama cabang utama |
| `nameResmi` | `string \| null` | Ya | Nama resmi cabang/lembaga |
| `nameGlodemy` | `string \| null` | Ya | Nama cabang pada sistem Glodemy |
| `alamatProvName` | `string \| null` | Ya | Nama provinsi alamat cabang |
| `alamatKabName` | `string \| null` | Ya | Nama kabupaten/kota alamat cabang |
| `alamatKecName` | `string \| null` | Ya | Nama kecamatan alamat cabang |
| `wilayahId` | `string \| null` (UUID) | Ya | Foreign key ke wilayah (bisa `null` jika belum dipetakan) |
| `wilayah` | `{ id: string; name: string } \| null` | Ya | Objek wilayah induk cabang |

---

## 4. Tipe Data & Helper Ekstraksi Wilayah (TypeScript)

Gunakan tipe dan helper berikut saat memproses data cabang–wilayah (misalnya untuk dropdown bertingkat Wilayah → Cabang atau grouping):

```ts
export interface WilayahItem {
  id: string;
  name: string;
}

export interface CabangItem {
  id: string;
  name: string;
  nameResmi: string | null;
  nameGlodemy: string | null;
  alamatProvName: string | null;
  alamatKabName: string | null;
  alamatKecName: string | null;
  wilayahId: string | null;
  wilayah: WilayahItem | null;
}

export interface CabangApiResponse {
  success: boolean;
  total: number;
  data: CabangItem[];
}

export interface WilayahWithCabang extends WilayahItem {
  cabangs: CabangItem[];
}

/**
 * Mengekstrak daftar wilayah unik beserta cabang di bawahnya.
 * Cabang dengan wilayah === null dikelompokkan terpisah agar tidak hilang.
 */
export function groupCabangByWilayah(cabangs: CabangItem[]): {
  wilayahList: WilayahWithCabang[];
  unassignedCabangs: CabangItem[];
} {
  const map = new Map<string, WilayahWithCabang>();
  const unassignedCabangs: CabangItem[] = [];

  for (const cabang of cabangs) {
    if (!cabang.wilayah) {
      unassignedCabangs.push(cabang);
      continue;
    }

    const existing = map.get(cabang.wilayah.id);
    if (existing) {
      existing.cabangs.push(cabang);
    } else {
      map.set(cabang.wilayah.id, {
        id: cabang.wilayah.id,
        name: cabang.wilayah.name,
        cabangs: [cabang],
      });
    }
  }

  const wilayahList = Array.from(map.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'id')
  );

  return { wilayahList, unassignedCabangs };
}
```

---

## 5. Contoh Implementasi Fetch

### A. cURL (Verifikasi Cepat dari Terminal)

```bash
# Muat EXTERNAL_PESANTREN_API_KEY dari environment terlebih dahulu
curl -sS -X GET "${ESANTRI_API_BASE_URL:-https://esantri.yts.sch.id/api/v1}/external/pesantren/cabang" \
  -H "X-API-KEY: ${EXTERNAL_PESANTREN_API_KEY}" \
  -H "Accept: application/json"
```

### B. Node.js / TypeScript (Native `fetch`, Server-Side)

```ts
export async function fetchCabangWilayah(): Promise<CabangItem[]> {
  const baseUrl = (
    process.env.ESANTRI_API_BASE_URL || 'https://esantri.yts.sch.id/api/v1'
  ).replace(/\/+$/, '');
  const apiKey = process.env.EXTERNAL_PESANTREN_API_KEY?.trim();

  if (!apiKey) {
    throw new Error('Environment variable EXTERNAL_PESANTREN_API_KEY belum dikonfigurasi.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const res = await fetch(`${baseUrl}/external/pesantren/cabang`, {
      method: 'GET',
      headers: {
        'X-API-KEY': apiKey,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      const errorBody = await res.text();
      throw new Error(`Gagal fetch cabang (${res.status}): ${errorBody}`);
    }

    const payload = (await res.json()) as CabangApiResponse;
    if (!payload.success || !Array.isArray(payload.data)) {
      throw new Error('Format response API cabang tidak sesuai.');
    }

    return payload.data;
  } finally {
    clearTimeout(timeout);
  }
}
```

### C. Python (`requests`)

```python
import os
from typing import Any
import requests


def fetch_cabang_wilayah() -> list[dict[str, Any]]:
    base_url = os.environ.get(
        "ESANTRI_API_BASE_URL", "https://esantri.yts.sch.id/api/v1"
    ).rstrip("/")
    api_key = os.environ.get("EXTERNAL_PESANTREN_API_KEY", "").strip()

    if not api_key:
        raise ValueError("Environment variable EXTERNAL_PESANTREN_API_KEY belum diset.")

    response = requests.get(
        f"{base_url}/external/pesantren/cabang",
        headers={
            "X-API-KEY": api_key,
            "Accept": "application/json",
        },
        timeout=15,
    )
    response.raise_for_status()
    payload = response.json()
    return payload.get("data", [])
```

### D. PHP / Laravel (`Http`)

```php
<?php

use Illuminate\Support\Facades\Http;

function fetchCabangWilayah(): array
{
    $baseUrl = rtrim(env('ESANTRI_API_BASE_URL', 'https://esantri.yts.sch.id/api/v1'), '/');
    $apiKey = trim((string) env('EXTERNAL_PESANTREN_API_KEY', ''));

    if ($apiKey === '') {
        throw new \RuntimeException('Environment variable EXTERNAL_PESANTREN_API_KEY belum diset.');
    }

    $response = Http::withHeaders([
        'X-API-KEY' => $apiKey,
        'Accept' => 'application/json',
    ])->timeout(15)->get("{$baseUrl}/external/pesantren/cabang");

    $response->throw();

    return $response->json('data', []);
}
```

---

## 6. Kode Status HTTP, Rate Limit & Best Practices

### Kode Status HTTP

| Status | Arti | Penanganan |
|---|---|---|
| `200 OK` | Permintaan berhasil | Parse `payload.data` |
| `401 Unauthorized` | API Key kosong atau tidak cocok dengan `EXTERNAL_PESANTREN_API_KEY` di `backend-api/.env` | Periksa `.env` dan header `X-API-KEY` |
| `429 Too Many Requests` | Melebihi batas rate limit global (`100 request / menit / IP`) | Terapkan caching dan exponential backoff |
| `500 Internal Server Error` | Kesalahan internal server eSantri | Retry terbatas atau fallback ke cache terakhir |

### Best Practices Integrasi

1. **Caching**: Data cabang & wilayah jarang berubah. Simpan hasil fetch di cache (in-memory/Redis dengan TTL 15–60 menit, atau tabel lokal yang disinkronkan harian via cron job) untuk menghindari latensi dan rate limit.
2. **Proxy lewat Backend**: Jika frontend (React/Vue/Next.js) membutuhkan dropdown Wilayah & Cabang, buat endpoint internal pada backend aplikasi Anda (misalnya `GET /api/master/cabang-wilayah`) yang memanggil eSantri API dengan `EXTERNAL_PESANTREN_API_KEY` dari server, sehingga API Key tidak pernah terekspos ke browser dan tidak terkendala CORS.
3. **Null-Safety**: Selalu tangani kemungkinan `wilayah === null`, `wilayahId === null`, dan field opsional (`nameResmi`, `nameGlodemy`, `alamat*`) bernilai `null`.
4. **Identitas Referensi**: Simpan `cabang.id` dan `wilayah.id` (UUID) sebagai referensi relasi di database aplikasi Anda, bukan hanya nama cabang/wilayah, agar aman jika suatu saat nama diperbarui.
