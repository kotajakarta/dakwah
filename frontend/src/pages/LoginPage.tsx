import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { LogIn, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/Primitives';
import { APP_LOGO_URL } from '../lib/branding';

interface LoginLocationState {
  error?: string;
}

export function LoginPage() {
  const { loginWithSso } = useAuth();
  const location = useLocation();
  const state = location.state as LoginLocationState | null;

  const [errorMsg, setErrorMsg] = useState(state?.error ?? '');
  const [redirecting, setRedirecting] = useState(false);

  const handleSsoLogin = async () => {
    setErrorMsg('');
    setRedirecting(true);
    try {
      await loginWithSso();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal memulai autentikasi SSO Pusdatin.',
      );
      setRedirecting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <img
            src={APP_LOGO_URL}
            alt="Logo Divisi Dakwah"
            className="h-11 w-11 shrink-0 object-contain"
          />
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              Divisi Dakwah
            </h1>
            <p className="text-xs text-slate-500">
              Masuk dengan akun Pusdatin SSO
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {errorMsg}
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <p>
                Autentikasi, hak akses, dan cakupan wilayah/cabang terintegrasi
                langsung dengan <strong>Pusdatin Centralized SSO</strong>.
              </p>
            </div>
          </div>

          <Button
            type="button"
            onClick={() => void handleSsoLogin()}
            isLoading={redirecting}
            className="w-full"
          >
            <LogIn className="h-4 w-4" />
            Masuk dengan SSO Pusdatin
          </Button>
        </div>
      </div>
    </div>
  );
}
