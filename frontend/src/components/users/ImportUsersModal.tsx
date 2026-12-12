import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { extractApiError } from '../../lib/format';
import { useToast } from '../../context/ToastContext';
import { Button, Modal } from '../ui/Primitives';

interface ImportRowError {
  row: number;
  field: string;
  message: string;
}

interface ImportUsersModalProps {
  open: boolean;
  onClose: () => void;
}

function extractRowErrors(error: unknown): ImportRowError[] {
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const data = (
      error as { response?: { data?: { errors?: unknown } } }
    ).response?.data;
    if (Array.isArray(data?.errors)) {
      return data.errors.filter(
        (item): item is ImportRowError =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as ImportRowError).row === 'number' &&
          typeof (item as ImportRowError).field === 'string' &&
          typeof (item as ImportRowError).message === 'string',
      );
    }
  }
  return [];
}

export function ImportUsersModal({ open, onClose }: ImportUsersModalProps) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [rowErrors, setRowErrors] = useState<ImportRowError[]>([]);
  const [generalError, setGeneralError] = useState<string | null>(null);

  const resetState = () => {
    setSelectedFile(null);
    setRowErrors([]);
    setGeneralError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    try {
      const res = await api.get<Blob>('/users/import/template', {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'template-import-user.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Template Excel berhasil diunduh.');
    } catch (err: unknown) {
      toast.error(extractApiError(err, 'Gagal mengunduh template Excel.'));
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setRowErrors([]);
    setGeneralError(null);

    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setGeneralError('Format file harus .xlsx.');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setGeneralError('Ukuran file maksimal 5MB.');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setSelectedFile(file);
  };

  const importMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post<{
        message: string;
        data: { importedCount: number };
      }>('/users/import', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data;
    },
    onSuccess: (res) => {
      toast.success(
        res.message || `Berhasil mengimport ${res.data.importedCount} user.`,
      );
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      void queryClient.invalidateQueries({ queryKey: ['scopes'] });
      handleClose();
    },
    onError: (err: unknown) => {
      const parsedErrors = extractRowErrors(err);
      const message = extractApiError(err, 'Gagal mengimport file Excel.');
      setRowErrors(parsedErrors);
      setGeneralError(message);
      toast.error(message);
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setGeneralError('Pilih file .xlsx terlebih dahulu.');
      return;
    }
    setRowErrors([]);
    setGeneralError(null);
    importMutation.mutate(selectedFile);
  };

  return (
    <Modal
      open={open}
      title="Import User dari Excel (.xlsx)"
      description="Unduh template resmi, isi daftar user pada sheet Users, lalu unggah kembali. Jika ada satu baris tidak valid, seluruh import dibatalkan."
      onClose={handleClose}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Langkah 1: Download Template */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-emerald-950">
              1. Unduh Template Excel
            </p>
            <p className="text-xs text-emerald-800">
              Template berisi sheet <strong>Users</strong> dan sheet{' '}
              <strong>Referensi</strong> (daftar scope, wilayah, dan cabang yang valid sesuai hak akses Anda).
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            isLoading={downloadingTemplate}
            onClick={() => void handleDownloadTemplate()}
          >
            <Download className="h-4 w-4" />
            Download Template
          </Button>
        </div>

        {/* Langkah 2: Upload File */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-800">
            2. Pilih File Excel (.xlsx)
          </label>
          <div className="rounded-lg border-2 border-dashed border-slate-200 bg-slate-50/60 p-4 text-center">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleFileChange}
              className="hidden"
              id="import-users-file"
            />
            {selectedFile ? (
              <div className="flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-3 py-2 text-left">
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileSpreadsheet className="h-5 w-5 shrink-0 text-emerald-700" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {(selectedFile.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Hapus file terpilih"
                  onClick={resetState}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <label
                htmlFor="import-users-file"
                className="flex cursor-pointer flex-col items-center gap-1.5 py-2"
              >
                <Upload className="h-6 w-6 text-slate-400" />
                <span className="text-sm font-medium text-slate-700">
                  Klik untuk memilih file <code className="text-xs">.xlsx</code>
                </span>
                <span className="text-xs text-slate-500">
                  Maksimal 5MB · Maksimal 500 baris per upload
                </span>
              </label>
            )}
          </div>
        </div>

        {/* Tampilan Error Validasi */}
        {generalError && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 space-y-2.5">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div>
                <p className="font-semibold text-red-900">{generalError}</p>
                {rowErrors.length > 0 && (
                  <p className="mt-0.5 text-red-700">
                    Tidak ada user yang disimpan. Perbaiki baris berikut pada file Excel lalu unggah ulang:
                  </p>
                )}
              </div>
            </div>

            {rowErrors.length > 0 && (
              <div className="max-h-56 overflow-y-auto rounded-md border border-red-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-red-100 bg-red-50/80 text-[11px] font-semibold text-red-900">
                    <tr>
                      <th className="px-3 py-1.5 w-16">Baris</th>
                      <th className="px-3 py-1.5 w-28">Kolom</th>
                      <th className="px-3 py-1.5">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-red-100 text-slate-700">
                    {rowErrors.map((err, idx) => (
                      <tr key={`${err.row}-${err.field}-${idx}`}>
                        <td className="px-3 py-1.5 font-mono font-medium text-red-700">
                          #{err.row}
                        </td>
                        <td className="px-3 py-1.5 font-mono text-slate-800">
                          {err.field}
                        </td>
                        <td className="px-3 py-1.5">{err.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
          <Button type="button" variant="secondary" onClick={handleClose}>
            Batal
          </Button>
          <Button
            type="submit"
            disabled={!selectedFile}
            isLoading={importMutation.isPending}
          >
            <Upload className="h-4 w-4" />
            Import User
          </Button>
        </div>
      </form>
    </Modal>
  );
}
