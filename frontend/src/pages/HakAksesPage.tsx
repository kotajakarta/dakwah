import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { AccessScopeItem } from '../types/api';
import { PageHeader } from '../components/ui/Primitives';
import { ScopeMatrixTab } from '../components/users/ScopeMatrixTab';

/**
 * Pengaturan matriks hak akses per scope / role SSO.
 * Akun pengguna dikelola sepenuhnya di Pusdatin SSO, sehingga halaman ini
 * hanya mengatur izin modul.
 */
export function HakAksesPage() {
  const scopesQuery = useQuery({
    queryKey: ['scopes'],
    queryFn: async () => {
      const res = await api.get<{ data: AccessScopeItem[] }>('/scopes');
      return res.data.data;
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hak Akses"
        description="Atur matriks hak akses per modul untuk setiap scope / role SSO. Akun pengguna dikelola di Pusdatin SSO."
      />
      <ScopeMatrixTab
        scopes={scopesQuery.data ?? []}
        isLoading={scopesQuery.isLoading}
      />
    </div>
  );
}
