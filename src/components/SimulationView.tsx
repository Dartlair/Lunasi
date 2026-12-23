import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, ChevronDown, ChevronUp, FileText, Flag } from 'lucide-react';
import {
  DailyBudgetPlan,
  DebtItem,
  MilestoneItem,
  PayoffStrategy,
  UserSettings,
} from '../types';
import {
  comparePayoffStrategies,
  downsampleSeries,
  formatAxisIDR,
  formatDurationID,
  formatIDR,
  formatIDRCompact,
  parseNumericInput,
} from '../utils/debtMath';
import { buildDebtMilestones, calculateHealthyDailyBudget } from '../utils/planningMath';

interface SimulationViewProps {
  debts: DebtItem[];
  settings: UserSettings;
  isDark?: boolean;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onOpenReport?: () => void;
}

export function SimulationView({
  debts,
  settings,
  isDark = false,
  onUpdateSettings,
  onOpenReport,
}: SimulationViewProps) {
  const chartColors = {
    grid: isDark ? '#26332E' : '#E8ECEA',
    axis: isDark ? '#26332E' : '#E0E6E3',
    tick: isDark ? '#A1B0A9' : '#52635B',
    primary: isDark ? '#42C48A' : '#0F5132',
    baseline: isDark ? '#64748B' : '#94A3B8',
    tooltipBg: isDark ? '#141C19' : '#FFFFFF',
    tooltipBorder: isDark ? '#31423B' : '#E0E6E3',
    tooltipText: isDark ? '#E9F0EC' : '#111C18',
  };
  const [lumpSumAmount, setLumpSumAmount] = useState(0);
  const [lumpSumMonthIndex, setLumpSumMonthIndex] = useState(3);
  const [showSchedule, setShowSchedule] = useState(false);

  const activeDebts = useMemo(
    () =>
      debts.filter(
        (d) =>
          d.status === 'aktif' &&
          d.principalRemaining > 0 &&
          d.paymentPriority !== 'ditunda',
      ),
    [debts],
  );
  const totalMinPayments = activeDebts.reduce((sum, d) => sum + d.monthlyPayment, 0);
  const totalIncome = settings.monthlySalary + settings.additionalIncome;
  const availableSurplus =
    totalIncome - settings.livingExpenses - settings.emergencySavings - totalMinPayments;
  const maxSafeExtra = Math.max(
    5_000_000,
    Math.max(0, availableSurplus) * 1.5,
    settings.extraMonthlyBudget,
  );
  const sliderMax = Math.ceil(maxSafeExtra / 500_000) * 500_000;

  const comparison = useMemo(
    () =>
      comparePayoffStrategies(
        debts,
        settings.extraMonthlyBudget,
        settings.strategy,
        lumpSumAmount,
        lumpSumMonthIndex,
      ),
    [debts, settings.extraMonthlyBudget, settings.strategy, lumpSumAmount, lumpSumMonthIndex],
  );

  const dailyBudget: DailyBudgetPlan = useMemo(
    () => calculateHealthyDailyBudget(debts, settings),
    [debts, settings],
  );

  const milestones: MilestoneItem[] = useMemo(
    () => buildDebtMilestones(debts, comparison),
    [debts, comparison],
  );

  const chartData = downsampleSeries(comparison.chartSeries, 36);

  const handleNumberField = (key: keyof UserSettings, raw: string) => {
    const num = parseNumericInput(raw);
    onUpdateSettings({ [key]: num } as Partial<UserSettings>);
  };

  return (
    <div className="space-y-6">
      {/* Salary & Monthly Cashflow Input */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="text-lg font-semibold text-[#111C18]">
              Gaji & Kapasitas Arus Kas Bulanan
            </h2>
            <p className="text-sm text-[#52635B] mt-0.5">
              Masukkan penghasilan dan pengeluaran rutin untuk menghitung budget hidup harian sehat dan batas ekstra aman.
            </p>
          </div>
          <div className="md:text-right shrink-0 space-y-2">
            <div>
              <p className="text-xs text-[#52635B]">Ruang napas untuk ekstra</p>
              <p
                className={`text-2xl font-bold tabular-nums ${
                  availableSurplus >= 0 ? 'text-[#0F5132]' : 'text-[#9A5B13]'
                }`}
              >
                {formatIDR(availableSurplus)}
              </p>
            </div>
            {onOpenReport && (
              <button
                type="button"
                onClick={onOpenReport}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg transition-colors whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" />
                Laporan Kreditur
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="sim-salary" className="block text-xs font-medium text-[#111C18] mb-1.5">
              Gaji Bersih / Bulan (Rp)
            </label>
            <input
              id="sim-salary"
              type="text"
              inputMode="numeric"
              value={String(settings.monthlySalary)}
              onChange={(e) => handleNumberField('monthlySalary', e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
            <p className="mt-1 text-xs text-[#73847C] font-mono tabular-nums">
              {formatIDR(settings.monthlySalary)}
            </p>
          </div>

          <div>
            <label htmlFor="sim-add-income" className="block text-xs font-medium text-[#111C18] mb-1.5">
              Pendapatan Tambahan (Rp)
            </label>
            <input
              id="sim-add-income"
              type="text"
              inputMode="numeric"
              value={String(settings.additionalIncome)}
              onChange={(e) => handleNumberField('additionalIncome', e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
            <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[#73847C]">
              <span className="font-mono tabular-nums">{formatIDR(settings.additionalIncome)}</span>
              <label className="inline-flex items-center gap-1.5 shrink-0">
                <span>Tgl</span>
                <input
                  id="sim-add-income-day"
                  type="number"
                  min={1}
                  max={31}
                  aria-label="Tanggal terima pendapatan tambahan"
                  value={settings.additionalIncomeDay ?? settings.paydayDay ?? 25}
                  onChange={(e) =>
                    onUpdateSettings({
                      additionalIncomeDay: Math.min(31, Math.max(1, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-12 px-1.5 py-0.5 text-xs font-mono tabular-nums text-[#111C18] border border-[#D4DCD8] rounded bg-white text-center"
                />
              </label>
            </div>
          </div>

          <div>
            <label htmlFor="sim-expenses" className="block text-xs font-medium text-[#111C18] mb-1.5">
              Pengeluaran Pokok (Rp)
            </label>
            <input
              id="sim-expenses"
              type="text"
              inputMode="numeric"
              value={String(settings.livingExpenses)}
              onChange={(e) => handleNumberField('livingExpenses', e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
            <p className="mt-1 text-xs text-[#73847C] font-mono tabular-nums">
              {formatIDR(settings.livingExpenses)}
            </p>
          </div>

          <div>
            <label htmlFor="sim-emergency" className="block text-xs font-medium text-[#111C18] mb-1.5">
              Tabungan / Dana Darurat (Rp)
            </label>
            <input
              id="sim-emergency"
              type="text"
              inputMode="numeric"
              value={String(settings.emergencySavings)}
              onChange={(e) => handleNumberField('emergencySavings', e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
            <p className="mt-1 text-xs text-[#73847C] font-mono tabular-nums">
              {formatIDR(settings.emergencySavings)}
            </p>
          </div>
        </div>
      </section>

      {/* Simulasi Budget Hidup Harian yang Sehat */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#EEF2F0]">
          <div>
            <h3 className="text-base font-semibold text-[#111C18]">
              Simulasi Budget Hidup Harian yang Sehat
            </h3>
            <p className="text-xs text-[#52635B] mt-0.5">
              Sisa dana hidup setelah cicilan minimum, ekstra pelunasan, dan tabungan darurat dibagi 30 hari.
            </p>
          </div>

          <div className="flex items-center gap-6 shrink-0">
            <div>
              <p className="text-xs text-[#52635B]">Rekomendasi / Hari</p>
              <p
                data-testid="daily-budget-value"
                className={`text-2xl font-bold tabular-nums ${
                  dailyBudget.healthStatus === 'terjepit'
                    ? 'text-[#9A5B13]'
                    : dailyBudget.healthStatus === 'ketat'
                    ? 'text-[#92400E]'
                    : 'text-[#0F5132]'
                }`}
              >
                {formatIDR(dailyBudget.recommendedDailyBudget)}
              </p>
            </div>
            <div className="text-xs text-[#52635B] space-y-0.5">
              <p>
                Hari kerja:{' '}
                <strong className="font-mono tabular-nums text-[#111C18]">
                  {formatIDR(dailyBudget.weekdayBudget)}
                </strong>
              </p>
              <p>
                Akhir pekan:{' '}
                <strong className="font-mono tabular-nums text-[#111C18]">
                  {formatIDR(dailyBudget.weekendBudget)}
                </strong>
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {dailyBudget.allocations.map((item) => (
            <div key={item.label} className="bg-[#F9FBFA] rounded-lg p-4 space-y-1">
              <p className="text-xs text-[#52635B]">
                {item.label} · {item.percent}%
              </p>
              <p className="text-base font-mono font-semibold tabular-nums text-[#111C18]">
                {formatIDR(item.dailyAmount)}/hari
              </p>
              <p className="text-xs text-[#73847C] font-mono tabular-nums">
                {formatIDR(item.monthlyAmount)}/bulan
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Target Dana Darurat */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-[#111C18]">
              Target Dana Darurat
            </h3>
            <p className="text-xs text-[#52635B] mt-0.5">
              Bantalan kas ideal 3–6× pengeluaran pokok bulanan agar Anda tidak berhutang ulang saat situasi darurat.
            </p>
          </div>
          {(() => {
            const goal = settings.emergencyFundGoal ?? 0;
            const current = settings.emergencyFundCurrent ?? 0;
            const pct = goal > 0 ? Math.min(100, Math.round((current / goal) * 100)) : 0;
            return (
              <div className="md:text-right shrink-0">
                <p className="text-xs text-[#52635B]">Progres Dana Darurat</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#0F5132]">
                  {pct}%
                </p>
              </div>
            );
          })()}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="sim-ef-current" className="block text-xs font-medium text-[#111C18] mb-1.5">
              Saldo Dana Darurat Saat Ini (Rp)
            </label>
            <input
              id="sim-ef-current"
              type="text"
              inputMode="numeric"
              value={String(settings.emergencyFundCurrent ?? 0)}
              onChange={(e) => handleNumberField('emergencyFundCurrent', e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg"
            />
            <p className="mt-1 text-xs text-[#73847C] font-mono tabular-nums">
              {formatIDR(settings.emergencyFundCurrent ?? 0)}
            </p>
          </div>

          <div>
            <label htmlFor="sim-ef-goal" className="block text-xs font-medium text-[#111C18] mb-1.5">
              Target Dana Darurat (Rp)
            </label>
            <input
              id="sim-ef-goal"
              type="text"
              inputMode="numeric"
              value={String(settings.emergencyFundGoal ?? 0)}
              onChange={(e) => handleNumberField('emergencyFundGoal', e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg"
            />
            <p className="mt-1 text-xs text-[#73847C] font-mono tabular-nums">
              {formatIDR(settings.emergencyFundGoal ?? 0)}
              {settings.livingExpenses > 0
                ? ` · Rekomendasi 6× pokok: ${formatIDRCompact(settings.livingExpenses * 6)}`
                : ''}
            </p>
          </div>
        </div>

        {(() => {
          const goal = settings.emergencyFundGoal ?? 0;
          const current = settings.emergencyFundCurrent ?? 0;
          const pct = goal > 0 ? Math.min(100, Math.round((current / goal) * 100)) : 0;
          const gap = Math.max(0, goal - current);
          const monthlySave = settings.emergencySavings;
          const monthsNeeded = gap > 0 && monthlySave > 0 ? Math.ceil(gap / monthlySave) : 0;
          return (
            <div className="space-y-2">
              <div className="w-full h-2.5 bg-[#EEF2F0] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#0F5132] rounded-full transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="text-xs text-[#52635B]">
                {goal <= 0
                  ? 'Isi target dana darurat Anda di atas untuk melacak progres.'
                  : gap <= 0
                  ? 'Selamat! Target dana darurat Anda sudah tercapai.'
                  : monthsNeeded > 0
                  ? `Kurang ${formatIDR(gap)} lagi. Dengan tabungan ${formatIDR(monthlySave)}/bln, target tercapai dalam sekitar ${formatDurationID(monthsNeeded)}.`
                  : `Kurang ${formatIDR(gap)} lagi. Isi pos "Tabungan / Dana Darurat" di atas untuk melihat estimasi waktu.`}
              </p>
            </div>
          );
        })()}
      </section>

      {/* Extra Payment Calculator + Results Split */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-5 bg-white border border-[#E0E6E3] rounded-xl p-6 space-y-6">
          <div>
            <h3 className="text-base font-semibold text-[#111C18]">
              Kalkulator Simulasi Pelunasan Ekstra
            </h3>
            <p className="text-xs text-[#52635B] mt-0.5">
              Ubah metode dan nominal tambahan untuk melihat percepatan bebas hutang secara langsung.
            </p>
          </div>

          <div>
            <p className="text-xs font-medium text-[#111C18] mb-2">Metode Prioritas</p>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#EEF2F0] rounded-lg">
              {(
                [
                  ['avalanche', 'Avalanche (Bunga)'],
                  ['snowball', 'Snowball (Saldo)'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => onUpdateSettings({ strategy: value as PayoffStrategy })}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    settings.strategy === value
                      ? 'bg-white text-[#111C18] shadow-sm'
                      : 'text-[#52635B] hover:text-[#111C18]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label htmlFor="sim-extra-input" className="text-xs font-medium text-[#111C18]">
                Pembayaran Ekstra / Bulan
              </label>
              <span className="text-sm font-mono font-semibold tabular-nums text-[#0F5132]">
                {formatIDR(settings.extraMonthlyBudget)}
              </span>
            </div>
            <input
              type="range"
              aria-label="Geser nominal pembayaran ekstra bulanan"
              min={0}
              max={sliderMax}
              step={100_000}
              value={Math.min(settings.extraMonthlyBudget, sliderMax)}
              onChange={(e) =>
                onUpdateSettings({ extraMonthlyBudget: Number(e.target.value) })
              }
              className="w-full accent-[#0F5132] cursor-pointer"
            />
            <input
              id="sim-extra-input"
              type="text"
              inputMode="numeric"
              value={String(settings.extraMonthlyBudget)}
              onChange={(e) => handleNumberField('extraMonthlyBudget', e.target.value)}
              className="mt-2.5 w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg"
            />

            <div className="flex flex-wrap gap-2 mt-2.5">
              {[500_000, 1_000_000, 2_000_000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onUpdateSettings({ extraMonthlyBudget: preset })}
                  className="px-2.5 py-1.5 text-xs font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-md whitespace-nowrap"
                >
                  +{formatIDRCompact(preset)}
                </button>
              ))}
              {availableSurplus > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      extraMonthlyBudget: Math.round(availableSurplus / 50_000) * 50_000,
                    })
                  }
                  className="px-2.5 py-1.5 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-md whitespace-nowrap"
                >
                  Pakai Sisa Gaji
                </button>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-[#EEF2F0]">
            <p className="text-xs font-medium text-[#111C18] mb-2">
              Simulasi Bonus / THR Satu Kali (opsional)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="sim-lump" className="block text-[11px] text-[#52635B] mb-1">
                  Nominal Bonus (Rp)
                </label>
                <input
                  id="sim-lump"
                  type="text"
                  inputMode="numeric"
                  value={String(lumpSumAmount)}
                  onChange={(e) => setLumpSumAmount(parseNumericInput(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="sim-lump-month" className="block text-[11px] text-[#52635B] mb-1">
                  Dibayar Bulan Ke-
                </label>
                <input
                  id="sim-lump-month"
                  type="number"
                  min={1}
                  max={60}
                  value={lumpSumMonthIndex}
                  onChange={(e) => setLumpSumMonthIndex(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="xl:col-span-7 bg-white border border-[#E0E6E3] rounded-xl p-6 flex flex-col">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-5 border-b border-[#EEF2F0]">
            <div>
              <p className="text-xs text-[#52635B]">Target Bebas Hutang</p>
              <p
                data-testid="sim-payoff-date"
                className="text-xl font-semibold text-[#0F5132] mt-1"
              >
                {comparison.accelerated.payoffDateLabel}
              </p>
              <p className="text-xs text-[#73847C] mt-0.5">
                {formatDurationID(comparison.accelerated.months)}
              </p>
            </div>

            <div>
              <p className="text-xs text-[#52635B]">Percepatan Waktu</p>
              <p className="text-xl font-semibold tabular-nums text-[#111C18] mt-1">
                {comparison.monthsSaved > 0
                  ? formatDurationID(comparison.monthsSaved)
                  : '0 bulan'}
              </p>
              <p className="text-xs text-[#73847C] mt-0.5">
                vs {formatDurationID(comparison.baseline.months)} minimum
              </p>
            </div>

            <div>
              <p className="text-xs text-[#52635B]">Total Bunga Dihemat</p>
              <p className="text-xl font-semibold tabular-nums text-[#0F5132] mt-1">
                {formatIDR(comparison.interestSaved)}
              </p>
              <p className="text-xs text-[#73847C] mt-0.5">
                Total bunga baru: {formatIDRCompact(comparison.accelerated.totalInterest)}
              </p>
            </div>
          </div>

          <div className="flex-1 mt-5 min-h-[260px]">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-medium text-[#111C18]">
                Perbandingan Saldo Sisa Hutang
              </p>
              <div className="flex items-center gap-4 text-xs text-[#52635B]">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-3 h-0.5 bg-[#94A3B8]" />
                  Tanpa Ekstra
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-3 h-0.5 bg-[#0F5132]" />
                  Simulasi Ekstra
                </span>
              </div>
            </div>

            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={chartData} margin={{ top: 8, right: 28, left: 6, bottom: 4 }}>
                <defs>
                  <linearGradient id="simAccGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={chartColors.primary} stopOpacity={isDark ? 0.28 : 0.2} />
                    <stop offset="95%" stopColor={chartColors.primary} stopOpacity={0.02} />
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
                    name === 'baselineBalance' ? 'Tanpa Ekstra' : 'Simulasi Ekstra',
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
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="acceleratedBalance"
                  stroke={chartColors.primary}
                  strokeWidth={2.5}
                  fill="url(#simAccGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Full Milestones Timeline */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl p-6">
        <div className="flex items-center gap-2 mb-4">
          <Flag className="w-4 h-4 text-[#0F5132]" />
          <div>
            <h3 className="text-base font-semibold text-[#111C18]">
              Timeline Prediksi & Milestones Pelunasan
            </h3>
            <p className="text-xs text-[#52635B]">
              Tonggak pencapaian pelunasan tiap hutang hingga benar-benar bebas cicilan
            </p>
          </div>
        </div>

        <div className="divide-y divide-[#EEF2F0]">
          {milestones.map((ms) => (
            <div key={ms.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-3">
                <CheckCircle2
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    ms.reached ? 'text-[#0F5132]' : 'text-[#94A3B8]'
                  }`}
                />
                <div>
                  <p className="text-sm font-semibold text-[#111C18]">{ms.title}</p>
                  <p className="text-xs text-[#52635B]">{ms.subtitle}</p>
                </div>
              </div>
              <div className="sm:text-right pl-7 sm:pl-0 shrink-0">
                <p
                  className={`text-xs font-semibold ${
                    ms.reached ? 'text-[#0F5132]' : 'text-[#111C18]'
                  }`}
                >
                  {ms.targetDateLabel}
                </p>
                {!ms.reached && ms.monthsFromNow > 0 && (
                  <p className="text-[11px] text-[#73847C]">
                    {formatDurationID(ms.monthsFromNow)} dari sekarang
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Collapsible Amortization Schedule */}
      {comparison.accelerated.monthlySeries.length > 1 && (
        <section className="bg-white border border-[#E0E6E3] rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowSchedule((prev) => !prev)}
            className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-[#F9FBFA] transition-colors"
            aria-expanded={showSchedule}
          >
            <div>
              <h3 className="text-base font-semibold text-[#111C18]">
                Jadwal Proyeksi per Bulan
              </h3>
              <p className="text-xs text-[#52635B] mt-0.5">
                Rincian pembayaran pokok, bunga, dan sisa saldo (24 bulan pertama ditampilkan)
              </p>
            </div>
            {showSchedule ? (
              <ChevronUp className="w-5 h-5 text-[#52635B]" />
            ) : (
              <ChevronDown className="w-5 h-5 text-[#52635B]" />
            )}
          </button>

          {showSchedule && (
            <div className="overflow-x-auto border-t border-[#E0E6E3]">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F9FBFA] border-b border-[#E0E6E3] text-xs text-[#52635B]">
                    <th className="py-2.5 px-5 text-left font-medium">Bulan</th>
                    <th className="py-2.5 px-3 text-right font-medium">Total Bayar</th>
                    <th className="py-2.5 px-3 text-right font-medium">Bayar Pokok</th>
                    <th className="py-2.5 px-3 text-right font-medium">Bayar Bunga</th>
                    <th className="py-2.5 px-5 text-right font-medium">Sisa Saldo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F0]">
                  {comparison.accelerated.monthlySeries.slice(1, 25).map((row) => (
                    <tr key={row.periodKey} className="hover:bg-[#F9FBFA]">
                      <td className="py-2.5 px-5 text-[#111C18] whitespace-nowrap">
                        {row.monthIndex}. {row.label}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#111C18]">
                        {formatIDR(row.totalPayment)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0F5132]">
                        {formatIDR(row.principalPaid)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#92400E]">
                        {formatIDR(row.interestPaid)}
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums font-medium text-[#111C18]">
                        {formatIDR(row.totalBalance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
