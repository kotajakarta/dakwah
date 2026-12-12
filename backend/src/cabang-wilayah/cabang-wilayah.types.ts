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

export interface EsantriHealthResponse {
  status: string;
  service: string;
  timestamp: string;
  version: string;
}

export interface SyncCabangResult {
  syncedWilayah: number;
  syncedCabang: number;
  unassignedCabang: number;
  deactivatedCabang: number;
  syncedAt: string;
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
    a.name.localeCompare(b.name, 'id'),
  );

  return { wilayahList, unassignedCabangs };
}
