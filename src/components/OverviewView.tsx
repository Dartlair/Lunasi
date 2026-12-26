import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, CheckCircle2, ChevronRight, MessageSquarePlus, Wallet } from 'lucide-react';
import {
  AppTab,
  ComparisonSimulation,
  DailyBudgetPlan,
  DEBT_CATEGORY_LABELS,
  DebtCategory,
  DebtItem,
  DebtReminder,
  MilestoneItem,
  UserSettings,
  WalletItem,
} from '../types';
import {
  downsampleSeries,
  formatAxisIDR,
  formatDurationID,
  formatIDR,
  formatIDRCompact,
  formatPeriodLabel,
} from '../utils/debtMath';
import type { SpendingSnapshot } from '../utils/planningMath';
import { PayoffMilestoneTimeline } from './PayoffMilestoneTimeline';

interface OverviewViewProps {
  debts: DebtItem[];
  wallets: WalletItem[];
  todayTxCount: number;
  dailyBudget: DailyBudgetPlan;
  spending?: SpendingSnapshot;
  milestones: MilestoneItem[];
  settings: UserSettings;
  currentPeriodKey: string;
  reminders: DebtReminder[];
  comparison: ComparisonSimulation;
  isPreviewMode: boolean;
  isSignedIn: boolean;
  isDark?: boolean;
  onNavigate: (tab: AppTab) => void;
  onAddDebt: () => void;
  onPayDebt: (debt: DebtItem) => void;
  onLoadSampleData?: () => void;
}

const CATEGORY_COLORS_LIGHT: Record<DebtCategory, string> = {
  kpr: '#0F5132',
  kendaraan: '#2D6A4F',
  pinjaman: '#40916C',
  kartu_kredit: '#B45309',
  paylater: '#991B1B',
  lainnya: '#64748B',
};

const CATEGORY_COLORS_DARK: Record<DebtCategory, string> = {
  kpr: '#2FA872',
  kendaraan: '#42C48A',
  pinjaman: '#6ED9A6',
  kartu_kredit: '#F59E0B',
  paylater: '#F87171',
  lainnya: '#94A3B8',
};

export function OverviewView({
  debts,
  wallets,
  todayTxCount,
  dailyBudget,
  spending,
  milestones,
  settings,
  currentPeriodKey,
  reminders,
  comparison,
  isPreviewMode,
  isSignedIn,
  isDark = false,
  onNavigate,
  onAddDebt,
  onPayDebt,
  onLoadSampleData,
}: OverviewViewProps) {
  const CATEGORY_COLORS = isDark ? CATEGORY_COLORS_DARK : CATEGORY_COLORS_LIGHT;
  const chartColors = {
    grid: isDark ? '#26332E' : '#E8ECEA',
    axis: isDark ? '#26332E' : '#E0E6E3',
    tick: isDark ? '#A1B0A9' : '#52635B',
    tickStrong: isDark ? '#E9F0EC' : '#111C18',
    primary: isDark ? '#42C48A' : '#0F5132',
    baseline: isDark ? '#64748B' : '#94A3B8',
    tooltipBg: isDark ? '#141C19' : '#FFFFFF',
    tooltipBorder: isDark ? '#31423B' : '#E0E6E3',
    tooltipText: isDark ? '#E9F0EC' : '#111C18',
  };
  const activeDebts = debts.filter((d) => d.status === 'aktif' && d.principalRemaining > 0);
  const deferredCount = activeDebts.filter((d) => d.paymentPriority === 'ditunda').length;
  const totalRemaining = activeDebts.reduce((sum, d) => sum + d.principalRemaining, 0);
  const totalOriginal = debts.reduce(
    (sum, d) => sum + Math.max(d.principalOriginal, d.principalRemaining),
    0,
  );
  const totalPaidPrincipal = Math.max(0, totalOriginal - totalRemaining);
  const progressPct = totalOriginal > 0 ? Math.min(100, Math.round((totalPaidPrincipal / totalOriginal) * 100)) : 0;

  const monthlyObligation = activeDebts
    .filter((d) => d.paymentPriority !== 'ditunda')
    .reduce((sum, d) => sum + d.monthlyPayment, 0);
  const totalLiquid = wallets.reduce((sum, w) => sum + w.balance, 0);

  const urgentReminders = reminders.filter(
    (r) => r.urgency === 'terlambat' || r.urgency === 'hari_ini' || r.urgency === 'segera',
  );
  const paidCount = reminders.filter((r) => r.isPaidThisMonth).length;
  const totalScheduled = reminders.filter((r) => r.urgency !== 'ditunda').length;

  const chartData = downsampleSeries(comparison.chartSeries, 28);

  const categoryTotalsMap = new Map<DebtCategory, number>();
  for (const d of activeDebts) {
    categoryTotalsMap.set(d.category, (categoryTotalsMap.get(d.category) ?? 0) + d.principalRemaining);
  }
  const categoryBreakdown = Array.from(categoryTotalsMap.entries())
    .map(([category, amount]) => ({
      category,
      name: DEBT_CATEGORY_LABELS[category],
      amount,
      color: CATEGORY_COLORS[category],
    }))
    .sort((a, b) => b.amount - a.amount);

  if (debts.length === 0) {
    return (
      <div className="bg-white border border-[#E0E6E3] rounded-xl p-10 text-center max-w-2xl mx-auto mt-6">
        <h2 className="text-xl font-semibold text-[#111C18] mb-2">
          Belum ada catatan hutang
        </h2>
        <p className="text-sm text-[#52635B] leading-relaxed mb-6">
          Mulai catat rincian hutang bulanan Anda untuk melihat total sisa hutang, dompet, grafik pelunasan otomatis, milestones bebas hutang, dan simulasi budget harian sehat.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onAddDebt}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg transition-colors whitespace-nowrap"
          >
            Tambah Hutang Pertama
          </button>
          {isSignedIn && onLoadSampleData && (
            <button
              type="button"
              onClick={onLoadSampleData}
              className="px-5 py-2.5 text-sm font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg transition-colors whitespace-nowrap"
            >
              Muat Contoh Data
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Daily Expense/Income Reminder Banner */}
      {settings.dailyReminderEnabled && todayTxCount === 0 && (
        <div className="bg-[#E6F2EC] border border-[#0F5132]/20 rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-[#111C18]">
            <strong>Pengingat harian ({settings.dailyReminderTime}):</strong> Belum ada pengeluaran atau pemasukan yang dicatat hari ini.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('dompet')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            Catat via Chat
          </button>
        </div>
      )}

      {/* Primary Hero Panel: Total Sisa Hutang */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div className="space-y-2">
            <p className="text-sm text-[#52635B]">
              {settings.displayName ? `Halo, ${settings.displayName} · ` : ''}
              Total sisa hutang aktif · {activeDebts.length - deferredCount} cicilan utama
              {deferredCount > 0 ? ` · ${deferredCount} ditunda sementara` : ''}
            </p>
            <h2
              data-testid="total-debt-amount"
              className="text-4xl sm:text-5xl font-bold tabular-nums tracking-tight text-[#111C18]"
            >
              {formatIDR(totalRemaining)}
            </h2>
            <p className="text-sm text-[#52635B]">
              Sudah dilunasi{' '}
              <span className="tabular-nums font-semibold text-[#0F5132]">
                {formatIDR(totalPaidPrincipal)}
              </span>{' '}
              dari total awal{' '}
              <span className="tabular-nums">{formatIDR(totalOriginal)}</span>
            </p>
          </div>

          <div className="lg:text-right space-y-1 shrink-0">
            <p className="text-xs text-[#52635B]">
              {settings.extraMonthlyBudget > 0
                ? `Prediksi bebas hutang (+${formatIDRCompact(settings.extraMonthlyBudget)}/bln)`
                : 'Prediksi bebas hutang (cicilan minimum)'}
            </p>
            <p className="text-xl font-semibold text-[#0F5132]">
              {comparison.accelerated.payoffDateLabel}
            </p>
            {comparison.monthsSaved > 0 && (
              <p className="text-xs text-[#52635B]">
                Lebih cepat {formatDurationID(comparison.monthsSaved)} · Hemat bunga{' '}
                <span className="tabular-nums font-semibold text-[#0F5132]">
                  {formatIDRCompact(comparison.interestSaved)}
                </span>
              </p>
            )}
          </div>
        </div>

        <div className="mt-6">
          <div className="flex items-center justify-between text-xs text-[#52635B] mb-2">
            <span>Progres pelunasan keseluruhan</span>
            <span className="font-mono tabular-nums font-semibold text-[#111C18]">
              {progressPct}%
            </span>
          </div>
          <div className="w-full h-2.5 bg-[#EEF2F0] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#0F5132] rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs text-[#73847C]">
            {progressPct >= 50
              ? 'Lebih dari setengah perjalanan sudah terlewati. Pertahankan ritme yang nyaman.'
              : 'Setiap langkah kecil tetap berarti. Fokus pada satu cicilan utama pada satu waktu.'}
          </p>
        </div>
      </section>

      {/* 4-Column KPI Strip: Now integrates Dompet + Daily Healthy Budget */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('dompet')}
          className="text-left bg-white border border-[#E0E6E3] hover:border-[#0F5132]/40 rounded-xl p-5 transition-colors"
        >
          <p className="text-xs text-[#52635B] mb-1.5 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-[#0F5132]" />
            Saldo Dompet Likuid
          </p>
          <p className="text-2xl font-semibold tabular-nums tracking-tight text-[#111C18]">
            {formatIDR(totalLiquid)}
          </p>
          <p className="text-xs text-[#73847C] mt-1.5">
            {wallets.length} akun · Catat transaksi via chat
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('simulasi')}
          className="text-left bg-white border border-[#E0E6E3] hover:border-[#0F5132]/40 rounded-xl p-5 transition-colors"
        >
          <p className="text-xs text-[#52635B] mb-1.5">Budget Harian Sehat</p>
          <p
            className={`text-2xl font-semibold tabular-nums tracking-tight ${
              dailyBudget.healthStatus === 'terjepit'
                ? 'text-[#9A5B13]'
                : dailyBudget.healthStatus === 'ketat'
                ? 'text-[#92400E]'
                : 'text-[#0F5132]'
            }`}
          >
            {formatIDR(dailyBudget.recommendedDailyBudget)}
          </p>
          <p className="text-xs text-[#73847C] mt-1.5">
            {dailyBudget.healthStatus === 'sehat'
              ? 'Ruang napas: Sehat / hari'
              : dailyBudget.healthStatus === 'ketat'
              ? 'Ruang napas: Ketat / hari'
              : 'Perlu penyesuaian pelan-pelan'}
          </p>
        </button>

        <div className="bg-white border border-[#E0E6E3] rounded-xl p-5">
          <p className="text-xs text-[#52635B] mb-1.5">Cicilan Minimum / Bulan</p>
          <p className="text-2xl font-semibold tabular-nums tracking-tight text-[#111C18]">
            {formatIDR(monthlyObligation)}
          </p>
          <p className="text-xs text-[#73847C] mt-1.5">
            Terbayar {paidCount}/{totalScheduled} · {formatPeriodLabel(currentPeriodKey, false)}
          </p>
        </div>

        <div className="bg-white border border-[#E0E6E3] rounded-xl p-5">
          <p className="text-xs text-[#52635B] mb-1.5">Total Penghematan Bunga</p>
          <p className="text-2xl font-semibold tabular-nums tracking-tight text-[#0F5132]">
            {formatIDRCompact(comparison.interestSaved)}
          </p>
          <p className="text-xs text-[#73847C] mt-1.5">
            {comparison.monthsSaved > 0
              ? `Lebih cepat ${formatDurationID(comparison.monthsSaved)}`
              : 'Tambah ekstra di Simulasi'}
          </p>
        </div>
      </section>

      {/* Compact Daily Spending & Emergency Fund Progress Strip */}
      {(spending || (settings.emergencyFundGoal ?? 0) > 0) && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {spending && (
            <button
              type="button"
              onClick={() => onNavigate('dompet')}
              className="text-left bg-white border border-[#E0E6E3] hover:border-[#0F5132]/40 rounded-xl px-5 py-4 space-y-2 transition-colors"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#111C18]">Terpakai Hari Ini vs Budget</span>
                <span className="font-mono tabular-nums text-[#52635B]">
                  {formatIDR(spending.todayExpense)} / {formatIDR(spending.dailyBudgetLimit)}
                </span>
              </div>
              <div className="w-full h-2 bg-[#EEF2F0] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, spending.todayUsagePercent)}%`,
                    backgroundColor:
                      spending.todayStatus === 'melebihi'
                        ? '#B45309'
                        : spending.todayStatus === 'mendekati'
                        ? '#C27803'
                        : '#0F5132',
                  }}
                />
              </div>
              <p className="text-[11px] text-[#73847C]">
                {spending.todayRemaining >= 0
                  ? `Sisa nyaman hari ini ${formatIDR(spending.todayRemaining)}`
                  : `Di atas rencana hari ini ${formatIDR(Math.abs(spending.todayRemaining))}`}
                {' · '}Pengeluaran bulan ini {formatIDRCompact(spending.monthExpense)}
              </p>
            </button>
          )}

          {(settings.emergencyFundGoal ?? 0) > 0 && (() => {
            const goal = settings.emergencyFundGoal ?? 0;
            const current = settings.emergencyFundCurrent ?? 0;
            const pct = Math.min(100, Math.round((current / goal) * 100));
            return (
              <button
                type="button"
                onClick={() => onNavigate('simulasi')}
                className="text-left bg-white border border-[#E0E6E3] hover:border-[#0F5132]/40 rounded-xl px-5 py-4 space-y-2 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#111C18]">Target Dana Darurat</span>
                  <span className="font-mono tabular-nums text-[#52635B]">
                    {formatIDRCompact(current)} / {formatIDRCompact(goal)} ({pct}%)
                  </span>
                </div>
                <div className="w-full h-2 bg-[#EEF2F0] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0F5132] rounded-full transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="text-[11px] text-[#73847C]">
                  {current >= goal
                    ? 'Target dana darurat sudah tercapai'
                    : `Kurang ${formatIDRCompact(goal - current)} lagi menuju target aman`}
                </p>
              </button>
            );
          })()}
        </section>
      )}

      {/* Main Chart + Upcoming Reminders 2-column split */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-8 bg-white border border-[#E0E6E3] rounded-xl p-6 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
            <div>
              <h3 className="text-base font-semibold text-[#111C18]">
                Grafik Proyeksi Pelunasan Hutang
              </h3>
              <p className="text-xs text-[#52635B] mt-0.5">
                Perbandingan cicilan minimum dibanding dengan tambahan ekstra bulanan
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#52635B] shrink-0">
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="inline-block w-3 h-0.5 bg-[#94A3B8]" />
                Minimum
              </span>
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="inline-block w-3 h-0.5 bg-[#0F5132]" />
                Dengan Ekstra
              </span>
            </div>
          </div>

          <div className="flex-1 min-h-[280px] w-full">
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={chartData} margin={{ top: 8, right: 16, left: 6, bottom: 4 }}>
                <defs>
                  <linearGradient id="lunasiAccGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={chartColors.primary} stopOpacity={isDark ? 0.28 : 0.18} />
                    <stop offset="95%" stopColor={chartColors.primary} stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: chartColors.tick }}
                  axisLine={{ stroke: chartColors.axis }}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  tickFormatter={(v) => formatAxisIDR(Number(v))}
                  tick={{ fontSize: 11, fill: chartColors.tick, fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={74}
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatIDR(Number(value ?? 0)),
                    name === 'baselineBalance' ? 'Cicilan Minimum' : 'Dengan Ekstra',
                  ]}
                  contentStyle={{
                    borderRadius: 10,
                    border: `1px solid ${chartColors.tooltipBorder}`,
                    fontSize: 12,
                    backgroundColor: chartColors.tooltipBg,
                    color: chartColors.tooltipText,
                  }}
                  labelStyle={{ color: chartColors.tooltipText }}
                  itemStyle={{ color: chartColors.tooltipText }}
                />
                <Area
                  type="monotone"
                  dataKey="baselineBalance"
                  stroke={chartColors.baseline}
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  fill="transparent"
                />
                <Area
                  type="monotone"
                  dataKey="acceleratedBalance"
                  stroke={chartColors.primary}
                  strokeWidth={2.5}
                  fill="url(#lunasiAccGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 pt-4 border-t border-[#EEF2F0] flex flex-wrap items-center justify-between gap-3 text-xs text-[#52635B]">
            <span>
              Total bunga tanpa ekstra:{' '}
              <strong className="tabular-nums text-[#111C18]">
                {formatIDR(comparison.baseline.totalInterest)}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => onNavigate('simulasi')}
              className="inline-flex items-center gap-1 font-medium text-[#0F5132] hover:underline whitespace-nowrap"
            >
              Lihat simulasi & budget harian
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Reminders Panel */}
        <div className="xl:col-span-4 bg-white border border-[#E0E6E3] rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-semibold text-[#111C18]">
                Pengingat Terdekat
              </h3>
              <p className="text-xs text-[#52635B] mt-0.5">
                {formatPeriodLabel(currentPeriodKey, true)} · H-{settings.reminderLeadDays}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('pengingat')}
              className="text-xs font-medium text-[#0F5132] hover:underline whitespace-nowrap shrink-0"
            >
              Lihat semua
            </button>
          </div>

          <div className="flex-1 divide-y divide-[#EEF2F0]">
            {urgentReminders.length === 0 ? (
              <div className="py-8 text-center">
                <CheckCircle2 className="w-7 h-7 text-[#0F5132] mx-auto mb-2" />
                <p className="text-sm font-medium text-[#111C18]">
                  Tidak ada tagihan mendesak
                </p>
                <p className="text-xs text-[#52635B] mt-1">
                  Semua cicilan dalam rentang pengingat sudah aman.
                </p>
              </div>
            ) : (
              urgentReminders.slice(0, 4).map((r) => {
                const statusText =
                  r.urgency === 'terlambat'
                    ? `Lewat ${Math.abs(r.daysUntilDue)} hari · atur ulang`
                    : r.urgency === 'hari_ini'
                    ? 'Jatuh tempo hari ini'
                    : `H-${r.daysUntilDue}`;
                const statusColor =
                  r.urgency === 'terlambat' ? 'text-[#9A5B13]' : 'text-[#92400E]';
                return (
                  <div key={r.debt.id} className="py-3.5 first:pt-1 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#111C18] truncate">
                        {r.debt.name}
                      </p>
                      <p className="text-xs text-[#52635B] mt-0.5">
                        <span className={`font-medium ${statusColor}`}>{statusText}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">
                          {formatIDR(r.debt.monthlyPayment)}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onPayDebt(r.debt)}
                      className="px-3 py-1.5 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      Bayar
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {isPreviewMode && (
            <p className="mt-4 pt-3 border-t border-[#EEF2F0] text-xs text-[#73847C]">
              Menampilkan data contoh. Masuk dengan Google agar data tersimpan aman di akun Anda.
            </p>
          )}
        </div>
      </section>

      {/* Compact Payoff Span Timeline & Milestones */}
      <PayoffMilestoneTimeline
        debts={debts}
        comparison={comparison}
        milestones={milestones}
        currentPeriodKey={currentPeriodKey}
        isDark={isDark}
        compact
        onViewFull={() => onNavigate('simulasi')}
      />

      {/* Bottom Split: Category Breakdown + Active Debts Summary */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-5 bg-white border border-[#E0E6E3] rounded-xl p-6">
          <h3 className="text-base font-semibold text-[#111C18] mb-1">
            Komposisi Sisa Hutang
          </h3>
          <p className="text-xs text-[#52635B] mb-4">Berdasarkan kategori pinjaman</p>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart
                data={categoryBreakdown}
                layout="vertical"
                margin={{ top: 0, right: 32, left: 4, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v) => formatAxisIDR(Number(v))}
                  tick={{ fontSize: 11, fill: chartColors.tick, fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  tick={{ fontSize: 12, fill: chartColors.tickStrong }}
                  axisLine={false}
                  tickLine={false}
                  width={120}
                />
                <Tooltip
                  formatter={(value: unknown) => [formatIDR(Number(value ?? 0)), 'Sisa Pokok']}
                  contentStyle={{
                    borderRadius: 10,
                    border: `1px solid ${chartColors.tooltipBorder}`,
                    fontSize: 12,
                    backgroundColor: chartColors.tooltipBg,
                    color: chartColors.tooltipText,
                  }}
                  labelStyle={{ color: chartColors.tooltipText }}
                  itemStyle={{ color: chartColors.tooltipText }}
                />
                <Bar dataKey="amount" radius={[0, 6, 6, 0]} barSize={20}>
                  {categoryBreakdown.map((entry) => (
                    <Cell key={entry.category} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-7 bg-white border border-[#E0E6E3] rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-semibold text-[#111C18]">
                Urutan Prioritas Pelunasan
              </h3>
              <p className="text-xs text-[#52635B] mt-0.5">
                Metode {settings.strategy === 'avalanche' ? 'Avalanche (bunga tertinggi)' : 'Snowball (saldo terkecil)'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('hutang')}
              className="text-xs font-medium text-[#0F5132] hover:underline whitespace-nowrap shrink-0"
            >
              Kelola hutang
            </button>
          </div>

          <div className="overflow-x-auto -mx-2 px-2">
            <table className="w-full text-sm border-separate border-spacing-y-1">
              <thead>
                <tr className="text-[11px] text-[#73847C] font-medium">
                  <th className="py-2 px-2.5 text-left font-medium w-9">#</th>
                  <th className="py-2 px-2 text-left font-medium">Nama Hutang</th>
                  <th className="py-2 px-2.5 text-right font-medium">Bunga</th>
                  <th className="py-2 px-2.5 text-right font-medium">Cicilan / bln</th>
                  <th className="py-2 px-2.5 text-right font-medium">Sisa Pokok</th>
                  <th className="py-2 px-2 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {[...activeDebts]
                  .sort((a, b) =>
                    settings.strategy === 'avalanche'
                      ? b.annualInterestRate - a.annualInterestRate
                      : a.principalRemaining - b.principalRemaining,
                  )
                  .slice(0, 5)
                  .map((debt, idx) => {
                    const isFirstFocus = idx === 0;
                    const sharePct =
                      totalRemaining > 0
                        ? Math.max(1, Math.round((debt.principalRemaining / totalRemaining) * 100))
                        : 0;
                    return (
                      <tr
                        key={debt.id}
                        className={`transition-colors duration-150 ${
                          isFirstFocus
                            ? 'priority-focus-row'
                            : 'hover:bg-[#F3F6F4]'
                        }`}
                      >
                        <td className="py-3 px-2.5 rounded-l-lg align-middle">
                          <span
                            className={`font-mono tabular-nums text-xs font-semibold ${
                              isFirstFocus ? 'text-[#0F5132]' : 'text-[#73847C]'
                            }`}
                          >
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                        </td>
                        <td className="py-3 px-2 align-middle min-w-[160px]">
                          <button
                            type="button"
                            onClick={() => onNavigate('hutang')}
                            className="font-medium text-[#111C18] hover:text-[#0F5132] hover:underline leading-snug text-left"
                          >
                            {debt.name}
                          </button>
                          <p className="text-xs text-[#73847C] mt-0.5 leading-snug">
                            {DEBT_CATEGORY_LABELS[debt.category]} · Tgl {debt.dueDay} · {sharePct}% sisa
                            {isFirstFocus && (
                              <span className="text-[#0F5132] font-medium"> · Fokus saat ini</span>
                            )}
                          </p>
                        </td>
                        <td className="py-3 px-2.5 text-right font-mono tabular-nums text-xs text-[#52635B] whitespace-nowrap align-middle">
                          {debt.annualInterestRate.toFixed(1)}%
                        </td>
                        <td className="py-3 px-2.5 text-right font-mono tabular-nums text-xs text-[#111C18] whitespace-nowrap align-middle">
                          {formatIDR(debt.monthlyPayment)}
                        </td>
                        <td className="py-3 px-2.5 text-right font-mono tabular-nums text-sm font-medium text-[#111C18] whitespace-nowrap align-middle">
                          {formatIDR(debt.principalRemaining)}
                        </td>
                        <td className="py-3 px-2 rounded-r-lg text-right align-middle whitespace-nowrap">
                          <button
                            type="button"
                            data-testid={`priority-pay-${idx}`}
                            onClick={() => onPayDebt(debt)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                              isFirstFocus
                                ? 'bg-[#0F5132] hover:bg-[#0B3E26] text-white'
                                : 'bg-[#E6F2EC] hover:bg-[#D4E9DE] text-[#0F5132]'
                            }`}
                          >
                            Bayar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
