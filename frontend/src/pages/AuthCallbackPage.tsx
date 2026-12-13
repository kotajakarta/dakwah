import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { APP_LOGO_URL } from '../lib/branding';
import { clearSsoTokens, handleSsoCallback } from '../lib/sso';
import { Button } from '../components/ui/Primitives';

export function AuthCallbackPage() {
  const { refreshMe } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const processedRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (processedRef.current) {
      return;
    }
    processedRef.current = true;

    const completeLogin = async () => {
      try {
        await handleSsoCallback();
        const profile = await refreshMe();
        if (!profile) {
          throw new Error('Gagal memuat profil akun dari server aplikasi.');
        }
        toast.success('Berhasil masuk melalui Pusdatin SSO.');
        navigate('/', { replace: true });
      } catch (err: unknown) {
        clearSsoTokens();
        const message =
          err instanceof Error
            ? err.message
            : 'Autentikasi SSO gagal diproses.';
        setErrorMsg(message);
      }
    };

    void completeLogin();
  }, [navigate, refreshMe, toast]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <img
          src={APP_LOGO_URL}
          alt="Logo Divisi Dakwah"
          className="mx-auto h-12 w-12 object-contain"
        />

        {errorMsg ? (
          <div className="mt-4 space-y-4">
            <h1 className="text-base font-semibold text-slate-900">
              Gagal Masuk SSO
            </h1>
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-left text-xs font-medium text-red-800"
            >
              {errorMsg}
            </div>
            <Button
              type="button"
              onClick={() =>
                navigate('/login', { replace: true, state: { error: errorMsg } })
              }
              className="w-full"
            >
              Kembali ke Halaman Login
            </Button>
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-center gap-2 text-emerald-700">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm font-medium">
                Memverifikasi sesi SSO...
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Mohon tunggu sebentar, Anda akan diarahkan otomatis.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
