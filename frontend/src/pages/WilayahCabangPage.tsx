import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Search, MapPin, Building2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { extractApiError, formatDateTime, formatNumber } from '../lib/format';
import type { CabangItem, WilayahItem } from '../types/api';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
} from '../components/ui/Primitives';

export function WilayahCabangPage() {
  const { can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [selectedWilayah, setSelectedWilayah] = useState('');
  const [search, setSearch] = useState('');

  const wilayahQuery = useQuery({
    queryKey: ['wilayah'],
    queryFn: async () => {
      const res = await api.get<{ data: WilayahItem[] }>('/wilayah');
      return res.data.data;
    },
  });

  const cabangQuery = useQuery({
    queryKey: ['cabang', selectedWilayah, search],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (selectedWilayah) params.wilayahId = selectedWilayah;
      if (search.trim()) params.search = search.trim();
      const res = await api.get<{ data: CabangItem[] }>('/cabang', { params });
      return res.data.data;
    },
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post<{
        message: string;
        result: { wilayahUpserted: number; cabangUpserted: number };
      }>('/cabang/sync');
      return res.data;
    },
    onSuccess: (data) => {
      toast.success(
        `Sinkronisasi berhasil: ${data.result.wilayahUpserted} wilayah & ${data.result.cabangUpserted} cabang diperbarui.`,
      );
      void queryClient.invalidateQueries({ queryKey: ['wilayah'] });
      void queryClient.invalidateQueries({ queryKey: ['cabang'] });
    },
    onError: (err: unknown) => {
      toast.error(
        extractApiError(err, 'Gagal menyinkronkan data dari eSantri.'),
      );
    },
  });

  const wilayahList = wilayahQuery.data ?? [];
  const cabangList = cabangQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Wilayah & Cabang"
        description="Data referensi wilayah dan cabang tersinkronisasi dari API eSantri."
        actions={
          can('WILAYAH_CABANG', 'update') ? (
            <Button
              onClick={() => syncMutation.mutate()}
              isLoading={syncMutation.isPending}
            >
              <RefreshCw className="h-4 w-4" />
              Sinkronkan dari eSantri
            </Button>
          ) : undefined
        }
      />

      <div>
        <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
          Daftar Wilayah ({formatNumber(wilayahList.length)})
        </h2>
        {wilayahQuery.isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <Card key={idx} className="p-3.5">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="mt-2 h-3 w-16" />
              </Card>
            ))}
          </div>
        ) : wilayahList.length === 0 ? (
          <Card className="p-4 text-sm text-slate-500">
            Belum ada data wilayah. Klik tombol Sinkronkan dari eSantri untuk
            memuat data.
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setSelectedWilayah('')}
              className={`rounded-lg border p-3.5 text-left transition-colors ${
                selectedWilayah === ''
                  ? 'border-emerald-600 bg-emerald-50/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">
                  Semua Wilayah
                </span>
                <MapPin className="h-4 w-4 text-emerald-700" />
              </div>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {formatNumber(wilayahList.length)} wilayah terdaftar
              </p>
            </button>

            {wilayahList.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => setSelectedWilayah(w.id)}
                className={`rounded-lg border p-3.5 text-left transition-colors ${
                  selectedWilayah === w.id
                    ? 'border-emerald-600 bg-emerald-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-slate-900">
                    {w.nama}
                  </span>
                  <Badge variant="neutral" className="shrink-0 tabular-nums">
                    {w._count.cabangs}
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Sync: {formatDateTime(w.syncedAt)}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-slate-400" />
            <h2 className="text-sm font-semibold text-slate-900">
              Daftar Cabang ({formatNumber(cabangList.length)})
            </h2>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama cabang..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>
        </div>

        {cabangQuery.isLoading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        ) : cabangQuery.isError ? (
          <div className="p-5">
            <ErrorState onRetry={() => void cabangQuery.refetch()} />
          </div>
        ) : cabangList.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="Tidak ada cabang ditemukan"
              description={
                search || selectedWilayah
                  ? 'Coba ubah kata kunci pencarian atau pilih wilayah lain.'
                  : 'Belum ada data cabang tersimpan. Jalankan sinkronisasi terlebih dahulu.'
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Nama Cabang</th>
                  <th className="px-4 py-2.5">Wilayah</th>
                  <th className="px-4 py-2.5">Lokasi (Kec / Kab / Prov)</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Terakhir Sync</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cabangList.map((c) => {
                  const lokasi = [
                    c.alamatKecName,
                    c.alamatKabName,
                    c.alamatProvName,
                  ]
                    .filter(Boolean)
                    .join(', ');
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">{c.nama}</p>
                        {c.namaResmi && c.namaResmi !== c.nama && (
                          <p className="text-xs text-slate-500">{c.namaResmi}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {c.wilayah?.nama ?? '-'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {lokasi || '-'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={c.isActive ? 'success' : 'neutral'}>
                          {c.isActive ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right text-xs text-slate-500 tabular-nums">
                        {formatDateTime(c.syncedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
