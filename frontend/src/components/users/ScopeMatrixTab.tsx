import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CheckSquare,
  Pencil,
  Plus,
  Save,
  Shield,
  Square,
  Trash2,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  APP_MODULES_ORDERED,
  DATA_SCOPE_LABELS,
  extractApiError,
} from '../../lib/format';
import type {
  AccessScopeItem,
  AppModuleKey,
  DataScope,
  ScopePermissionItem,
} from '../../types/api';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  Skeleton,
} from '../ui/Primitives';

interface ScopeFormState {
  kode: string;
  nama: string;
  deskripsi: string;
  dataScope: DataScope;
}

const EMPTY_SCOPE_FORM: ScopeFormState = {
  kode: '',
  nama: '',
  deskripsi: '',
  dataScope: 'CABANG',
};

type MatrixMap = Record<AppModuleKey, ScopePermissionItem>;

function toMatrixMap(items: ScopePermissionItem[]): MatrixMap {
  const byMod = new Map(items.map((p) => [p.module, p]));
  const result = {} as MatrixMap;
  for (const mod of APP_MODULES_ORDERED) {
    const found = byMod.get(mod.key);
    result[mod.key] = found
      ? { ...found }
      : {
          module: mod.key,
          canView: false,
          canCreate: false,
          canUpdate: false,
          canDelete: false,
        };
  }
  return result;
}

interface ScopeMatrixTabProps {
  scopes: AccessScopeItem[];
  isLoading: boolean;
}

export function ScopeMatrixTab({ scopes, isLoading }: ScopeMatrixTabProps) {
  const { user, can, refreshMe } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const isCentralAdmin =
    user?.dataScope === 'ALL' || user?.role === 'SUPER_ADMIN';
  const canCreateScope = isCentralAdmin && can('USERS', 'create');
  const canUpdateScope = isCentralAdmin && can('USERS', 'update');
  const canDeleteScope = isCentralAdmin && can('USERS', 'delete');

  const [selectedId, setSelectedId] = useState<string>('');
  const [matrix, setMatrix] = useState<MatrixMap>(() => toMatrixMap([]));
  const [dirty, setDirty] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingScope, setEditingScope] = useState<AccessScopeItem | null>(
    null,
  );
  const [form, setForm] = useState<ScopeFormState>(EMPTY_SCOPE_FORM);

  const selectedScope = useMemo(
    () => scopes.find((s) => s.id === selectedId) ?? scopes[0] ?? null,
    [scopes, selectedId],
  );

  useEffect(() => {
    if (!selectedId && scopes.length > 0) {
      setSelectedId(scopes[0].id);
    }
  }, [scopes, selectedId]);

  useEffect(() => {
    if (selectedScope) {
      setMatrix(toMatrixMap(selectedScope.permissions));
      setDirty(false);
    }
  }, [selectedScope]);

  const createScopeMutation = useMutation({
    mutationFn: async (payload: ScopeFormState) => {
      const res = await api.post<{ data: AccessScopeItem }>('/scopes', {
        kode: payload.kode.trim().toUpperCase(),
        nama: payload.nama.trim(),
        deskripsi: payload.deskripsi.trim() || undefined,
        dataScope: payload.dataScope,
      });
      return res.data.data;
    },
    onSuccess: (created) => {
      toast.success(`Scope "${created.nama}" berhasil dibuat.`);
      setModalOpen(false);
      setSelectedId(created.id);
      void queryClient.invalidateQueries({ queryKey: ['scopes'] });
    },
    onError: (err: unknown) => {
      toast.error(extractApiError(err, 'Gagal membuat scope.'));
    },
  });

  const updateScopeInfoMutation = useMutation({
    mutationFn: async (payload: { id: string; form: ScopeFormState }) => {
      const res = await api.patch<{ data: AccessScopeItem }>(
        `/scopes/${payload.id}`,
        {
          nama: payload.form.nama.trim(),
          deskripsi: payload.form.deskripsi.trim() || null,
          ...(editingScope?.isSystem
            ? {}
            : { dataScope: payload.form.dataScope }),
        },
      );
      return res.data.data;
    },
    onSuccess: () => {
      toast.success('Informasi scope berhasil diperbarui.');
      setModalOpen(false);
      setEditingScope(null);
      void queryClient.invalidateQueries({ queryKey: ['scopes'] });
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err: unknown) => {
      toast.error(extractApiError(err, 'Gagal memperbarui scope.'));
    },
  });

  const saveMatrixMutation = useMutation({
    mutationFn: async (scopeId: string) => {
      const permissions = APP_MODULES_ORDERED.map((m) => ({
        module: m.key,
        canView: matrix[m.key].canView,
        canCreate: matrix[m.key].canCreate,
        canUpdate: matrix[m.key].canUpdate,
        canDelete: matrix[m.key].canDelete,
      }));
      const res = await api.patch<{ data: AccessScopeItem }>(
        `/scopes/${scopeId}`,
        { permissions },
      );
      return res.data.data;
    },
    onSuccess: async (updated) => {
      toast.success(`Matriks hak akses "${updated.nama}" berhasil disimpan.`);
      setDirty(false);
      void queryClient.invalidateQueries({ queryKey: ['scopes'] });
      if (user?.scopeId === updated.id) {
        await refreshMe();
      }
    },
    onError: (err: unknown) => {
      toast.error(extractApiError(err, 'Gagal menyimpan matriks hak akses.'));
    },
  });

  const deleteScopeMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/scopes/${id}`);
    },
    onSuccess: () => {
      toast.success('Scope berhasil dihapus.');
      setSelectedId('');
      void queryClient.invalidateQueries({ queryKey: ['scopes'] });
    },
    onError: (err: unknown) => {
      toast.error(extractApiError(err, 'Gagal menghapus scope.'));
    },
  });

  const openCreateModal = () => {
    setEditingScope(null);
    setForm(EMPTY_SCOPE_FORM);
    setModalOpen(true);
  };

  const openEditModal = (scope: AccessScopeItem) => {
    setEditingScope(scope);
    setForm({
      kode: scope.kode,
      nama: scope.nama,
      deskripsi: scope.deskripsi ?? '',
      dataScope: scope.dataScope,
    });
    setModalOpen(true);
  };

  const handleSubmitScope = (e: FormEvent) => {
    e.preventDefault();
    if (editingScope) {
      updateScopeInfoMutation.mutate({ id: editingScope.id, form });
    } else {
      createScopeMutation.mutate(form);
    }
  };

  const toggleCell = (
    mod: AppModuleKey,
    field: 'canView' | 'canCreate' | 'canUpdate' | 'canDelete',
    checked: boolean,
  ) => {
    setMatrix((prev) => {
      const current = prev[mod];
      const next: ScopePermissionItem = { ...current, [field]: checked };
      if (field === 'canView' && !checked) {
        next.canCreate = false;
        next.canUpdate = false;
        next.canDelete = false;
      } else if (field !== 'canView' && checked) {
        next.canView = true;
      }
      return { ...prev, [mod]: next };
    });
    setDirty(true);
  };

  const toggleRow = (mod: AppModuleKey, checked: boolean) => {
    setMatrix((prev) => ({
      ...prev,
      [mod]: {
        ...prev[mod],
        canView: checked,
        canCreate: checked,
        canUpdate: checked,
        canDelete: checked,
      },
    }));
    setDirty(true);
  };

  const toggleColumn = (
    field: 'canView' | 'canCreate' | 'canUpdate' | 'canDelete',
    checked: boolean,
  ) => {
    setMatrix((prev) => {
      const next = { ...prev };
      for (const m of APP_MODULES_ORDERED) {
        const cur = prev[m.key];
        const row: ScopePermissionItem = { ...cur, [field]: checked };
        if (field === 'canView' && !checked) {
          row.canCreate = false;
          row.canUpdate = false;
          row.canDelete = false;
        } else if (field !== 'canView' && checked) {
          row.canView = true;
        }
        next[m.key] = row;
      }
      return next;
    });
    setDirty(true);
  };

  const toggleAll = (checked: boolean) => {
    setMatrix((prev) => {
      const next = { ...prev };
      for (const m of APP_MODULES_ORDERED) {
        next[m.key] = {
          ...prev[m.key],
          canView: checked,
          canCreate: checked,
          canUpdate: checked,
          canDelete: checked,
        };
      }
      return next;
    });
    setDirty(true);
  };

  const isColAllChecked = (
    field: 'canView' | 'canCreate' | 'canUpdate' | 'canDelete',
  ) => APP_MODULES_ORDERED.every((m) => matrix[m.key]?.[field]);

  const inputClass =
    'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-50 disabled:text-slate-500';

  if (isLoading) {
    return (
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="p-4 lg:col-span-4">
          <Skeleton className="h-6 w-32" />
          <div className="mt-4 space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        </Card>
        <Card className="p-4 lg:col-span-8">
          <Skeleton className="h-64 w-full" />
        </Card>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Daftar Scope */}
      <Card className="flex flex-col overflow-hidden lg:col-span-4">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Daftar Scope ({scopes.length})
            </h2>
            <p className="text-xs text-slate-500">
              Pilih scope untuk mengatur matriks hak akses
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              Kode scope dicocokkan dengan kode role SSO; jika tidak ada yang
              cocok, dipakai scope sistem sesuai role.
            </p>
          </div>
          {canCreateScope && (
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-3.5 w-3.5" />
              Scope
            </Button>
          )}
        </div>

        <div className="divide-y divide-slate-100">
          {scopes.map((scope) => {
            const isSelected = selectedScope?.id === scope.id;
            return (
              <div
                key={scope.id}
                onClick={() => setSelectedId(scope.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedId(scope.id);
                  }
                }}
                className={`flex cursor-pointer items-start justify-between gap-2 px-4 py-3 transition-colors ${
                  isSelected
                    ? 'bg-emerald-50/80'
                    : 'bg-white hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Shield
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isSelected ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {scope.nama}
                    </span>
                    {scope.isSystem && (
                      <Badge variant="neutral" className="text-[10px]">
                        Sistem
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {scope.kode} · {DATA_SCOPE_LABELS[scope.dataScope]}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                    {scope._count.users} user terhubung
                  </p>
                </div>

                {isCentralAdmin && (
                  <div
                    className="flex shrink-0 items-center gap-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {canUpdateScope && (
                      <button
                        type="button"
                        aria-label={`Edit scope ${scope.nama}`}
                        onClick={() => openEditModal(scope)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-white hover:text-slate-900"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canDeleteScope && !scope.isSystem && (
                      <button
                        type="button"
                        aria-label={`Hapus scope ${scope.nama}`}
                        onClick={() => {
                          if (
                            window.confirm(
                              `Hapus scope "${scope.nama}"?`,
                            )
                          ) {
                            deleteScopeMutation.mutate(scope.id);
                          }
                        }}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Matriks Hak Akses */}
      <Card className="overflow-hidden lg:col-span-8">
        {!selectedScope ? (
          <div className="p-6">
            <EmptyState title="Pilih scope di sebelah kiri" />
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Matriks Hak Akses: {selectedScope.nama}
                  </h2>
                  <Badge variant="info">
                    {DATA_SCOPE_LABELS[selectedScope.dataScope]}
                  </Badge>
                </div>
                {selectedScope.deskripsi && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    {selectedScope.deskripsi}
                  </p>
                )}
              </div>

              {canUpdateScope && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => toggleAll(true)}
                  >
                    <CheckSquare className="h-3.5 w-3.5 text-emerald-700" />
                    Cek Semua
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => toggleAll(false)}
                  >
                    <Square className="h-3.5 w-3.5 text-slate-400" />
                    Uncek Semua
                  </Button>
                  <Button
                    size="sm"
                    disabled={!dirty}
                    isLoading={saveMatrixMutation.isPending}
                    onClick={() => saveMatrixMutation.mutate(selectedScope.id)}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Simpan Matriks
                  </Button>
                </div>
              )}
            </div>

            {!isCentralAdmin && (
              <div className="border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs text-amber-800">
                Mode lihat saja. Perubahan scope dan matriks hak akses hanya dapat dilakukan oleh scope tingkat Pusat.
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Modul / Menu</th>
                    {(
                      [
                        { field: 'canView', label: 'Lihat' },
                        { field: 'canCreate', label: 'Tambah' },
                        { field: 'canUpdate', label: 'Ubah' },
                        { field: 'canDelete', label: 'Hapus' },
                      ] as const
                    ).map((col) => (
                      <th key={col.field} className="px-3 py-3 text-center">
                        <label className="inline-flex cursor-pointer flex-col items-center gap-1">
                          <span>{col.label}</span>
                          {canUpdateScope && (
                            <input
                              type="checkbox"
                              aria-label={`Pilih semua kolom ${col.label}`}
                              checked={isColAllChecked(col.field)}
                              onChange={(e) =>
                                toggleColumn(col.field, e.target.checked)
                              }
                              className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                            />
                          )}
                        </label>
                      </th>
                    ))}
                    <th className="px-4 py-3 text-center">Semua</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {APP_MODULES_ORDERED.map((mod) => {
                    const row = matrix[mod.key];
                    const rowAllChecked =
                      row.canView &&
                      row.canCreate &&
                      row.canUpdate &&
                      row.canDelete;

                    return (
                      <tr key={mod.key} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3">
                          <p className="font-medium text-slate-900">
                            {mod.label}
                          </p>
                          <p className="text-xs text-slate-500">
                            {mod.description}
                          </p>
                        </td>
                        {(
                          [
                            'canView',
                            'canCreate',
                            'canUpdate',
                            'canDelete',
                          ] as const
                        ).map((field) => (
                          <td key={field} className="px-3 py-3 text-center">
                            <input
                              type="checkbox"
                              aria-label={`${mod.label} ${field}`}
                              disabled={!canUpdateScope}
                              checked={Boolean(row[field])}
                              onChange={(e) =>
                                toggleCell(mod.key, field, e.target.checked)
                              }
                              className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 disabled:cursor-not-allowed disabled:opacity-60"
                            />
                          </td>
                        ))}
                        <td className="px-4 py-3 text-center">
                          <input
                            type="checkbox"
                            aria-label={`Semua aksi ${mod.label}`}
                            disabled={!canUpdateScope}
                            checked={rowAllChecked}
                            onChange={(e) =>
                              toggleRow(mod.key, e.target.checked)
                            }
                            className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 disabled:cursor-not-allowed disabled:opacity-60"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {/* Modal Tambah / Edit Scope */}
      <Modal
        open={modalOpen}
        title={editingScope ? 'Edit Scope' : 'Tambah Scope Baru'}
        description="Tentukan nama scope dan tingkat cakupan datanya (Pusat, Wilayah, atau Cabang)."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmitScope} className="space-y-4">
          {!editingScope && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Kode Scope <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                pattern="[A-Z0-9_]+"
                value={form.kode}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    kode: e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9_]/g, '_'),
                  }))
                }
                placeholder="Contoh: KOORDINATOR_CABANG"
                className={inputClass}
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Huruf kapital, angka, dan underscore (_) saja. Samakan dengan
                kode role di SSO agar berlaku untuk role tersebut.
              </p>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Nama Scope <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={form.nama}
              onChange={(e) => setForm((f) => ({ ...f, nama: e.target.value }))}
              placeholder="Contoh: Koordinator Cabang"
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Tingkat Cakupan Data <span className="text-red-500">*</span>
            </label>
            <select
              required
              disabled={Boolean(editingScope?.isSystem)}
              value={form.dataScope}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  dataScope: e.target.value as DataScope,
                }))
              }
              className={inputClass}
            >
              <option value="ALL">Pusat (Semua Wilayah & Cabang)</option>
              <option value="WILAYAH">Wilayah (Satu Wilayah)</option>
              <option value="CABANG">Cabang (Satu Cabang)</option>
            </select>
            {editingScope?.isSystem && (
              <p className="mt-1 text-[11px] text-slate-500">
                Tingkat cakupan data scope sistem bawaan tidak dapat diubah.
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Deskripsi
            </label>
            <textarea
              rows={2}
              value={form.deskripsi}
              onChange={(e) =>
                setForm((f) => ({ ...f, deskripsi: e.target.value }))
              }
              placeholder="Penjelasan singkat peran scope ini..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button
              type="submit"
              isLoading={
                createScopeMutation.isPending ||
                updateScopeInfoMutation.isPending
              }
            >
              Simpan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
