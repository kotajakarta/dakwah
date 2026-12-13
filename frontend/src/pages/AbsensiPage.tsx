import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCheck,
  Save,
  Search,
  CalendarDays,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  extractApiError,
  formatDate,
  GENDER_LABELS,
  KATEGORI_LABELS,
} from '../lib/format';
import type {
  AbsensiSesiResponse,
  DashboardResponse,
  StatusAbsensi,
} from '../types/api';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
} from '../components/ui/Primitives';

interface DraftRecord {
  status?: StatusAbsensi;
  keterangan: string;
}

const STATUS_BUTTONS: Array<{
  code: string;
  value: StatusAbsensi;
  label: string;
  activeClass: string;
}> = [
  {
    code: 'H',
    value: 'HADIR',
    label: 'Hadir',
    activeClass: 'bg-emerald-700 text-white border-emerald-700',
  },
  {
    code: 'I',
    value: 'IZIN',
    label: 'Izin',
    activeClass: 'bg-blue-600 text-white border-blue-600',
  },
  {
    code: 'S',
    value: 'SAKIT',
    label: 'Sakit',
    activeClass: 'bg-amber-600 text-white border-amber-600',
  },
  {
    code: 'A',
    value: 'ALPHA',
    label: 'Alpha',
    activeClass: 'bg-red-600 text-white border-red-600',
  },
];

export function AbsensiPage() {
  const { sesiId } = useParams<{ sesiId?: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { can } = useAuth();
  const canSave = can('ABSENSI', 'create');

  const [search, setSearch] = useState('');
  const [drafts, setDrafts] = useState<Record<string, DraftRecord>>({});

  const recentSesiQuery = useQuery({
    queryKey: ['absensi-picker'],
    queryFn: async () => {
      const res = await api.get<{ data: DashboardResponse }>(
        '/laporan/dashboard',
      );
      return res.data.data.sesiTerbaru;
    },
    enabled: !sesiId,
  });

  const absensiQuery = useQuery({
    queryKey: ['absensi-sesi', sesiId],
    queryFn: async () => {
      const res = await api.get<{ data: AbsensiSesiResponse }>(
        `/sesi/${sesiId}/absensi`,
      );
      return res.data.data;
    },
    enabled: Boolean(sesiId),
  });

  useEffect(() => {
    if (!absensiQuery.data) return;
    const next: Record<string, DraftRecord> = {};
    for (const item of absensiQuery.data.items) {
      next[item.anggota.id] = {
        status: item.absensi?.status,
        keterangan: item.absensi?.keterangan ?? '',
      };
    }
    setDrafts(next);
  }, [absensiQuery.data]);

  const saveBulkMutation = useMutation({
    mutationFn: async () => {
      const items = Object.entries(drafts)
        .filter(([, v]) => Boolean(v.status))
        .map(([anggotaId, v]) => ({
          anggotaId,
          status: v.status as StatusAbsensi,
          keterangan: v.keterangan.trim() || undefined,
        }));

      if (items.length === 0) {
        throw new Error(
          'Pilih minimal satu status kehadiran sebelum menyimpan.',
        );
      }

      const res = await api.post<{
        message: string;
        data: AbsensiSesiResponse;
      }>(`/sesi/${sesiId}/absensi/bulk`, { items });
      return res.data;
    },
    onSuccess: (res) => {
      toast.success(res.message);
      void queryClient.invalidateQueries({ queryKey: ['absensi-sesi', sesiId] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: unknown) => {
      toast.error(extractApiError(err, 'Gagal menyimpan absensi.'));
    },
  });

  const handleMarkAllHadir = () => {
    if (!absensiQuery.data) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const item of absensiQuery.data.items) {
        next[item.anggota.id] = {
          status: 'HADIR',
          keterangan: prev[item.anggota.id]?.keterangan ?? '',
        };
      }
      return next;
    });
  };

  const liveCounts = useMemo(() => {
    const counts = { hadir: 0, izin: 0, sakit: 0, alpha: 0, belum: 0 };
    const items = absensiQuery.data?.items ?? [];
    for (const item of items) {
      const st = drafts[item.anggota.id]?.status;
      if (st === 'HADIR') counts.hadir += 1;
      else if (st === 'IZIN') counts.izin += 1;
      else if (st === 'SAKIT') counts.sakit += 1;
      else if (st === 'ALPHA') counts.alpha += 1;
      else counts.belum += 1;
    }
    return counts;
  }, [absensiQuery.data, drafts]);

  if (!sesiId) {
    const recent = recentSesiQuery.data ?? [];
    return (
      <div className="space-y-6">
        <PageHeader
          title="Absensi Sesi Kegiatan"
          description="Pilih salah satu sesi pelaksanaan terbaru di bawah ini, atau buka dari halaman Kegiatan Dakwah."
          actions={
            <Link
              to="/kegiatan"
              className="inline-flex h-9 items-center rounded-lg bg-emerald-700 px-3.5 text-sm font-medium text-white hover:bg-emerald-800"
            >
              Pilih dari Kegiatan
            </Link>
          }
        />

        {recentSesiQuery.isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        ) : recent.length === 0 ? (
          <EmptyState
            title="Belum ada sesi kegiatan"
            description="Buat kegiatan dakwah dan tambahkan sesi terlebih dahulu sebelum melakukan absensi."
            action={
              <Link
                to="/kegiatan"
                className="inline-flex h-8 items-center rounded-lg bg-emerald-700 px-3 text-xs font-medium text-white hover:bg-emerald-800"
              >
                Kelola Kegiatan
              </Link>
            }
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {recent.map((sesi) => (
              <Card
                key={sesi.id}
                className="flex items-center justify-between gap-4 p-4"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">
                    {sesi.kegiatan.nama}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {formatDate(sesi.tanggal)} · {sesi.cabang.nama}
                  </p>
                  <p className="mt-1 text-xs text-emerald-700 tabular-nums">
                    Hadir {sesi.hadir} / {sesi.totalCatatan} tercatat
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={() => navigate(`/absensi/${sesi.id}`)}
                >
                  Isi Absensi
                </Button>
              </Card>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (absensiQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (absensiQuery.isError || !absensiQuery.data) {
    return <ErrorState onRetry={() => void absensiQuery.refetch()} />;
  }

  const { sesi, items } = absensiQuery.data;
  const filteredItems = items.filter((item) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      item.anggota.namaLengkap.toLowerCase().includes(q) ||
      (item.anggota.nomorInduk ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <Link
          to={`/kegiatan/${sesi.kegiatan.id}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Detail Kegiatan
        </Link>
      </div>

      <PageHeader
        title={`Absensi: ${sesi.kegiatan.nama}`}
        description={`${formatDate(sesi.tanggal)} · ${sesi.cabang.nama}${sesi.lokasi ? ` · ${sesi.lokasi}` : ''}`}
        actions={
          canSave ? (
            <>
              <Button variant="secondary" onClick={handleMarkAllHadir}>
                <CheckCheck className="h-4 w-4 text-emerald-700" />
                Tandai Semua Hadir
              </Button>
              <Button
                onClick={() => saveBulkMutation.mutate()}
                isLoading={saveBulkMutation.isPending}
              >
                <Save className="h-4 w-4" />
                Simpan Absensi
              </Button>
            </>
          ) : (
            <Badge>Mode lihat saja</Badge>
          )
        }
      />

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success">
              {KATEGORI_LABELS[sesi.kegiatan.kategori]}
            </Badge>
            <Badge variant="info">
              Peserta:{' '}
              {sesi.kegiatan.targetGender
                ? GENDER_LABELS[sesi.kegiatan.targetGender]
                : 'Umum'}
            </Badge>
            {sesi.pemimpinMateri && (
              <span className="inline-flex items-center gap-1 text-xs text-slate-600">
                <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                Pemimpin: {sesi.pemimpinMateri}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-medium tabular-nums">
            <span className="rounded-md bg-emerald-50 px-2 py-1 text-emerald-800">
              H: {liveCounts.hadir}
            </span>
            <span className="rounded-md bg-blue-50 px-2 py-1 text-blue-800">
              I: {liveCounts.izin}
            </span>
            <span className="rounded-md bg-amber-50 px-2 py-1 text-amber-800">
              S: {liveCounts.sakit}
            </span>
            <span className="rounded-md bg-red-50 px-2 py-1 text-red-800">
              A: {liveCounts.alpha}
            </span>
            <span className="rounded-md bg-slate-100 px-2 py-1 text-slate-600">
              Belum: {liveCounts.belum}
            </span>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs font-medium text-slate-600 tabular-nums">
            Total {items.length} peserta sesuai cabang & target gender
          </p>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama peserta..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="Tidak ada peserta"
              description="Belum ada anggota aktif yang sesuai dengan cabang dan target gender kegiatan ini."
            />
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredItems.map((row) => {
              const draft = drafts[row.anggota.id] ?? { keterangan: '' };
              return (
                <div
                  key={row.anggota.id}
                  className="flex flex-col gap-3 px-4 py-3 hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-medium text-slate-900">
                        {row.anggota.namaLengkap}
                      </p>
                      <Badge
                        variant={
                          row.anggota.gender === 'IKHWAN' ? 'info' : 'warning'
                        }
                      >
                        {GENDER_LABELS[row.anggota.gender]}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {row.anggota.nomorInduk || 'Tanpa No. Induk'}
                      {row.anggota.noHp ? ` · ${row.anggota.noHp}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div
                      className="inline-flex items-center gap-1"
                      role="group"
                      aria-label={`Status absensi ${row.anggota.namaLengkap}`}
                    >
                      {STATUS_BUTTONS.map((btn) => {
                        const isActive = draft.status === btn.value;
                        return (
                          <button
                            key={btn.value}
                            type="button"
                            title={btn.label}
                            disabled={!canSave}
                            onClick={() =>
                              setDrafts((prev) => ({
                                ...prev,
                                [row.anggota.id]: {
                                  status: btn.value,
                                  keterangan:
                                    prev[row.anggota.id]?.keterangan ?? '',
                                },
                              }))
                            }
                            className={`h-8 w-9 rounded-md border text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                              isActive
                                ? btn.activeClass
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {btn.code}
                          </button>
                        );
                      })}
                    </div>

                    <input
                      type="text"
                      value={draft.keterangan}
                      readOnly={!canSave}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [row.anggota.id]: {
                            status: prev[row.anggota.id]?.status,
                            keterangan: e.target.value,
                          },
                        }))
                      }
                      placeholder="Keterangan..."
                      className="h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none sm:w-44"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
