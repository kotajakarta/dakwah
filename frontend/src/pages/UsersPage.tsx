import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, Users, ShieldCheck, Upload } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  DATA_SCOPE_LABELS,
  extractApiError,
  ROLE_LABELS,
} from '../lib/format';
import type {
  AccessScopeItem,
  CabangItem,
  UserItem,
  WilayahItem,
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
import { ScopeMatrixTab } from '../components/users/ScopeMatrixTab';
import { ImportUsersModal } from '../components/users/ImportUsersModal';

type UsersTab = 'users' | 'scopes';

interface UserFormState {
  email: string;
  password: string;
  nama: string;
  scopeId: string;
  wilayahId: string;
  cabangId: string;
  isActive: boolean;
}

const EMPTY_FORM: UserFormState = {
  email: '',
  password: '',
  nama: '',
  scopeId: '',
  wilayahId: '',
  cabangId: '',
  isActive: true,
};

export function UsersPage() {
  const { user: currentUser, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const canCreateUser = can('USERS', 'create');
  const canUpdateUser = can('USERS', 'update');
  const canDeleteUser = can('USERS', 'delete');

  const [activeTab, setActiveTab] = useState<UsersTab>('scopes');
  const [modalOpen, setModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserItem | null>(null);
  const [form, setForm] = useState<UserFormState>(EMPTY_FORM);

  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: async () => {
      const res = await api.get<{ data: UserItem[] }>('/users');
      return res.data.data;
    },
  });

  const scopesQuery = useQuery({
    queryKey: ['scopes'],
    queryFn: async () => {
      const res = await api.get<{ data: AccessScopeItem[] }>('/scopes');
      return res.data.data;
    },
  });

  const wilayahQuery = useQuery({
    queryKey: ['wilayah'],
    queryFn: async () => {
      const res = await api.get<{ data: WilayahItem[] }>('/wilayah');
      return res.data.data;
    },
  });

  const scopes = scopesQuery.data ?? [];
  const selectedScope = useMemo(
    () => scopes.find((s) => s.id === form.scopeId) ?? null,
    [scopes, form.scopeId],
  );

  // Multidropdown berjenjang Wilayah -> Cabang: hanya muat cabang saat Wilayah sudah dipilih
  const cabangQuery = useQuery({
    queryKey: ['cabang-by-wilayah', form.wilayahId],
    queryFn: async () => {
      const res = await api.get<{ data: CabangItem[] }>('/cabang', {
        params: { wilayahId: form.wilayahId },
      });
      return res.data.data;
    },
    enabled: Boolean(form.wilayahId),
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: UserFormState) => {
      const scope = scopes.find((s) => s.id === payload.scopeId);
      if (!scope) {
        throw new Error('Scope hak akses wajib dipilih.');
      }

      const needsWilayah =
        scope.dataScope === 'WILAYAH' || scope.dataScope === 'CABANG';
      const needsCabang = scope.dataScope === 'CABANG';

      if (editing) {
        const body: Record<string, unknown> = {
          nama: payload.nama.trim(),
          scopeId: payload.scopeId,
          wilayahId: needsWilayah ? payload.wilayahId || null : null,
          cabangId: needsCabang ? payload.cabangId || null : null,
          isActive: payload.isActive,
        };
        if (payload.password.trim()) {
          body.password = payload.password;
        }
        const res = await api.patch(`/users/${editing.id}`, body);
        return res.data;
      }

      const res = await api.post('/users', {
        email: payload.email.trim(),
        password: payload.password,
        nama: payload.nama.trim(),
        scopeId: payload.scopeId,
        wilayahId: needsWilayah ? payload.wilayahId || undefined : undefined,
        cabangId: needsCabang ? payload.cabangId || undefined : undefined,
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success(
        editing ? 'User berhasil diperbarui.' : 'User baru berhasil dibuat.',
      );
      setModalOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['scopes'] });
    },
    onError: (err: unknown) => {
      toast.error(extractApiError(err, 'Gagal menyimpan user.'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/users/${id}`);
    },
    onSuccess: () => {
      toast.success('User berhasil dihapus.');
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['scopes'] });
    },
    onError: (err: unknown) => {
      toast.error(extractApiError(err, 'Gagal menghapus user.'));
    },
  });

  const isWilayahLocked =
    currentUser?.dataScope === 'WILAYAH' ||
    currentUser?.dataScope === 'CABANG';

  const openCreate = () => {
    setEditing(null);
    const defaultScope =
      scopes.find((s) => s.kode === 'PETUGAS_ABSENSI') ?? scopes[0];
    setForm({
      ...EMPTY_FORM,
      scopeId: defaultScope?.id ?? '',
      wilayahId: currentUser?.wilayahId ?? '',
      cabangId:
        currentUser?.dataScope === 'CABANG'
          ? (currentUser.cabangId ?? '')
          : '',
    });
    setModalOpen(true);
  };

  const openEdit = (item: UserItem) => {
    setEditing(item);
    setForm({
      email: item.email,
      password: '',
      nama: item.nama,
      scopeId: item.scopeId ?? item.scope?.id ?? '',
      wilayahId: item.wilayahId ?? item.cabang?.wilayahId ?? '',
      cabangId: item.cabangId ?? '',
      isActive: item.isActive,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveMutation.mutate(form);
  };

  const list = usersQuery.data ?? [];
  const inputClass =
    'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-50 disabled:text-slate-500';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hak Akses"
        description="Atur matriks hak akses per modul untuk setiap scope / role SSO, serta kelola akun pengguna."
        actions={
          activeTab === 'users' && canCreateUser ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                onClick={() => setImportModalOpen(true)}
              >
                <Upload className="h-4 w-4" />
                Import Excel
              </Button>
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Tambah User
              </Button>
            </div>
          ) : undefined
        }
      />

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('scopes')}
          className={`inline-flex items-center gap-2 border-b-2 px-3 pb-2.5 text-sm font-semibold transition-colors ${
            activeTab === 'scopes'
              ? 'border-emerald-700 text-emerald-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          Scope & Matriks Hak Akses ({scopes.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`inline-flex items-center gap-2 border-b-2 px-3 pb-2.5 text-sm font-semibold transition-colors ${
            activeTab === 'users'
              ? 'border-emerald-700 text-emerald-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="h-4 w-4" />
          Daftar User ({list.length})
        </button>
      </div>

      {activeTab === 'scopes' ? (
        <ScopeMatrixTab scopes={scopes} isLoading={scopesQuery.isLoading} />
      ) : (
        <Card className="overflow-hidden">
          {usersQuery.isLoading ? (
            <div className="space-y-3 p-5">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : usersQuery.isError ? (
            <div className="p-5">
              <ErrorState onRetry={() => void usersQuery.refetch()} />
            </div>
          ) : list.length === 0 ? (
            <div className="p-6">
              <EmptyState title="Belum ada user" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-5 py-2.5">Nama / Email</th>
                    <th className="px-4 py-2.5">Scope Hak Akses</th>
                    <th className="px-4 py-2.5">Cakupan Wilayah → Cabang</th>
                    <th className="px-4 py-2.5">Status</th>
                    {(canUpdateUser || canDeleteUser) && (
                      <th className="px-5 py-2.5 text-right">Aksi</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {list.map((item) => {
                    const ds = item.scope?.dataScope;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3">
                          <p className="font-medium text-slate-900">
                            {item.nama}
                          </p>
                          <p className="text-xs text-slate-500">{item.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="info">
                              {item.scope?.nama ?? ROLE_LABELS[item.role]}
                            </Badge>
                            {ds && (
                              <span className="text-[11px] text-slate-500">
                                ({ds})
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {ds === 'ALL' || item.role === 'SUPER_ADMIN' ? (
                            <span className="text-slate-500">
                              Seluruh Wilayah & Cabang
                            </span>
                          ) : item.cabang ? (
                            <span>
                              {item.wilayah?.nama ? `${item.wilayah.nama} → ` : ''}
                              <strong className="font-medium text-slate-800">
                                {item.cabang.nama}
                              </strong>
                            </span>
                          ) : (
                            item.wilayah?.nama ?? '-'
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={item.isActive ? 'success' : 'neutral'}
                          >
                            {item.isActive ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                        {(canUpdateUser || canDeleteUser) && (
                          <td className="whitespace-nowrap px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              {canUpdateUser && (
                                <button
                                  type="button"
                                  aria-label="Edit user"
                                  onClick={() => openEdit(item)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                              )}
                              {canDeleteUser && item.id !== currentUser?.id && (
                                <button
                                  type="button"
                                  aria-label="Hapus user"
                                  onClick={() => {
                                    if (
                                      window.confirm(
                                        `Hapus user "${item.nama}"?`,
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Modal Tambah / Edit User */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit User' : 'Tambah User Baru'}
        description="Pilih scope terlebih dahulu untuk menentukan cakupan wilayah/cabang yang dibutuhkan."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Nama Lengkap <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={form.nama}
              onChange={(e) => setForm((f) => ({ ...f, nama: e.target.value }))}
              className={inputClass}
            />
          </div>

          {!editing && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Email <span className="text-red-500">*</span>
              </label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) =>
                  setForm((f) => ({ ...f, email: e.target.value }))
                }
                className={inputClass}
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Password {editing ? '(kosongkan jika tidak diubah)' : '*'}
            </label>
            <input
              type="password"
              required={!editing}
              minLength={8}
              value={form.password}
              onChange={(e) =>
                setForm((f) => ({ ...f, password: e.target.value }))
              }
              placeholder="Minimal 8 karakter"
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Scope Hak Akses <span className="text-red-500">*</span>
            </label>
            <select
              required
              value={form.scopeId}
              onChange={(e) => {
                const nextScopeId = e.target.value;
                const nextScope = scopes.find((s) => s.id === nextScopeId);
                setForm((f) => ({
                  ...f,
                  scopeId: nextScopeId,
                  wilayahId:
                    nextScope?.dataScope === 'ALL'
                      ? ''
                      : isWilayahLocked
                        ? (currentUser?.wilayahId ?? '')
                        : f.wilayahId,
                  cabangId:
                    nextScope?.dataScope === 'CABANG'
                      ? currentUser?.dataScope === 'CABANG'
                        ? (currentUser.cabangId ?? '')
                        : f.cabangId
                      : '',
                }));
              }}
              className={inputClass}
            >
              <option value="">Pilih Scope</option>
              {scopes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nama} — {DATA_SCOPE_LABELS[s.dataScope]}
                </option>
              ))}
            </select>
          </div>

          {/* Panel Cakupan Wilayah -> Cabang yang Jelas */}
          {selectedScope && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-800">
                  Penugasan Cakupan Data
                </p>
                <Badge variant="info">
                  {DATA_SCOPE_LABELS[selectedScope.dataScope]}
                </Badge>
              </div>

              {selectedScope.dataScope === 'ALL' && (
                <p className="text-xs text-slate-600">
                  User dengan scope ini dapat mengakses seluruh Wilayah dan Cabang tanpa perlu penugasan spesifik.
                </p>
              )}

              {(selectedScope.dataScope === 'WILAYAH' ||
                selectedScope.dataScope === 'CABANG') && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    1. Pilih Wilayah <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    disabled={isWilayahLocked}
                    value={form.wilayahId}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        wilayahId: e.target.value,
                        cabangId: '',
                      }))
                    }
                    className={inputClass}
                  >
                    <option value="">-- Pilih Wilayah --</option>
                    {(wilayahQuery.data ?? []).map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.nama}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {selectedScope.dataScope === 'CABANG' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    2. Pilih Cabang <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    disabled={
                      !form.wilayahId ||
                      cabangQuery.isLoading ||
                      currentUser?.dataScope === 'CABANG'
                    }
                    value={form.cabangId}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, cabangId: e.target.value }))
                    }
                    className={inputClass}
                  >
                    <option value="">
                      {!form.wilayahId
                        ? '-- Pilih Wilayah terlebih dahulu --'
                        : cabangQuery.isLoading
                          ? 'Memuat daftar cabang...'
                          : '-- Pilih Cabang --'}
                    </option>
                    {(cabangQuery.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nama}
                      </option>
                    ))}
                  </select>
                  {form.wilayahId &&
                    !cabangQuery.isLoading &&
                    (cabangQuery.data?.length ?? 0) === 0 && (
                      <p className="mt-1 text-[11px] text-amber-700">
                        Belum ada cabang pada wilayah ini. Jalankan sinkronisasi di menu Wilayah & Cabang.
                      </p>
                    )}
                </div>
              )}
            </div>
          )}

          {editing && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) =>
                  setForm((f) => ({ ...f, isActive: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              Akun Aktif
            </label>
          )}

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

      <ImportUsersModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
      />
    </div>
  );
}
