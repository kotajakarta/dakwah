import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import {
  extractApiError,
  formatNumber,
  GENDER_LABELS,
  KATEGORI_LABELS,
} from '../lib/format';
import type {
  Gender,
  KategoriKegiatan,
  LaporanKehadiranResponse,
} from '../types/api';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  StatCard,
} from '../components/ui/Primitives';
import { WilayahCabangFilter } from '../components/shared/WilayahCabangFilter';

type ReportTab = 'anggota' | 'kegiatan' | 'cabang' | 'wilayah';

export function LaporanPage() {
  const toast = useToast();

  const [wilayahId, setWilayahId] = useState('');
  const [cabangId, setCabangId] = useState('');
  const [kategori, setKategori] = useState<'' | KategoriKegiatan>('');
  const [gender, setGender] = useState<'' | Gender>('');
  const [tanggalMulai, setTanggalMulai] = useState('');
  const [tanggalSelesai, setTanggalSelesai] = useState('');
  const [tab, setTab] = useState<ReportTab>('anggota');
  const [exporting, setExporting] = useState(false);

  const buildParams = () => {
    const params: Record<string, string> = {};
    if (wilayahId) params.wilayahId = wilayahId;
    if (cabangId) params.cabangId = cabangId;
    if (kategori) params.kategori = kategori;
    if (gender) params.gender = gender;
    if (tanggalMulai) params.tanggalMulai = tanggalMulai;
    if (tanggalSelesai) params.tanggalSelesai = tanggalSelesai;
    return params;
  };

  const laporanQuery = useQuery({
    queryKey: [
      'laporan-kehadiran',
      wilayahId,
      cabangId,
      kategori,
      gender,
      tanggalMulai,
      tanggalSelesai,
    ],
    queryFn: async () => {
      const res = await api.get<{ data: LaporanKehadiranResponse }>(
        '/laporan/kehadiran',
        { params: buildParams() },
      );
      return res.data.data;
    },
  });

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const res = await api.get<Blob>('/laporan/kehadiran/csv', {
        params: buildParams(),
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `laporan-kehadiran-dakwah-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Laporan CSV berhasil diunduh.');
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Gagal mengekspor CSV.'));
    } finally {
      setExporting(false);
    }
  };

  const data = laporanQuery.data;
  const inputClass =
    'h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan Kehadiran"
        description="Rekapitulasi persentase kehadiran per anggota, kegiatan, cabang, dan wilayah."
        actions={
          <Button
            variant="secondary"
            isLoading={exporting}
            onClick={() => void handleExportCsv()}
          >
            <Download className="h-4 w-4" />
            Ekspor CSV
          </Button>
        }
      />

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          <WilayahCabangFilter
            wilayahId={wilayahId}
            cabangId={cabangId}
            onWilayahChange={setWilayahId}
            onCabangChange={setCabangId}
          />

          <select
            aria-label="Filter Kategori"
            value={kategori}
            onChange={(e) =>
              setKategori(e.target.value as '' | KategoriKegiatan)
            }
            className={inputClass}
          >
            <option value="">Semua Kategori</option>
            {(Object.keys(KATEGORI_LABELS) as KategoriKegiatan[]).map((k) => (
              <option key={k} value={k}>
                {KATEGORI_LABELS[k]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Gender"
            value={gender}
            onChange={(e) => setGender(e.target.value as '' | Gender)}
            className={inputClass}
          >
            <option value="">Semua Gender</option>
            <option value="IKHWAN">Ikhwan</option>
            <option value="AKHWAT">Akhwat</option>
          </select>

          <input
            type="date"
            aria-label="Tanggal Mulai"
            value={tanggalMulai}
            onChange={(e) => setTanggalMulai(e.target.value)}
            className={inputClass}
          />
          <span className="text-xs text-slate-400">s/d</span>
          <input
            type="date"
            aria-label="Tanggal Selesai"
            value={tanggalSelesai}
            onChange={(e) => setTanggalSelesai(e.target.value)}
            className={inputClass}
          />

          {(wilayahId ||
            cabangId ||
            kategori ||
            gender ||
            tanggalMulai ||
            tanggalSelesai) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setWilayahId('');
                setCabangId('');
                setKategori('');
                setGender('');
                setTanggalMulai('');
                setTanggalSelesai('');
              }}
            >
              Reset
            </Button>
          )}
        </div>
      </Card>

      {laporanQuery.isLoading ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Card key={i} className="p-4">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="mt-2 h-8 w-16" />
              </Card>
            ))}
          </div>
          <Skeleton className="h-64 w-full" />
        </div>
      ) : laporanQuery.isError ? (
        <ErrorState onRetry={() => void laporanQuery.refetch()} />
      ) : data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Persentase Hadir"
              value={`${data.ringkasan.persentaseHadir}%`}
              sublabel={`Dari ${formatNumber(data.ringkasan.totalCatatan)} catatan absensi`}
            />
            <StatCard
              label="Total Sesi Tercatat"
              value={formatNumber(data.ringkasan.totalSesi)}
              sublabel="Sesi yang memiliki data absensi"
            />
            <StatCard
              label="Total Hadir"
              value={formatNumber(data.ringkasan.hadir)}
              sublabel={`Izin ${formatNumber(data.ringkasan.izin)} · Sakit ${formatNumber(data.ringkasan.sakit)}`}
            />
            <StatCard
              label="Total Alpha"
              value={formatNumber(data.ringkasan.alpha)}
              sublabel="Ketidakhadiran tanpa keterangan"
            />
          </div>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap gap-1 border-b border-slate-200 px-4 pt-3">
              {(
                [
                  {
                    id: 'anggota',
                    label: `Per Anggota (${data.perAnggota.length})`,
                  },
                  {
                    id: 'kegiatan',
                    label: `Per Kegiatan (${data.perKegiatan.length})`,
                  },
                  {
                    id: 'cabang',
                    label: `Per Cabang (${data.perCabang.length})`,
                  },
                  {
                    id: 'wilayah',
                    label: `Per Wilayah (${data.perWilayah.length})`,
                  },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`border-b-2 px-3 pb-2.5 text-xs font-semibold transition-colors ${
                    tab === t.id
                      ? 'border-emerald-700 text-emerald-800'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {tab === 'anggota' &&
              (data.perAnggota.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="Belum ada data kehadiran"
                    description="Tidak ada catatan absensi pada filter yang dipilih."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="px-5 py-2.5">Anggota</th>
                        <th className="px-4 py-2.5">Gender</th>
                        <th className="px-4 py-2.5">Cabang</th>
                        <th className="px-3 py-2.5 text-right">H</th>
                        <th className="px-3 py-2.5 text-right">I</th>
                        <th className="px-3 py-2.5 text-right">S</th>
                        <th className="px-3 py-2.5 text-right">A</th>
                        <th className="px-5 py-2.5 text-right">% Hadir</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {data.perAnggota.map((r) => (
                        <tr key={r.anggotaId} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3">
                            <p className="font-medium text-slate-900">
                              {r.namaLengkap}
                            </p>
                            <p className="text-xs text-slate-500">
                              {r.nomorInduk || '-'}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <Badge
                              variant={
                                r.gender === 'IKHWAN' ? 'info' : 'warning'
                              }
                            >
                              {GENDER_LABELS[r.gender]}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {r.cabangNama}
                          </td>
                          <td className="px-3 py-3 text-right font-medium text-emerald-700">
                            {r.hadir}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-600">
                            {r.izin}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-600">
                            {r.sakit}
                          </td>
                          <td className="px-3 py-3 text-right text-red-600">
                            {r.alpha}
                          </td>
                          <td className="px-5 py-3 text-right font-semibold text-slate-900">
                            {r.persentaseHadir}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}

            {tab === 'kegiatan' &&
              (data.perKegiatan.length === 0 ? (
                <div className="p-6">
                  <EmptyState title="Belum ada data per kegiatan" />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="px-5 py-2.5">Program Kegiatan</th>
                        <th className="px-4 py-2.5 text-right">Cabang</th>
                        <th className="px-3 py-2.5 text-right">Sesi</th>
                        <th className="px-3 py-2.5 text-right">H</th>
                        <th className="px-3 py-2.5 text-right">I</th>
                        <th className="px-3 py-2.5 text-right">S</th>
                        <th className="px-3 py-2.5 text-right">A</th>
                        <th className="px-5 py-2.5 text-right">% Hadir</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {data.perKegiatan.map((r) => (
                        <tr key={r.kegiatanId} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3">
                            <p className="font-medium text-slate-900">
                              {r.nama}
                            </p>
                            <Badge variant="neutral" className="mt-0.5">
                              {KATEGORI_LABELS[r.kategori]}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right text-slate-600">
                            {r.totalCabang}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-600">
                            {r.totalSesi}
                          </td>
                          <td className="px-3 py-3 text-right font-medium text-emerald-700">
                            {r.hadir}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-600">
                            {r.izin}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-600">
                            {r.sakit}
                          </td>
                          <td className="px-3 py-3 text-right text-red-600">
                            {r.alpha}
                          </td>
                          <td className="px-5 py-3 text-right font-semibold text-slate-900">
                            {r.persentaseHadir}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}

            {tab === 'cabang' &&
              (data.perCabang.length === 0 ? (
                <div className="p-6">
                  <EmptyState title="Belum ada data per cabang" />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="px-5 py-2.5">Cabang</th>
                        <th className="px-4 py-2.5">Wilayah</th>
                        <th className="px-3 py-2.5 text-right">Sesi</th>
                        <th className="px-3 py-2.5 text-right">H</th>
                        <th className="px-3 py-2.5 text-right">I</th>
                        <th className="px-3 py-2.5 text-right">S</th>
                        <th className="px-3 py-2.5 text-right">A</th>
                        <th className="px-5 py-2.5 text-right">% Hadir</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {data.perCabang.map((r) => (
                        <tr key={r.cabangId} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 font-medium text-slate-900">
                            {r.cabangNama}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {r.wilayahNama}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-600">
                            {r.totalSesi}
                          </td>
                          <td className="px-3 py-3 text-right font-medium text-emerald-700">
                            {r.hadir}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-600">
                            {r.izin}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-600">
                            {r.sakit}
                          </td>
                          <td className="px-3 py-3 text-right text-red-600">
                            {r.alpha}
                          </td>
                          <td className="px-5 py-3 text-right font-semibold text-slate-900">
                            {r.persentaseHadir}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}

            {tab === 'wilayah' &&
              (data.perWilayah.length === 0 ? (
                <div className="p-6">
                  <EmptyState title="Belum ada data per wilayah" />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="px-5 py-2.5">Wilayah</th>
                        <th className="px-3 py-2.5 text-right">Cabang</th>
                        <th className="px-3 py-2.5 text-right">H</th>
                        <th className="px-3 py-2.5 text-right">I</th>
                        <th className="px-3 py-2.5 text-right">S</th>
                        <th className="px-3 py-2.5 text-right">A</th>
                        <th className="px-5 py-2.5 text-right">% Hadir</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {data.perWilayah.map((r) => (
                        <tr key={r.wilayahId} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 font-medium text-slate-900">
                            {r.wilayahNama}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-600">
                            {r.totalCabang}
                          </td>
                          <td className="px-3 py-3 text-right font-medium text-emerald-700">
                            {r.hadir}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-600">
                            {r.izin}
                          </td>
                          <td className="px-3 py-3 text-right text-slate-600">
                            {r.sakit}
                          </td>
                          <td className="px-3 py-3 text-right text-red-600">
                            {r.alpha}
                          </td>
                          <td className="px-5 py-3 text-right font-semibold text-slate-900">
                            {r.persentaseHadir}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
          </Card>
        </>
      ) : null}
    </div>
  );
}
