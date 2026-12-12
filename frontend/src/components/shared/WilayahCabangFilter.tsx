import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import type { CabangItem, WilayahItem } from '../../types/api';

interface WilayahCabangFilterProps {
  wilayahId: string;
  cabangId: string;
  onWilayahChange: (value: string) => void;
  onCabangChange: (value: string) => void;
  showAllOption?: boolean;
  className?: string;
}

export function WilayahCabangFilter({
  wilayahId,
  cabangId,
  onWilayahChange,
  onCabangChange,
  showAllOption = true,
  className = '',
}: WilayahCabangFilterProps) {
  const { user } = useAuth();

  const isCabangLocked = user?.dataScope === 'CABANG';
  const isWilayahLocked =
    user?.dataScope === 'WILAYAH' || isCabangLocked;

  const effectiveWilayahId =
    user?.dataScope === 'WILAYAH' ? (user.wilayahId ?? '') : wilayahId;

  const wilayahQuery = useQuery({
    queryKey: ['wilayah'],
    queryFn: async () => {
      const res = await api.get<{ data: WilayahItem[] }>('/wilayah');
      return res.data.data;
    },
    enabled: !isCabangLocked,
  });

  const cabangQuery = useQuery({
    queryKey: ['cabang', effectiveWilayahId],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (effectiveWilayahId) params.wilayahId = effectiveWilayahId;
      const res = await api.get<{ data: CabangItem[] }>('/cabang', { params });
      return res.data.data;
    },
  });

  const selectClass =
    'h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-50 disabled:text-slate-500';

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {!isCabangLocked && (
        <select
          aria-label="Filter Wilayah"
          value={effectiveWilayahId}
          disabled={isWilayahLocked || wilayahQuery.isLoading}
          onChange={(e) => {
            onWilayahChange(e.target.value);
            onCabangChange('');
          }}
          className={selectClass}
        >
          {showAllOption && <option value="">Semua Wilayah</option>}
          {(wilayahQuery.data ?? []).map((w) => (
            <option key={w.id} value={w.id}>
              {w.nama}
            </option>
          ))}
        </select>
      )}

      <select
        aria-label="Filter Cabang"
        value={isCabangLocked ? (user?.cabangId ?? '') : cabangId}
        disabled={isCabangLocked || cabangQuery.isLoading}
        onChange={(e) => onCabangChange(e.target.value)}
        className={selectClass}
      >
        {showAllOption && !isCabangLocked && (
          <option value="">Semua Cabang</option>
        )}
        {(cabangQuery.data ?? []).map((c) => (
          <option key={c.id} value={c.id}>
            {c.nama}
          </option>
        ))}
      </select>
    </div>
  );
}
