import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  MapPin,
  Users,
  CalendarDays,
  ClipboardCheck,
  BarChart3,
  ShieldCheck,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { APP_LOGO_URL } from '../../lib/branding';
import { ROLE_LABELS } from '../../lib/format';
import type { AppModuleKey } from '../../types/api';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  module: AppModuleKey;
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Utama',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, module: 'DASHBOARD' },
      {
        to: '/wilayah-cabang',
        label: 'Wilayah & Cabang',
        icon: MapPin,
        module: 'WILAYAH_CABANG',
      },
      {
        to: '/anggota',
        label: 'Ikhwan & Akhwat',
        icon: Users,
        module: 'ANGGOTA',
      },
    ],
  },
  {
    title: 'Program Dakwah',
    items: [
      {
        to: '/kegiatan',
        label: 'Kegiatan Dakwah',
        icon: CalendarDays,
        module: 'KEGIATAN',
      },
      {
        to: '/absensi',
        label: 'Absensi Sesi',
        icon: ClipboardCheck,
        module: 'ABSENSI',
      },
      {
        to: '/laporan',
        label: 'Laporan Kehadiran',
        icon: BarChart3,
        module: 'LAPORAN',
      },
    ],
  },
  {
    title: 'Pengaturan',
    items: [
      {
        to: '/hak-akses',
        label: 'Hak Akses',
        icon: ShieldCheck,
        module: 'USERS',
      },
    ],
  },
];

export function AppShell() {
  const { user, logout, can } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    void logout();
  };

  const renderNav = (onSelect?: () => void) => (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center gap-2.5 border-b border-slate-200 px-4">
        <img
          src={APP_LOGO_URL}
          alt="Logo Divisi Dakwah"
          className="h-9 w-9 shrink-0 object-contain"
        />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900">
            Divisi Dakwah
          </p>
          <p className="truncate text-[11px] text-slate-500">
            Manajemen & Absensi
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) =>
            can(item.module, 'view'),
          );
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.title}>
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {group.title}
              </p>
              <ul className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.to === '/'}
                        onClick={onSelect}
                        className={({ isActive }) =>
                          `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                            isActive
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                          }`
                        }
                      >
                        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                        <span className="truncate">{item.label}</span>
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {user && (
        <div className="border-t border-slate-200 p-3">
          <div className="rounded-lg bg-slate-50 p-2.5">
            <p className="truncate text-xs font-semibold text-slate-900">
              {user.nama}
            </p>
            <p className="truncate text-[11px] text-slate-500">
              {user.scope?.nama ?? ROLE_LABELS[user.role]}
            </p>
            {(user.cabang?.nama || user.wilayah?.nama) && (
              <p className="mt-0.5 truncate text-[11px] text-emerald-700">
                {user.cabang?.nama ?? user.wilayah?.nama}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-red-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="hidden w-60 shrink-0 border-r border-slate-200 bg-white lg:fixed lg:inset-y-0 lg:block">
        {renderNav()}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-64 bg-white shadow-xl">
            <button
              type="button"
              aria-label="Tutup menu"
              onClick={() => setMobileOpen(false)}
              className="absolute top-3 right-3 rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
            {renderNav(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Buka navigasi"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 lg:hidden">
              <img
                src={APP_LOGO_URL}
                alt="Logo Divisi Dakwah"
                className="h-6 w-6 shrink-0 object-contain"
              />
              <span className="text-sm font-medium text-slate-700">
                Divisi Dakwah
              </span>
            </div>
          </div>
          {user && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="hidden sm:inline">
                {user.username || user.email}
              </span>
              <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800">
                {user.scope?.nama ?? ROLE_LABELS[user.role]}
              </span>
            </div>
          )}
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
