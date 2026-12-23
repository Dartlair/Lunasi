import {
  ArrowRight,
  Bell,
  Calculator,
  Flag,
  Lock,
  MessageSquareText,
  Moon,
  ShieldCheck,
  Sun,
  Wallet,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface HomeViewProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onGoToLogin: () => void;
  onEnterDemo: () => void;
}

const FEATURES = [
  {
    icon: Calculator,
    title: 'Bunga Tahunan & Bulanan',
    desc: 'Catat rincian tiap cicilan lengkap dengan suku bunga tahunan atau bulanan yang dikonversi otomatis secara akurat.',
  },
  {
    icon: Flag,
    title: 'Prediksi & Milestones Lunas',
    desc: 'Bandingkan metode Avalanche dan Snowball, simulasikan bayar ekstra, lalu lihat tanggal lunas tiap hutang.',
  },
  {
    icon: Wallet,
    title: 'Dompet Bank, E-Wallet & Cash',
    desc: 'Pantau seluruh saldo uang likuid Anda dalam satu tempat supaya selalu tahu sisa dana sebelum membayar tagihan.',
  },
  {
    icon: MessageSquareText,
    title: 'Catat Transaksi via Chat',
    desc: 'Cukup ketik seperti biasa, misalnya "beli makanan 50rb pake gopay" atau "gajian 12 juta masuk bca".',
  },
  {
    icon: ShieldCheck,
    title: 'Strategi Anti-Terjepit',
    desc: 'Atur jadwal pembayaran sesuai pekan gajian dan temukan batas ekstra aman agar hidup harian tetap lega.',
  },
  {
    icon: Bell,
    title: 'Pengingat Otomatis',
    desc: 'Notifikasi jatuh tempo cicilan bulanan sekaligus pengingat harian agar catatan pemasukan dan pengeluaran rutin.',
  },
];

const STEPS = [
  {
    num: '01',
    title: 'Masuk dengan akun pribadi',
    desc: 'Login menggunakan akun Google agar seluruh catatan tersimpan khusus di ruang data Anda sendiri.',
  },
  {
    num: '02',
    title: 'Input hutang, gaji & dompet',
    desc: 'Masukkan cicilan aktif, tanggal gajian, dan saldo awal rekening bank, e-wallet, serta uang tunai.',
  },
  {
    num: '03',
    title: 'Pantau rencana & lunasi rutin',
    desc: 'Ikuti urutan prioritas, cek budget harian sehat, dan catat transaksi harian langsung lewat kolom chat.',
  },
];

export function HomeView({
  isDark,
  onToggleTheme,
  onGoToLogin,
  onEnterDemo,
}: HomeViewProps) {
  const curveStroke = isDark ? '#42C48A' : '#0F5132';
  const baseStroke = isDark ? '#64748B' : '#94A3B8';

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#111C18] flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#E0E6E3]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <a
            href="#beranda"
            className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight text-[#0F5132] whitespace-nowrap"
          >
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
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#52635B]">
            <a href="#fitur" className="hover:text-[#111C18] transition-colors">
              Fitur
            </a>
            <a href="#cara-kerja" className="hover:text-[#111C18] transition-colors">
              Cara Kerja
            </a>
            <a href="#privasi" className="hover:text-[#111C18] transition-colors">
              Privasi
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              title={isDark ? 'Mode terang' : 'Mode gelap'}
              className="p-2 text-[#52635B] hover:text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onGoToLogin}
              className="hidden sm:inline-flex px-3.5 py-2 text-sm font-medium text-[#111C18] hover:bg-[#EEF2F0] rounded-lg transition-colors whitespace-nowrap"
            >
              Masuk
            </button>

            <button
              type="button"
              onClick={onGoToLogin}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg transition-colors whitespace-nowrap"
            >
              <span>Mulai Gratis</span>
              <ArrowRight className="w-4 h-4 hidden sm:inline" />
            </button>
          </div>
        </div>
      </header>

      <main id="beranda" className="flex-1">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-16 sm:pt-20 sm:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <p className="text-sm font-medium text-[#0F5132]">
                Perencana pelunasan hutang & arus kas pribadi
              </p>

              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-[1.12] text-[#111C18]">
                Lunasi hutang lebih cepat tanpa merasa terjepit.
              </h1>

              <p className="text-base sm:text-lg text-[#52635B] leading-relaxed max-w-xl">
                Pantau total sisa hutang, hitung budget hidup harian yang sehat, kelola saldo dompet multi-akun lewat chat, dan atur strategi pembayaran sesuai tanggal gajian dalam satu ruang pribadi.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onGoToLogin}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>Masuk & Mulai Sekarang</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="inline-flex items-center justify-center px-6 py-3 text-sm font-medium text-[#111C18] bg-white border border-[#D4DCD8] hover:bg-[#EEF2F0] rounded-lg transition-colors whitespace-nowrap"
                >
                  Lihat Pratinjau Aplikasi
                </button>
                <PWAInstallButton compact />
              </div>

              <p className="text-xs text-[#73847C] flex items-center gap-1.5 pt-1">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Setiap pengguna memiliki akun dan data pribadi yang terpisah di cloud.</span>
              </p>
            </div>

            {/* Clean Dashboard Snapshot Card */}
            <div className="lg:col-span-6">
              <div className="bg-white border border-[#E0E6E3] rounded-2xl p-6 sm:p-7 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-[#52635B]">Contoh ringkasan akun · 5 cicilan aktif</p>
                    <p className="text-2xl sm:text-3xl xl:text-4xl font-bold tabular-nums tracking-tight text-[#111C18] mt-1 whitespace-nowrap">
                      Rp 183.900.000
                    </p>
                  </div>
                  <div className="sm:text-right shrink-0">
                    <p className="text-xs text-[#52635B]">Target lunas</p>
                    <p className="text-sm font-semibold text-[#0F5132] mt-0.5 whitespace-nowrap">Februari 2029</p>
                  </div>
                </div>

                {/* Progress Bar */}
                <div>
                  <div className="flex items-center justify-between text-xs text-[#52635B] mb-1.5">
                    <span>Progres pelunasan</span>
                    <span className="font-mono font-semibold tabular-nums text-[#111C18]">30%</span>
                  </div>
                  <div className="w-full h-2 bg-[#EEF2F0] rounded-full overflow-hidden">
                    <div className="h-full w-[30%] bg-[#0F5132] rounded-full" />
                  </div>
                </div>

                {/* Minimal Payoff Curve Illustration */}
                <div className="pt-2">
                  <div className="flex items-center justify-between text-[11px] text-[#73847C] mb-2">
                    <span>Proyeksi penurunan saldo</span>
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-0.5 bg-[#94A3B8] inline-block" />
                        Minimum
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-0.5 bg-[#0F5132] inline-block" />
                        +Ekstra
                      </span>
                    </div>
                  </div>
                  <svg
                    viewBox="0 0 420 110"
                    className="w-full h-28"
                    role="img"
                    aria-label="Ilustrasi grafik percepatan pelunasan hutang"
                  >
                    <defs>
                      <linearGradient id="homeCurveFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={curveStroke} stopOpacity={isDark ? 0.28 : 0.16} />
                        <stop offset="100%" stopColor={curveStroke} stopOpacity="0.01" />
                      </linearGradient>
                    </defs>
                    <line x1="0" y1="25" x2="420" y2="25" stroke={isDark ? '#26332E' : '#EEF2F0'} strokeDasharray="3 3" />
                    <line x1="0" y1="60" x2="420" y2="60" stroke={isDark ? '#26332E' : '#EEF2F0'} strokeDasharray="3 3" />
                    <line x1="0" y1="95" x2="420" y2="95" stroke={isDark ? '#26332E' : '#E0E6E3'} />
                    <path
                      d="M 4 14 Q 170 28 395 95"
                      fill="none"
                      stroke={baseStroke}
                      strokeWidth="2"
                      strokeDasharray="5 4"
                    />
                    <path
                      d="M 4 14 Q 145 45 295 95 L 4 95 Z"
                      fill="url(#homeCurveFill)"
                    />
                    <path
                      d="M 4 14 Q 145 45 295 95"
                      fill="none"
                      stroke={curveStroke}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                    <circle cx="295" cy="95" r="4" fill={curveStroke} />
                  </svg>
                </div>

                {/* Key Snapshot Rows */}
                <div className="pt-4 border-t border-[#EEF2F0] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <p className="text-[#52635B]">Budget Harian Sehat</p>
                    <p className="text-base font-semibold tabular-nums text-[#0F5132] mt-0.5">
                      Rp 230.000 / hari
                    </p>
                  </div>
                  <div>
                    <p className="text-[#52635B]">Input Cepat via Chat</p>
                    <p className="text-sm font-medium text-[#111C18] mt-0.5 truncate">
                      "beli makanan 50rb pake gopay"
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Features Section */}
        <section id="fitur" className="border-t border-[#E0E6E3] bg-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20">
            <div className="max-w-2xl mb-12 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0F5132]">
                Fitur Lengkap
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111C18]">
                Semua yang dibutuhkan untuk menata cicilan dengan tenang
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-10">
              {FEATURES.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="space-y-2.5">
                    <div className="w-10 h-10 rounded-lg bg-[#E6F2EC] text-[#0F5132] flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-semibold text-[#111C18]">{item.title}</h3>
                    <p className="text-sm text-[#52635B] leading-relaxed">{item.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="cara-kerja" className="border-t border-[#E0E6E3] bg-[#F6F8F7]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20">
            <div className="max-w-2xl mb-12 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0F5132]">
                Cara Kerja
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111C18]">
                Mulai dalam tiga langkah sederhana
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {STEPS.map((step) => (
                <div
                  key={step.num}
                  className="pt-5 border-t-2 border-[#0F5132]/30 space-y-2"
                >
                  <p className="font-mono text-xs font-semibold text-[#0F5132]">{step.num}</p>
                  <h3 className="text-base font-semibold text-[#111C18]">{step.title}</h3>
                  <p className="text-sm text-[#52635B] leading-relaxed">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Privacy & Multi-User Section */}
        <section id="privasi" className="border-t border-[#E0E6E3] bg-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8">
              <div className="max-w-2xl space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#0F5132]">
                  Multi-Pengguna & Privasi
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111C18]">
                  Satu aplikasi, ruang data pribadi untuk setiap pengguna
                </h2>
                <p className="text-sm sm:text-base text-[#52635B] leading-relaxed">
                  Setiap akun Google mendapatkan penyimpanan cloud terpisah untuk hutang, dompet, transaksi chat, dan pengaturan gaji. Anda juga dapat mengekspor data dalam format JSON kapan saja untuk sinkronisasi ke aplikasi companion Rust lintas platform.
                </p>
              </div>

              <div className="shrink-0 flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={onGoToLogin}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>Masuk ke Akun Saya</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E0E6E3] bg-[#F6F8F7]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#73847C]">
          <p className="font-medium text-[#52635B]">
            Lunasi — Perencana Pelunasan Hutang & Arus Kas Pribadi
          </p>
          <div className="flex items-center gap-5">
            <a href="#fitur" className="hover:text-[#111C18] transition-colors">
              Fitur
            </a>
            <a href="#privasi" className="hover:text-[#111C18] transition-colors">
              Privasi
            </a>
            <button
              type="button"
              onClick={onGoToLogin}
              className="font-medium text-[#0F5132] hover:underline"
            >
              Masuk
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
