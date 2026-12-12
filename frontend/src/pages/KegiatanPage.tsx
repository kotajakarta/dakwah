import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  CalendarDays,
  ChevronRight,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  extractApiError,
  GENDER_LABELS,
  KATEGORI_LABELS,
} from '../lib/format';
import type {
  CabangItem,
  Gender,
  KategoriKegiatan,
  KegiatanItem,
} from '../types/api';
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

interface KegiatanFormState {
  cabangId: string;
  nama: string;
  kategori: KategoriKegiatan;
  deskripsi: string;
  targetGender: '' | Gender;
  isRutin: boolean;
}

const EMPTY_FORM: KegiatanFormState = {
  cabangId: '',
  nama: '',
  kategori: 'PEMBACAAN_ZIKIR',
  deskripsi: '',
  targetGender: '',
  isRutin: true,
};

export function KegiatanPage() {
  const { user, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canEdit =
    can('KEGIATAN', 'create') ||
    can('KEGIATAN', 'update') ||
    can('KEGIATAN', 'delete');

  const [wilayahId, setWilayahId] = useState('');
  const [cabangId, setCabangId] = useState('');
  const [kategori, setKategori] = useState<'' | KategoriKegiatan>('');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<KegiatanItem | null>(null);
  const [form, setForm] = useState<KegiatanFormState>(EMPTY_FORM);

  const cabangListQuery = useQuery({
    queryKey: ['cabang', 'all-for-form'],
    queryFn: async () => {
      const res = await api.get<{ data: CabangItem[] }>('/cabang');
      return res.data.data;
    },
    enabled: canEdit,
  });

  const kegiatanQuery = useQuery({
    queryKey: ['kegiatan', wilayahId, cabangId, kategori, search],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (wilayahId) params.wilayahId = wilayahId;
      if (cabangId) params.cabangId = cabangId;
      if (kategori) params.kategori = kategori;
      if (search.trim()) params.search = search.trim();
      const res = await api.get<{ data: KegiatanItem[] }>('/kegiatan', {
        params,
      });
      return res.data.data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: KegiatanFormState) => {
      const body = {
        cabangId: payload.cabangId,
        nama: payload.nama.trim(),
        kategori: payload.kategori,
        deskripsi: payload.deskripsi.trim() || undefined,
        targetGender: payload.targetGender || null,
        isRutin: payload.isRutin,
      };
      if (editing) {
        const res = await api.patch<{ data: KegiatanItem }>(
          `/kegiatan/${editing.id}`,
          body,
        );
        return res.data.data;
      }
      const res = await api.post<{ data: KegiatanItem }>('/kegiatan', body);
      return res.data.data;
    },
    onSuccess: () => {
      toast.success(
        editing
          ? 'Kegiatan berhasil diperbarui.'
          : 'Program kegiatan baru berhasil dibuat.',
      );
      setModalOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['kegiatan'] });
    },
    onError: (err: unknown) => {
      toast.error(extractApiError(err, 'Gagal menyimpan kegiatan.'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/kegiatan/${id}`);
    },
    onSuccess: () => {
      toast.success('Kegiatan berhasil dihapus.');
      void queryClient.invalidateQueries({ queryKey: ['kegiatan'] });
    },
    onError: (err: unknown) => {
      toast.error(extractApiError(err, 'Gagal menghapus kegiatan.'));
    },
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      cabangId:
        user?.cabangId ?? cabangId ?? cabangListQuery.data?.[0]?.id ?? '',
    });
    setModalOpen(true);
  };

  const openEdit = (item: KegiatanItem) => {
    setEditing(item);
    setForm({
      cabangId: item.cabangId,
      nama: item.nama,
      kategori: item.kategori,
      deskripsi: item.deskripsi ?? '',
      targetGender: item.targetGender ?? '',
      isRutin: item.isRutin,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveMutation.mutate(form);
  };

  const list = kegiatanQuery.data ?? [];
  const inputClass =
    'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kegiatan Dakwah"
        description="Kelola program dakwah (zikir, kajian rutin, dauroh, bakti sosial) beserta sesi pelaksanaannya."
        actions={
          canEdit ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Tambah Kegiatan
            </Button>
          ) : undefined
        }
      />

      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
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
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            >
              <option value="">Semua Kategori</option>
              {(Object.keys(KATEGORI_LABELS) as KategoriKegiatan[]).map((k) => (
                <option key={k} value={k}>
                  {KATEGORI_LABELS[k]}
                </option>
              ))}
            </select>
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari program dakwah..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>
        </div>
      </Card>

      {kegiatanQuery.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="p-4">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="mt-2 h-4 w-28" />
              <Skeleton className="mt-4 h-8 w-full" />
            </Card>
          ))}
        </div>
      ) : kegiatanQuery.isError ? (
        <ErrorState onRetry={() => void kegiatanQuery.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState
          title="Belum ada kegiatan dakwah"
          description="Buat program kegiatan dakwah pertama untuk mulai menjadwalkan sesi dan mencatat absensi."
          action={
            canEdit ? (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Tambah Kegiatan
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((item) => (
            <Card key={item.id} className="flex flex-col justify-between p-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Badge variant="success">
                    {KATEGORI_LABELS[item.kategori]}
                  </Badge>
                  <Badge
                    variant={
                      item.targetGender === 'IKHWAN'
                        ? 'info'
                        : item.targetGender === 'AKHWAT'
                          ? 'warning'
                          : 'neutral'
                    }
                  >
                    {item.targetGender
                      ? GENDER_LABELS[item.targetGender]
                      : 'Umum'}
                  </Badge>
                </div>

                <h3 className="mt-3 text-base font-semibold text-slate-900">
                  {item.nama}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {item.cabang.nama}
                  {item.cabang.wilayah ? ` · ${item.cabang.wilayah.nama}` : ''}
                </p>

                {item.deskripsi && (
                  <p className="mt-2 line-clamp-2 text-xs text-slate-600">
                    {item.deskripsi}
                  </p>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 tabular-nums">
                  <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                  {item._count?.sesi ?? 0} Sesi
                </span>

                <div className="flex items-center gap-1">
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        aria-label="Edit kegiatan"
                        onClick={() => openEdit(item)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Hapus kegiatan"
                        onClick={() => {
                          if (
                            window.confirm(
                              `Hapus kegiatan "${item.nama}" beserta seluruh sesinya?`,
                            )
                          ) {
                            deleteMutation.mutate(item.id);
                          }
                        }}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  <Link
                    to={`/kegiatan/${item.id}`}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Kelola Sesi
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit Kegiatan Dakwah' : 'Tambah Kegiatan Dakwah'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Cabang <span className="text-red-500">*</span>
            </label>
            <select
              required
              value={form.cabangId}
              disabled={user?.role === 'ADMIN_CABANG'}
              onChange={(e) =>
                setForm((f) => ({ ...f, cabangId: e.target.value }))
              }
              className={inputClass}
            >
              <option value="">Pilih Cabang</option>
              {(cabangListQuery.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nama} {c.wilayah ? `(${c.wilayah.nama})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Nama Program Kegiatan <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={form.nama}
              onChange={(e) => setForm((f) => ({ ...f, nama: e.target.value }))}
              placeholder="Contoh: Pembacaan Zikir Pekan Pertama"
              className={inputClass}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Kategori <span className="text-red-500">*</span>
              </label>
              <select
                required
                value={form.kategori}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    kategori: e.target.value as KategoriKegiatan,
                  }))
                }
                className={inputClass}
              >
                {(Object.keys(KATEGORI_LABELS) as KategoriKegiatan[]).map(
                  (k) => (
                    <option key={k} value={k}>
                      {KATEGORI_LABELS[k]}
                    </option>
                  ),
                )}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Target Peserta
              </label>
              <select
                value={form.targetGender}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    targetGender: e.target.value as '' | Gender,
                  }))
                }
                className={inputClass}
              >
                <option value="">Umum (Ikhwan & Akhwat)</option>
                <option value="IKHWAN">Khusus Ikhwan</option>
                <option value="AKHWAT">Khusus Akhwat</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Deskripsi
            </label>
            <textarea
              rows={3}
              value={form.deskripsi}
              onChange={(e) =>
                setForm((f) => ({ ...f, deskripsi: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={form.isRutin}
              onChange={(e) =>
                setForm((f) => ({ ...f, isRutin: e.target.checked }))
              }
              className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
            />
            Program Rutin Berkala
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" isLoading={saveMutation.isPending}>
              Simpan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
