import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Camera,
  User as UserIcon,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  extractApiError,
  formatNumber,
  GENDER_LABELS,
  STATUS_NIKAH_LABELS,
  STATUS_PASANGAN_LABELS,
  STATUS_TEKAMUL_LABELS,
  STATUS_ZIKIR_LABELS,
} from '../lib/format';
import type {
  AnggotaItem,
  CabangItem,
  Gender,
  PaginationMeta,
  StatusNikah,
  StatusPasangan,
  StatusTekamul,
  StatusZikir,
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

interface AnggotaFormState {
  cabangId: string;
  nomorInduk: string;
  namaLengkap: string;
  gender: Gender;
  noHp: string;
  alamat: string;
  tanggalLahir: string;
  statusTekamul: StatusTekamul;
  statusZikir: StatusZikir;
  statusNikah: StatusNikah;
  namaPasangan: string;
  statusPasangan: '' | StatusPasangan;
  isActive: boolean;
}

const EMPTY_FORM: AnggotaFormState = {
  cabangId: '',
  nomorInduk: '',
  namaLengkap: '',
  gender: 'IKHWAN',
  noHp: '',
  alamat: '',
  tanggalLahir: '',
  statusTekamul: 'TIDAK_TEKAMUL',
  statusZikir: 'BELUM_KEDUANYA',
  statusNikah: 'BELUM_MENIKAH',
  namaPasangan: '',
  statusPasangan: '',
  isActive: true,
};

export function AnggotaPage() {
  const { user, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canCreate = can('ANGGOTA', 'create');
  const canUpdate = can('ANGGOTA', 'update');
  const canDelete = can('ANGGOTA', 'delete');
  const canEdit = canCreate || canUpdate || canDelete;

  const [wilayahId, setWilayahId] = useState('');
  const [cabangId, setCabangId] = useState('');
  const [genderFilter, setGenderFilter] = useState<'' | Gender>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AnggotaItem | null>(null);
  const [form, setForm] = useState<AnggotaFormState>(EMPTY_FORM);
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const cabangListQuery = useQuery({
    queryKey: ['cabang', 'all-for-form'],
    queryFn: async () => {
      const res = await api.get<{ data: CabangItem[] }>('/cabang');
      return res.data.data;
    },
    enabled: canEdit,
  });

  const anggotaQuery = useQuery({
    queryKey: ['anggota', wilayahId, cabangId, genderFilter, search, page],
    queryFn: async () => {
      const params: Record<string, string | number> = { page, limit: 20 };
      if (wilayahId) params.wilayahId = wilayahId;
      if (cabangId) params.cabangId = cabangId;
      if (genderFilter) params.gender = genderFilter;
      if (search.trim()) params.search = search.trim();
      const res = await api.get<{
        data: AnggotaItem[];
        meta: PaginationMeta;
      }>('/anggota', { params });
      return res.data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: AnggotaFormState) => {
      const isAkhwatMenikah =
        payload.gender === 'AKHWAT' && payload.statusNikah === 'SUDAH_MENIKAH';

      const body = {
        cabangId: payload.cabangId,
        nomorInduk: payload.nomorInduk.trim() || undefined,
        namaLengkap: payload.namaLengkap.trim(),
        gender: payload.gender,
        noHp: payload.noHp.trim() || undefined,
        alamat: payload.alamat.trim() || undefined,
        tanggalLahir: payload.tanggalLahir || undefined,
        statusTekamul: payload.statusTekamul,
        statusZikir: payload.statusZikir,
        statusNikah: payload.statusNikah,
        namaPasangan: isAkhwatMenikah
          ? payload.namaPasangan.trim() || null
          : null,
        statusPasangan: isAkhwatMenikah
          ? payload.statusPasangan || null
          : null,
        isActive: payload.isActive,
      };
      if (editing) {
        const res = await api.patch<{ data: AnggotaItem }>(
          `/anggota/${editing.id}`,
          body,
        );
        return res.data.data;
      }
      const res = await api.post<{ data: AnggotaItem }>('/anggota', body);
      return res.data.data;
    },
    onSuccess: () => {
      toast.success(
        editing
          ? 'Data anggota berhasil diperbarui.'
          : 'Anggota baru berhasil ditambahkan.',
      );
      setModalOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['anggota'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: unknown) => {
      toast.error(extractApiError(err, 'Gagal menyimpan data anggota.'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/anggota/${id}`);
    },
    onSuccess: () => {
      toast.success('Anggota berhasil dihapus.');
      void queryClient.invalidateQueries({ queryKey: ['anggota'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: unknown) => {
      toast.error(extractApiError(err, 'Gagal menghapus anggota.'));
    },
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      cabangId:
        user?.cabangId ?? cabangId ?? cabangListQuery.data?.[0]?.id ?? '',
      gender: genderFilter || 'IKHWAN',
    });
    setModalOpen(true);
  };

  const openEdit = (item: AnggotaItem) => {
    setEditing(item);
    setForm({
      cabangId: item.cabangId,
      nomorInduk: item.nomorInduk ?? '',
      namaLengkap: item.namaLengkap,
      gender: item.gender,
      noHp: item.noHp ?? '',
      alamat: item.alamat ?? '',
      tanggalLahir: item.tanggalLahir ? item.tanggalLahir.slice(0, 10) : '',
      statusTekamul: item.statusTekamul ?? 'TIDAK_TEKAMUL',
      statusZikir: item.statusZikir ?? 'BELUM_KEDUANYA',
      statusNikah: item.statusNikah ?? 'BELUM_MENIKAH',
      namaPasangan: item.namaPasangan ?? '',
      statusPasangan: item.statusPasangan ?? '',
      isActive: item.isActive,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveMutation.mutate(form);
  };

  const handlePhotoUpload = async (
    anggotaId: string,
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingId(anggotaId);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await api.post(`/anggota/${anggotaId}/foto`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success('Foto profil berhasil diunggah.');
      void queryClient.invalidateQueries({ queryKey: ['anggota'] });
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Gagal mengunggah foto profil.'));
    } finally {
      setUploadingId(null);
      e.target.value = '';
    }
  };

  const rows = anggotaQuery.data?.data ?? [];
  const meta = anggotaQuery.data?.meta;
  const showPasanganFields =
    form.gender === 'AKHWAT' && form.statusNikah === 'SUDAH_MENIKAH';

  const inputClass =
    'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-50 disabled:text-slate-500';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daftar Ikhwan & Akhwat"
        description="Kelola data anggota dakwah per cabang beserta status tekamul, zikir, nikah, dan foto profil."
        actions={
          canCreate ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Tambah Anggota
            </Button>
          ) : undefined
        }
      />

      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {(
                [
                  { value: '', label: 'Semua' },
                  { value: 'IKHWAN', label: 'Ikhwan' },
                  { value: 'AKHWAT', label: 'Akhwat' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => {
                    setGenderFilter(tab.value);
                    setPage(1);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    genderFilter === tab.value
                      ? 'bg-white text-emerald-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <WilayahCabangFilter
              wilayahId={wilayahId}
              cabangId={cabangId}
              onWilayahChange={(v) => {
                setWilayahId(v);
                setPage(1);
              }}
              onCabangChange={(v) => {
                setCabangId(v);
                setPage(1);
              }}
            />
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nama / nomor induk..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {anggotaQuery.isLoading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : anggotaQuery.isError ? (
          <div className="p-5">
            <ErrorState onRetry={() => void anggotaQuery.refetch()} />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="Belum ada data anggota"
              description={
                search || genderFilter || wilayahId || cabangId
                  ? 'Tidak ada anggota yang cocok dengan filter saat ini.'
                  : 'Mulai dengan menambahkan data Ikhwan atau Akhwat pertama.'
              }
              action={
                canCreate ? (
                  <Button size="sm" onClick={openCreate}>
                    <Plus className="h-4 w-4" />
                    Tambah Anggota
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-2.5">Anggota</th>
                    <th className="px-4 py-2.5">Gender</th>
                    <th className="px-4 py-2.5">Cabang / Wilayah</th>
                    <th className="px-4 py-2.5">Tekamul & Zikir</th>
                    <th className="px-4 py-2.5">Status Nikah</th>
                    <th className="px-4 py-2.5">Status</th>
                    {(canUpdate || canDelete) && (
                      <th className="px-5 py-2.5 text-right">Aksi</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full border border-slate-200 bg-slate-100">
                            {item.fotoUrl ? (
                              <img
                                src={item.fotoUrl}
                                alt={item.namaLengkap}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-slate-400">
                                <UserIcon className="h-4 w-4" />
                              </div>
                            )}
                          </div>
                          <div>
                            <p className="font-medium text-slate-900">
                              {item.namaLengkap}
                            </p>
                            <p className="text-xs text-slate-500 tabular-nums">
                              {item.nomorInduk || 'Tanpa No. Induk'}
                              {item.noHp ? ` · ${item.noHp}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            item.gender === 'IKHWAN' ? 'info' : 'warning'
                          }
                        >
                          {GENDER_LABELS[item.gender]}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-slate-800">{item.cabang.nama}</p>
                        <p className="text-xs text-slate-500">
                          {item.cabang.wilayah?.nama ?? '-'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          <Badge
                            variant={
                              item.statusTekamul === 'LULUS_TEKAMUL'
                                ? 'success'
                                : 'neutral'
                            }
                          >
                            {STATUS_TEKAMUL_LABELS[item.statusTekamul]}
                          </Badge>
                          <Badge
                            variant={
                              item.statusZikir === 'BELUM_KEDUANYA'
                                ? 'neutral'
                                : 'info'
                            }
                          >
                            {STATUS_ZIKIR_LABELS[item.statusZikir]}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-slate-700">
                          {STATUS_NIKAH_LABELS[item.statusNikah]}
                        </p>
                        {item.gender === 'AKHWAT' &&
                          item.statusNikah === 'SUDAH_MENIKAH' &&
                          (item.namaPasangan || item.statusPasangan) && (
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {item.namaPasangan || '-'}
                              {item.statusPasangan
                                ? ` (${STATUS_PASANGAN_LABELS[item.statusPasangan]})`
                                : ''}
                            </p>
                          )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={item.isActive ? 'success' : 'neutral'}>
                          {item.isActive ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </td>
                      {(canUpdate || canDelete) && (
                        <td className="whitespace-nowrap px-5 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {canUpdate && (
                              <>
                                <label
                                  title="Unggah foto profil"
                                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-emerald-700"
                                >
                                  <Camera
                                    className={`h-4 w-4 ${uploadingId === item.id ? 'animate-pulse text-emerald-600' : ''}`}
                                  />
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    className="sr-only"
                                    disabled={uploadingId === item.id}
                                    onChange={(e) =>
                                      void handlePhotoUpload(item.id, e)
                                    }
                                  />
                                </label>
                                <button
                                  type="button"
                                  aria-label="Edit anggota"
                                  onClick={() => openEdit(item)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                              </>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                aria-label="Hapus anggota"
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      `Hapus anggota "${item.namaLengkap}"?`,
                                    )
                                  ) {
                                    deleteMutation.mutate(item.id);
                                  }
                                }}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {meta && meta.totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600">
                <span className="tabular-nums">
                  Menampilkan halaman {meta.page} dari {meta.totalPages} (
                  {formatNumber(meta.total)} anggota)
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Sebelumnya
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page >= meta.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Berikutnya
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      <Modal
        open={modalOpen}
        title={editing ? 'Edit Anggota' : 'Tambah Anggota Baru'}
        description="Lengkapi biodata dan status keanggotaan Ikhwan / Akhwat pada cabang terkait."
        onClose={() => setModalOpen(false)}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Cabang <span className="text-red-500">*</span>
              </label>
              <select
                required
                value={form.cabangId}
                disabled={user?.dataScope === 'CABANG'}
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

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Nama Lengkap <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.namaLengkap}
                onChange={(e) =>
                  setForm((f) => ({ ...f, namaLengkap: e.target.value }))
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Gender <span className="text-red-500">*</span>
              </label>
              <select
                required
                value={form.gender}
                onChange={(e) => {
                  const nextGender = e.target.value as Gender;
                  setForm((f) => ({
                    ...f,
                    gender: nextGender,
                    ...(nextGender !== 'AKHWAT'
                      ? { namaPasangan: '', statusPasangan: '' }
                      : {}),
                  }));
                }}
                className={inputClass}
              >
                <option value="IKHWAN">Ikhwan (Laki-laki)</option>
                <option value="AKHWAT">Akhwat (Perempuan)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Nomor Induk
              </label>
              <input
                type="text"
                value={form.nomorInduk}
                onChange={(e) =>
                  setForm((f) => ({ ...f, nomorInduk: e.target.value }))
                }
                placeholder="Opsional (unik)"
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Status Tekamul <span className="text-red-500">*</span>
              </label>
              <select
                required
                value={form.statusTekamul}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    statusTekamul: e.target.value as StatusTekamul,
                  }))
                }
                className={inputClass}
              >
                <option value="LULUS_TEKAMUL">Lulus Tekamul</option>
                <option value="TIDAK_TEKAMUL">Tidak Tekamul</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Status Zikir <span className="text-red-500">*</span>
              </label>
              <select
                required
                value={form.statusZikir}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    statusZikir: e.target.value as StatusZikir,
                  }))
                }
                className={inputClass}
              >
                <option value="RABITALI">Rabitali</option>
                <option value="TESBIHLI">Tesbihli</option>
                <option value="BELUM_KEDUANYA">Belum Keduanya</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Status Nikah <span className="text-red-500">*</span>
              </label>
              <select
                required
                value={form.statusNikah}
                onChange={(e) => {
                  const nextNikah = e.target.value as StatusNikah;
                  setForm((f) => ({
                    ...f,
                    statusNikah: nextNikah,
                    ...(nextNikah !== 'SUDAH_MENIKAH'
                      ? { namaPasangan: '', statusPasangan: '' }
                      : {}),
                  }));
                }}
                className={inputClass}
              >
                <option value="BELUM_MENIKAH">Belum Menikah</option>
                <option value="SUDAH_MENIKAH">Sudah Menikah</option>
              </select>
            </div>

            {showPasanganFields && (
              <div className="grid gap-4 rounded-lg border border-amber-200 bg-amber-50/50 p-3.5 sm:col-span-2 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <p className="text-xs font-semibold text-amber-900">
                    Informasi Pasangan (Akhwat — Sudah Menikah)
                  </p>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Nama Pasangan <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.namaPasangan}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, namaPasangan: e.target.value }))
                    }
                    placeholder="Masukkan nama pasangan"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Status Pasangan <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    value={form.statusPasangan}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        statusPasangan: e.target.value as '' | StatusPasangan,
                      }))
                    }
                    className={inputClass}
                  >
                    <option value="">-- Pilih Status Pasangan --</option>
                    <option value="HOCA_EFENDI">Hoca Efendi</option>
                    <option value="LAINNYA">Lainnya</option>
                  </select>
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                No. HP / WhatsApp
              </label>
              <input
                type="text"
                value={form.noHp}
                onChange={(e) =>
                  setForm((f) => ({ ...f, noHp: e.target.value }))
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tanggal Lahir
              </label>
              <input
                type="date"
                value={form.tanggalLahir}
                onChange={(e) =>
                  setForm((f) => ({ ...f, tanggalLahir: e.target.value }))
                }
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Alamat
              </label>
              <textarea
                rows={2}
                value={form.alamat}
                onChange={(e) =>
                  setForm((f) => ({ ...f, alamat: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            {editing && (
              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, isActive: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  Anggota Aktif
                </label>
              </div>
            )}
          </div>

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
