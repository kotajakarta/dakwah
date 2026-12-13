import { Suspense, lazy, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './pages/LoginPage';
import { AuthCallbackPage } from './pages/AuthCallbackPage';
import { Skeleton } from './components/ui/Primitives';
import { hasSsoCallbackParams } from './lib/sso';
import type { AppModuleKey } from './types/api';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const WilayahCabangPage = lazy(() =>
  import('./pages/WilayahCabangPage').then((m) => ({
    default: m.WilayahCabangPage,
  })),
);
const AnggotaPage = lazy(() =>
  import('./pages/AnggotaPage').then((m) => ({ default: m.AnggotaPage })),
);
const KegiatanPage = lazy(() =>
  import('./pages/KegiatanPage').then((m) => ({ default: m.KegiatanPage })),
);
const KegiatanDetailPage = lazy(() =>
  import('./pages/KegiatanDetailPage').then((m) => ({
    default: m.KegiatanDetailPage,
  })),
);
const AbsensiPage = lazy(() =>
  import('./pages/AbsensiPage').then((m) => ({ default: m.AbsensiPage })),
);
const LaporanPage = lazy(() =>
  import('./pages/LaporanPage').then((m) => ({ default: m.LaporanPage })),
);
const HakAksesPage = lazy(() =>
  import('./pages/HakAksesPage').then((m) => ({ default: m.HakAksesPage })),
);

function PageFallback() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-sm space-y-3">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function PermissionRoute({
  module,
  children,
}: {
  module: AppModuleKey;
  children: ReactNode;
}) {
  const { can } = useAuth();
  if (!can(module, 'view')) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

export function App() {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (location.pathname === '/' && hasSsoCallbackParams(location.search)) {
    return <AuthCallbackPage />;
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={
          !isLoading && isAuthenticated ? (
            <Navigate to="/" replace />
          ) : (
            <LoginPage />
          )
        }
      />
      <Route path="/auth/callback" element={<AuthCallbackPage />} />

      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route
          index
          element={
            <Suspense fallback={<PageFallback />}>
              <DashboardPage />
            </Suspense>
          }
        />
        <Route
          path="wilayah-cabang"
          element={
            <PermissionRoute module="WILAYAH_CABANG">
              <Suspense fallback={<PageFallback />}>
                <WilayahCabangPage />
              </Suspense>
            </PermissionRoute>
          }
        />
        <Route
          path="anggota"
          element={
            <PermissionRoute module="ANGGOTA">
              <Suspense fallback={<PageFallback />}>
                <AnggotaPage />
              </Suspense>
            </PermissionRoute>
          }
        />
        <Route
          path="kegiatan"
          element={
            <PermissionRoute module="KEGIATAN">
              <Suspense fallback={<PageFallback />}>
                <KegiatanPage />
              </Suspense>
            </PermissionRoute>
          }
        />
        <Route
          path="kegiatan/:id"
          element={
            <PermissionRoute module="KEGIATAN">
              <Suspense fallback={<PageFallback />}>
                <KegiatanDetailPage />
              </Suspense>
            </PermissionRoute>
          }
        />
        <Route
          path="absensi"
          element={
            <PermissionRoute module="ABSENSI">
              <Suspense fallback={<PageFallback />}>
                <AbsensiPage />
              </Suspense>
            </PermissionRoute>
          }
        />
        <Route
          path="absensi/:sesiId"
          element={
            <PermissionRoute module="ABSENSI">
              <Suspense fallback={<PageFallback />}>
                <AbsensiPage />
              </Suspense>
            </PermissionRoute>
          }
        />
        <Route
          path="laporan"
          element={
            <PermissionRoute module="LAPORAN">
              <Suspense fallback={<PageFallback />}>
                <LaporanPage />
              </Suspense>
            </PermissionRoute>
          }
        />
        <Route
          path="hak-akses"
          element={
            <PermissionRoute module="USERS">
              <Suspense fallback={<PageFallback />}>
                <HakAksesPage />
              </Suspense>
            </PermissionRoute>
          }
        />
        <Route path="users" element={<Navigate to="/hak-akses" replace />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
