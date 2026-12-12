import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Users,
  Building2,
  CalendarDays,
  TrendingUp,
  ArrowRight,
  ClipboardCheck,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  formatDate,
  formatMonthLabel,
  formatNumber,
  KATEGORI_LABELS,
} from '../lib/format';
import type { DashboardResponse } from '../types/api';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  StatCard,
} from '../components/ui/Primitives';
import { WilayahCabangFilter } from '../components/shared/WilayahCabangFilter';

export function DashboardPage() {
  const [wilayahId, setWilayahId] = useState('');
  const [cabangId, setCabangId] = useState('');

  const dashboardQuery = useQuery({
    queryKey: ['dashboard', wilayahId, cabangId],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (wilayahId) params.wilayahId = wilayahId;
      if (cabangId) params.cabangId = cabangId;
      const res = await api.get<{ data: DashboardResponse }>(
        '/laporan/dashboard',
        { params },
      );
      return res.data.data;
    },
  });

  const data = dashboardQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard Dakwah"
        description="Ringkasan keanggotaan Ikhwan/Akhwat, cabang aktif, dan persentase kehadiran program."
        actions={
          <WilayahCabangFilter
            wilayahId={wilayahId}
            cabangId={cabangId}
            onWilayahChange={setWilayahId}
            onCabangChange={setCabangId}
          />
        }
      />

      {dashboardQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="p-4">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-3 h-8 w-20" />
              <Skeleton className="mt-2 h-3 w-36" />
            </Card>
          ))}
        </div>
      ) : dashboardQuery.isError ? (
        <ErrorState onRetry={() => void dashboardQuery.refetch()} />
      ) : data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Total Anggota Aktif"
              value={formatNumber(data.ringkasan.totalAnggota)}
              sublabel={`Ikhwan ${formatNumber(data.ringkasan.totalIkhwan)} · Akhwat ${formatNumber(data.ringkasan.totalAkhwat)}`}
              icon={<Users className="h-4 w-4" />}
            />
            <StatCard
              label="Cabang Aktif"
              value={formatNumber(data.ringkasan.totalCabangAktif)}
              sublabel={`Tersebar di ${formatNumber(data.ringkasan.totalWilayah)} wilayah`}
              icon={<Building2 className="h-4 w-4" />}
            />
            <StatCard
              label="Program & Sesi Bulan Ini"
              value={formatNumber(data.ringkasan.totalSesiBulanIni)}
              sublabel={`Dari ${formatNumber(data.ringkasan.totalKegiatan)} program dakwah`}
              icon={<CalendarDays className="h-4 w-4" />}
            />
            <StatCard
              label="Kehadiran Bulan Ini"
              value={`${data.ringkasan.persentaseKehadiranBulanIni}%`}
              sublabel="Rata-rata hadir seluruh sesi bulan ini"
              icon={<TrendingUp className="h-4 w-4" />}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Kehadiran per Kategori (6 Bulan Terakhir)
                </h2>
                <p className="text-xs text-slate-500">
                  Persentase hadir berdasarkan kategori program dakwah
                </p>
              </div>
              <div className="space-y-3.5">
                {data.kehadiranPerKategori.map((item) => (
                  <div key={item.kategori} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">
                        {KATEGORI_LABELS[item.kategori]}
                      </span>
                      <span className="text-slate-500 tabular-nums">
                        {item.persentaseHadir}% ({formatNumber(item.hadir)}/
                        {formatNumber(item.totalCatatan)} · {item.totalSesi} sesi)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all"
                        style={{
                          width: `${Math.min(100, item.persentaseHadir)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Tren Kehadiran 6 Bulan Terakhir
                </h2>
                <p className="text-xs text-slate-500">
                  Persentase kehadiran bulanan pada cakupan wilayah/cabang
                </p>
              </div>
              <div className="flex h-48 items-end justify-between gap-2 pt-4">
                {data.trenKehadiran.map((item) => {
                  const barHeight = Math.max(4, Math.round(item.persentaseHadir));
                  return (
                    <div
                      key={item.bulan}
                      className="flex flex-1 flex-col items-center gap-1.5"
                    >
                      <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                        {item.persentaseHadir}%
                      </span>
                      <div className="flex h-32 w-full items-end justify-center rounded-md bg-slate-50 px-1.5">
                        <div
                          className="w-full max-w-10 rounded-t-md bg-emerald-600 transition-all"
                          style={{ height: `${barHeight}%` }}
                          title={`Hadir: ${item.hadir}, Total: ${item.total}`}
                        />
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {formatMonthLabel(item.bulan)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Sesi Kegiatan Terbaru
                </h2>
                <p className="text-xs text-slate-500">
                  Akses cepat untuk mencatat atau meninjau absensi sesi
                </p>
              </div>
              <Link
                to="/kegiatan"
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
              >
                Lihat Semua
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {data.sesiTerbaru.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="Belum ada sesi kegiatan"
                  description="Tambahkan program kegiatan dakwah dan buat sesi pelaksanaan untuk mulai mencatat absensi."
                  action={
                    <Link
                      to="/kegiatan"
                      className="inline-flex h-8 items-center rounded-lg bg-emerald-700 px-3 text-xs font-medium text-white hover:bg-emerald-800"
                    >
                      Kelola Kegiatan
                    </Link>
                  }
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5">Tanggal</th>
                      <th className="px-4 py-2.5">Kegiatan</th>
                      <th className="px-4 py-2.5">Cabang</th>
                      <th className="px-4 py-2.5 text-right">Hadir / Total</th>
                      <th className="px-5 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.sesiTerbaru.map((sesi) => (
                      <tr key={sesi.id} className="hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-5 py-3 text-slate-600 tabular-nums">
                          {formatDate(sesi.tanggal)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">
                            {sesi.kegiatan.nama}
                          </p>
                          <Badge variant="neutral" className="mt-0.5">
                            {KATEGORI_LABELS[sesi.kegiatan.kategori]}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {sesi.kegiatan.cabang.nama}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                          <span className="font-semibold text-emerald-700">
                            {sesi.hadir}
                          </span>
                          <span className="text-slate-400">
                            {' '}
                            / {sesi.totalCatatan}
                          </span>
                          <span className="ml-1.5 text-xs text-slate-500">
                            ({sesi.persentaseHadir}%)
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right">
                          <Link
                            to={`/absensi/${sesi.id}`}
                            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <ClipboardCheck className="h-3.5 w-3.5 text-emerald-700" />
                            Absensi
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
