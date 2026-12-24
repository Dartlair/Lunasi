import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { AntiSqueezePlan, AppTab, UserSettings } from '../types';
import { formatIDR } from '../utils/debtMath';

interface StrategyViewProps {
  plan: AntiSqueezePlan;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onNavigate: (tab: AppTab) => void;
}

export function StrategyView({
  plan,
  settings,
  onUpdateSettings,
  onNavigate,
}: StrategyViewProps) {
  const statusCopy = {
    aman: {
      title: 'Arus kas bulanan aman',
      desc: 'Saldo dompet dan sisa gaji mencukupi seluruh cicilan tanpa mengganggu kebutuhan harian.',
      tone: 'text-[#0F5132]',
      Icon: ShieldCheck,
    },
    waspada: {
      title: 'Perlu pengaturan ekstra hati-hati',
      desc: 'Beban cicilan atau target ekstra cukup padat. Pisahkan pos tagihan tepat saat gajian.',
      tone: 'text-[#92400E]',
      Icon: AlertTriangle,
    },
    terjepit: {
      title: 'Perlu ruang napas tambahan bulan ini',
      desc: 'Beban cicilan cukup padat dibanding kas saat ini. Anda bisa menurunkan ekstra sementara atau menandai hutang fleksibel sebagai Ditunda.',
      tone: 'text-[#9A5B13]',
      Icon: AlertTriangle,
    },
  }[plan.safetyStatus];

  const StatusIcon = statusCopy.Icon;

  return (
    <div className="space-y-6">
      {/* Safety Status Hero */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2">
              <StatusIcon className={`w-5 h-5 ${statusCopy.tone}`} />
              <h2 className={`text-xl font-semibold ${statusCopy.tone}`}>
                {statusCopy.title}
              </h2>
            </div>
            <p className="text-sm text-[#52635B] max-w-2xl leading-relaxed">
              {statusCopy.desc}
            </p>
          </div>

          <div className="shrink-0 flex flex-wrap gap-3">
            <div>
              <label htmlFor="strat-payday" className="block text-xs font-medium text-[#52635B] mb-1">
                Tanggal Gajian
              </label>
              <input
                id="strat-payday"
                type="number"
                min={1}
                max={31}
                value={settings.paydayDay}
                onChange={(e) =>
                  onUpdateSettings({
                    paydayDay: Math.min(31, Math.max(1, Number(e.target.value) || 25)),
                  })
                }
                className="w-24 px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="strat-add-day" className="block text-xs font-medium text-[#52635B] mb-1">
                Tgl Penghasilan Tambahan
              </label>
              <input
                id="strat-add-day"
                type="number"
                min={1}
                max={31}
                value={settings.additionalIncomeDay ?? settings.paydayDay ?? 25}
                onChange={(e) =>
                  onUpdateSettings({
                    additionalIncomeDay: Math.min(31, Math.max(1, Number(e.target.value) || 1)),
                  })
                }
                className="w-24 px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg"
              />
            </div>
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-[#EEF2F0] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <p className="text-xs text-[#52635B]">Saldo Dompet Likuid</p>
            <p className="text-xl font-semibold tabular-nums text-[#111C18] mt-1">
              {formatIDR(plan.totalLiquidBalance)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#52635B]">Tagihan Tersisa Bulan Ini</p>
            <p className="text-xl font-semibold tabular-nums text-[#111C18] mt-1">
              {formatIDR(plan.unpaidBillsThisMonth)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#52635B]">Bantalan Kas Setelah Tagihan</p>
            <p
              className={`text-xl font-semibold tabular-nums mt-1 ${
                plan.liquidityGap >= 0 ? 'text-[#0F5132]' : 'text-[#9A5B13]'
              }`}
            >
              {formatIDR(plan.liquidityGap)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#52635B]">Batas Ekstra Aman / Bulan</p>
            <p className="text-xl font-semibold tabular-nums text-[#0F5132] mt-1">
              {formatIDR(plan.safeMaxExtraPayment)}
            </p>
          </div>
        </div>
      </section>

      {/* Weekly Cashflow Calendar */}
      <section className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-[#111C18]">
            Pembagian Beban Tagihan per Minggu
          </h3>
          <p className="text-xs text-[#52635B] mt-0.5">
            Agar tidak terjepit di akhir bulan, pisahkan dana untuk setiap minggu segera setelah gajian (tanggal {settings.paydayDay}).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {plan.weeks.map((week) => (
            <div
              key={week.weekNumber}
              className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                week.isPaydayWeek ? 'border-[#0F5132]' : 'border-[#E0E6E3]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <p className="text-sm font-semibold text-[#111C18]">{week.label}</p>
                    <p className="text-xs text-[#73847C]">{week.dayRange}</p>
                  </div>
                  {week.isPaydayWeek && (
                    <span className="text-[11px] font-medium text-[#0F5132]">
                      Pekan Gajian
                    </span>
                  )}
                </div>

                {week.debts.length === 0 ? (
                  <p className="text-xs text-[#73847C] py-3">
                    Tidak ada jatuh tempo di pekan ini.
                  </p>
                ) : (
                  <div className="divide-y divide-[#EEF2F0]">
                    {week.debts.map((d) => (
                      <div key={d.id} className="py-2.5 space-y-0.5 text-xs">
                        <p className="font-medium text-[#111C18] leading-snug">{d.name}</p>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#73847C]">Jatuh tempo tgl {d.dueDay}</span>
                          <span className="font-mono tabular-nums text-[#52635B] shrink-0">
                            {formatIDR(d.monthlyPayment)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-[#EEF2F0] flex items-center justify-between text-xs">
                <span className="text-[#52635B]">Subtotal</span>
                <span className="font-mono font-semibold tabular-nums text-[#111C18]">
                  {formatIDR(week.subtotal)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Recommendations */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#111C18]">
              Langkah Strategis Anti-Terjepit
            </h3>
            <p className="text-xs text-[#52635B] mt-0.5">
              Rekomendasi otomatis berdasarkan saldo dompet, rasio cicilan ({plan.dtiRatio}%), dan batas kebutuhan pokok sehat ({formatIDR(plan.minimumHealthyLivingFloor)}/bln).
            </p>
          </div>
          {settings.extraMonthlyBudget > plan.safeMaxExtraPayment && (
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ extraMonthlyBudget: plan.safeMaxExtraPayment })
              }
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg whitespace-nowrap shrink-0"
            >
              Terapkan Ekstra Aman
            </button>
          )}
        </div>

        <div className="divide-y divide-[#EEF2F0]">
          {plan.recommendations.map((rec) => {
            const isCaution = /negosiasi|celah likuiditas|batas ekstra aman agar|pisahkan dana/i.test(
              rec.title,
            );
            return (
              <div key={rec.title} className="py-4 first:pt-1 last:pb-1 flex items-start gap-3">
                {isCaution ? (
                  <AlertTriangle className="w-4 h-4 text-[#92400E] shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[#0F5132] shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#111C18]">{rec.title}</p>
                  <p className="text-sm text-[#52635B] leading-relaxed">{rec.detail}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="pt-3 border-t border-[#EEF2F0] flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('simulasi')}
            className="px-4 py-2 text-xs font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg"
          >
            Sesuaikan Budget Harian & Simulasi
          </button>
          <button
            type="button"
            onClick={() => onNavigate('dompet')}
            className="px-4 py-2 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg"
          >
            Cek Saldo Dompet
          </button>
        </div>
      </section>

      {/* Provider-specific Payment Strategy Rules */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#111C18]">
              Aturan Strategi per Penyedia Pinjaman
            </h3>
            <p className="text-xs text-[#52635B] mt-0.5">
              Sesuaikan cara percepatan agar tidak bertabrakan dengan batas pembayaran di masing-masing aplikasi.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('simulasi')}
            className="px-3.5 py-2 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg whitespace-nowrap shrink-0"
          >
            Simulasikan di Bayar Awal
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#F9FBFA] border border-[#E0E6E3] rounded-lg p-4 space-y-1.5">
            <p className="text-sm font-semibold text-[#111C18]">
              SeaBank Pinjam · 1× / Bulan atau Lunas Total
            </p>
            <p className="text-xs text-[#52635B] leading-relaxed">
              Tidak bisa bayar dobel atau cicilan parsial di bulan yang sama. Bayar 1× cicilan normal sesuai jadwal, lalu kumpulkan dana ekstra di tabungan terpisah (bisa manfaatkan bunga harian) sampai cukup untuk <strong>pelunasan total</strong> sekaligus.
            </p>
          </div>

          <div className="bg-[#F9FBFA] border border-[#E0E6E3] rounded-lg p-4 space-y-1.5">
            <p className="text-sm font-semibold text-[#111C18]">
              SPinjam · Bayar Beberapa Bulan Sekaligus
            </p>
            <p className="text-xs text-[#52635B] leading-relaxed">
              Mendukung pembayaran di depan dalam kelipatan cicilan bulanan (2×, 3×, dst.). Jadikan target utama saat ada sisa gaji atau bonus agar jadwal bulan berikutnya lebih ringan dan aman.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
