import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Lock, Moon, Sun } from 'lucide-react';

interface LoginViewProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onBackHome: () => void;
  onSignIn: () => Promise<{ ok: boolean; error?: string }>;
  onEnterDemo: () => void;
}

export function LoginView({
  isDark,
  onToggleTheme,
  onBackHome,
  onSignIn,
  onEnterDemo,
}: LoginViewProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setBusy(true);
    try {
      const result = await onSignIn();
      if (!result.ok) {
        setError(result.error || 'Login Google dibatalkan atau gagal dibuka. Silakan coba lagi.');
      }
    } catch {
      setError('Terjadi kendala saat menghubungkan ke Google. Silakan coba lagi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#111C18] flex flex-col">
      {/* Top Bar */}
      <header className="h-16 px-4 sm:px-6 max-w-6xl w-full mx-auto flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#52635B] hover:text-[#111C18] transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Beranda</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
          title={isDark ? 'Mode terang' : 'Mode gelap'}
          className="p-2 text-[#52635B] hover:text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg transition-colors"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      {/* Main Split Card */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 sm:py-12">
        <div className="w-full max-w-4xl bg-white border border-[#E0E6E3] rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12">
          {/* Left Context Panel */}
          <div className="md:col-span-5 bg-[#E6F2EC]/60 p-7 sm:p-9 flex flex-col justify-between gap-8 border-b md:border-b-0 md:border-r border-[#E0E6E3]">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#0F5132]">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="shrink-0"
                >
                  <rect width="24" height="24" rx="7" fill={isDark ? '#16794B' : '#0F5132'} />
                  <path
                    d="M7 15.5L10.5 12L13 14.5L17.5 9"
                    stroke="#FFFFFF"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>Lunasi</span>
              </div>

              <h1 className="text-2xl font-bold tracking-tight leading-snug text-[#111C18]">
                Ruang keuangan pribadi yang tenang dan rapi.
              </h1>

              <p className="text-sm text-[#52635B] leading-relaxed">
                Masuk untuk membuka dasbor hutang, saldo dompet, simulasi budget harian, serta pengingat otomatis Anda.
              </p>
            </div>

            <ul className="space-y-3 text-sm text-[#111C18]">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#0F5132] shrink-0 mt-0.5" />
                <span>Data tersimpan terpisah khusus untuk setiap akun pengguna</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#0F5132] shrink-0 mt-0.5" />
                <span>Sinkronisasi cloud otomatis di berbagai perangkat</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#0F5132] shrink-0 mt-0.5" />
                <span>Siap ekspor JSON ke aplikasi companion Rust</span>
              </li>
            </ul>
          </div>

          {/* Right Auth Panel */}
          <div className="md:col-span-7 p-7 sm:p-10 flex flex-col justify-center space-y-6">
            <div className="space-y-2">
              <h2 className="text-2xl font-bold tracking-tight text-[#111C18]">
                Masuk ke Lunasi
              </h2>
              <p className="text-sm text-[#52635B] leading-relaxed">
                Gunakan akun Google Anda untuk masuk atau membuat ruang akun baru secara otomatis.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="px-4 py-3 text-sm text-[#991B1B] bg-[#FEE2E2] rounded-lg leading-relaxed"
              >
                {error}
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-3 px-5 py-3.5 text-sm font-semibold text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-65 rounded-xl transition-colors"
              >
                {busy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menghubungkan ke Google...</span>
                  </>
                ) : (
                  <>
                    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className="shrink-0">
                      <circle cx="12" cy="12" r="12" fill="#FFFFFF" />
                      <g transform="translate(5 5) scale(0.5833)">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                      </g>
                    </svg>
                    <span>Lanjutkan dengan Google</span>
                  </>
                )}
              </button>

              <div className="relative py-1 flex items-center">
                <div className="flex-grow border-t border-[#EEF2F0]" />
                <span className="shrink mx-3 text-xs text-[#73847C]">atau</span>
                <div className="flex-grow border-t border-[#EEF2F0]" />
              </div>

              <button
                type="button"
                onClick={onEnterDemo}
                className="w-full inline-flex items-center justify-center px-5 py-3 text-sm font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-xl transition-colors"
              >
                Lihat pratinjau dengan data contoh
              </button>
            </div>

            <p className="text-xs text-[#73847C] flex items-center gap-1.5 leading-relaxed">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>
                Data pratinjau hanya tersimpan sementara di browser. Masuk dengan Google untuk menyimpan data asli Anda secara aman.
              </span>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
