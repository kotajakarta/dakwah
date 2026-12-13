import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Plus,
  ClipboardCheck,
  ImagePlus,
  Trash2,
  MapPin,
  UserCheck,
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
import type { CabangItem, KegiatanDetail } from '../types/api';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Modal,
  PageHeader,
  Skeleton,
} from '../components/ui/Primitives';
import { WilayahCabangFilter } from '../components/shared/WilayahCabangFilter';

interface SesiFormState {
  cabangId: string;
  tanggal: string;
  lokasi: string;
  pemimpinMateri: string;
  catatan: string;
}

const EMPTY_SESI: SesiFormState = {
  cabangId: '',
  tanggal: new Date().toISOString().slice(0, 10),
  lokasi: '',
  pemimpinMateri: '',
  catatan: '',
};

export function KegiatanDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const canCreate = can('KEGIATAN', 'create');
  const canUpdate = can('KEGIATAN', 'update');
  const canDelete = can('KEGIATAN', 'delete');
  const canViewAbsensi = can('ABSENSI', 'view');
  // Akun cabang otomatis memakai cabangnya sendiri; pusat/wilayah memilih cabang
  const isCabangScope = user?.dataScope === 'CABANG';

  const [wilayahId, setWilayahId] = useState('');
  const [cabangId, setCabangId] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<SesiFormState>(EMPTY_SESI);
  const [uploadingSesiId, setUploadingSesiId] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ['kegiatan-detail', id, wilayahId, cabangId],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (wilayahId) params.wilayahId = wilayahId;
      if (cabangId) params.cabangId = cabangId;
      const res = await api.get<{ data: KegiatanDetail }>(`/kegiatan/${id}`, {
        params,
      });
      return res.data.data;
    },
    enabled: Boolean(id),
  });

  const cabangOptionsQuery = useQuery({
    queryKey: ['cabang', 'sesi-form', wilayahId],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (wilayahId) params.wilayahId = wilayahId;
      const res = await api.get<{ data: CabangItem[] }>('/cabang', { params });
      return res.data.data;
    },
    enabled: canCreate && !isCabangScope,
  });

  const createSesiMutation = useMutation({
    mutationFn: async (payload: SesiFormState) => {
      const res = await api.post(`/kegiatan/${id}/sesi`, {
        ...(isCabangScope ? {} : { cabangId: payload.cabangId }),
        tanggal: payload.tanggal,
        lokasi: payload.lokasi.trim() || undefined,
        pemimpinMateri: payload.pemimpinMateri.trim() || undefined,
        catatan: payload.catatan.trim() || undefined,
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Sesi kegiatan berhasil ditambahkan.');
      setModalOpen(false);
      setForm(EMPTY_SESI);
      void queryClient.invalidateQueries({ queryKey: ['kegiatan-detail', id] });
    },
    onError: (err: unknown) => {
      toast.error(extractApiError(err, 'Gagal menambahkan sesi kegiatan.'));
    },
  });

  const deleteSesiMutation = useMutation({
    mutationFn: async (sesiId: string) => {
      await api.delete(`/kegiatan/${id}/sesi/${sesiId}`);
    },
    onSuccess: () => {
      toast.success('Sesi kegiatan berhasil dihapus.');
      void queryClient.invalidateQueries({ queryKey: ['kegiatan-detail', id] });
    },
    onError: (err: unknown) => {
      toast.error(extractApiError(err, 'Gagal menghapus sesi kegiatan.'));
    },
  });

  const handleUploadDok = async (
    sesiId: string,
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file || !id) return;
    setUploadingSesiId(sesiId);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await api.post(`/kegiatan/${id}/sesi/${sesiId}/dokumentasi`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success('Foto dokumentasi berhasil diunggah.');
      void queryClient.invalidateQueries({ queryKey: ['kegiatan-detail', id] });
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Gagal mengunggah foto dokumentasi.'));
    } finally {
      setUploadingSesiId(null);
      e.target.value = '';
    }
  };

  const openCreateSesi = () => {
    setForm({ ...EMPTY_SESI, cabangId });
    setModalOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createSesiMutation.mutate(form);
  };

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return <ErrorState onRetry={() => void detailQuery.refetch()} />;
  }

  const kegiatan = detailQuery.data;
  const inputClass =
    'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20';

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <Link
          to="/kegiatan"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Kegiatan Dakwah
        </Link>
      </div>

      <PageHeader
        title={kegiatan.nama}
        description={
          isCabangScope
            ? 'Program pusat · isi sesi pelaksanaan dan absensi cabang Anda.'
            : 'Program pusat · berlaku untuk semua cabang.'
        }
        actions={
          canCreate ? (
            <Button onClick={openCreateSesi}>
              <Plus className="h-4 w-4" />
              Tambah Sesi
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="success">{KATEGORI_LABELS[kegiatan.kategori]}</Badge>
        <Badge variant="info">
          Target:{' '}
          {kegiatan.targetGender
            ? GENDER_LABELS[kegiatan.targetGender]
            : 'Umum (Ikhwan & Akhwat)'}
        </Badge>
        <Badge variant="neutral">
          {kegiatan.isRutin ? 'Program Rutin' : 'Insidental'}
        </Badge>
      </div>

      {kegiatan.deskripsi && (
        <Card className="p-4 text-sm text-slate-600">{kegiatan.deskripsi}</Card>
      )}

      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Daftar Sesi Pelaksanaan ({kegiatan.sesi.length})
          </h2>
          {!isCabangScope && (
            <WilayahCabangFilter
              wilayahId={wilayahId}
              cabangId={cabangId}
              onWilayahChange={setWilayahId}
              onCabangChange={setCabangId}
            />
          )}
        </div>

        {kegiatan.sesi.length === 0 ? (
          <EmptyState
            title="Belum ada sesi pelaksanaan"
            description="Tambahkan sesi berdasarkan tanggal pelaksanaan untuk mulai mengisi absensi dan dokumentasi."
            action={
              canCreate ? (
                <Button size="sm" onClick={openCreateSesi}>
                  <Plus className="h-4 w-4" />
                  Buat Sesi Pertama
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-3">
            {kegiatan.sesi.map((sesi) => (
              <Card key={sesi.id} className="p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 tabular-nums">
                        <CalendarDays className="h-4 w-4 text-emerald-700" />
                        {formatDate(sesi.tanggal)}
                      </span>
                      <Badge variant="neutral" className="tabular-nums">
                        {sesi._count?.absensi ?? 0} tercatat absensi
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      {!isCabangScope && sesi.cabang && (
                        <span className="font-medium text-slate-700">
                          {sesi.cabang.nama}
                          {sesi.cabang.wilayah
                            ? ` · ${sesi.cabang.wilayah.nama}`
                            : ''}
                        </span>
                      )}
                      {sesi.lokasi && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" />
                          {sesi.lokasi}
                        </span>
                      )}
                      {sesi.pemimpinMateri && (
                        <span className="inline-flex items-center gap-1">
                          <UserCheck className="h-3.5 w-3.5" />
                          Pemimpin: {sesi.pemimpinMateri}
                        </span>
                      )}
                    </div>
                    {sesi.catatan && (
                      <p className="text-xs text-slate-600">{sesi.catatan}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canViewAbsensi && (
                      <Link
                        to={`/absensi/${sesi.id}`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-medium text-white hover:bg-emerald-800"
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" />
                        Buka Absensi
                      </Link>
                    )}

                    {canUpdate && (
                      <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                        <ImagePlus className="h-3.5 w-3.5 text-slate-500" />
                        {uploadingSesiId === sesi.id
                          ? 'Mengunggah...'
                          : 'Foto Dokumentasi'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="sr-only"
                          disabled={uploadingSesiId === sesi.id}
                          onChange={(e) => void handleUploadDok(sesi.id, e)}
                        />
                      </label>
                    )}

                    {canDelete && (
                      <button
                        type="button"
                        aria-label="Hapus sesi"
                        onClick={() => {
                          if (
                            window.confirm(
                              'Hapus sesi ini beserta seluruh data absensinya?',
                            )
                          ) {
                            deleteSesiMutation.mutate(sesi.id);
                          }
                        }}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {sesi.dokumentasiUrls.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    {sesi.dokumentasiUrls.map((url, idx) => (
                      <a
                        key={idx}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="block h-16 w-24 overflow-hidden rounded-md border border-slate-200 bg-slate-100"
                      >
                        <img
                          src={url}
                          alt={`Dokumentasi ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      </a>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={modalOpen && canCreate}
        title="Tambah Sesi Pelaksanaan"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {!isCabangScope && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Cabang Pelaksana <span className="text-red-500">*</span>
              </label>
              <select
                required
                value={form.cabangId}
                onChange={(e) =>
                  setForm((f) => ({ ...f, cabangId: e.target.value }))
                }
                className={inputClass}
              >
                <option value="">Pilih Cabang</option>
                {(cabangOptionsQuery.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nama} {c.wilayah ? `(${c.wilayah.nama})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Tanggal Pelaksanaan <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              required
              value={form.tanggal}
              onChange={(e) =>
                setForm((f) => ({ ...f, tanggal: e.target.value }))
              }
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Lokasi
            </label>
            <input
              type="text"
              value={form.lokasi}
              onChange={(e) =>
                setForm((f) => ({ ...f, lokasi: e.target.value }))
              }
              placeholder="Contoh: Masjid Al-Ikhlas Cabang"
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Pemimpin Zikir / Pemateri
            </label>
            <input
              type="text"
              value={form.pemimpinMateri}
              onChange={(e) =>
                setForm((f) => ({ ...f, pemimpinMateri: e.target.value }))
              }
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Catatan
            </label>
            <textarea
              rows={2}
              value={form.catatan}
              onChange={(e) =>
                setForm((f) => ({ ...f, catatan: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" isLoading={createSesiMutation.isPending}>
              Simpan Sesi
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
