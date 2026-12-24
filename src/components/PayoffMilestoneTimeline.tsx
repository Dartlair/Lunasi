import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, Flag, TrendingDown } from 'lucide-react';
import { ComparisonSimulation, DebtItem, MilestoneItem } from '../types';
import {
  downsampleSeries,
  formatAxisIDR,
  formatDurationID,
  formatIDR,
  formatIDRCompact,
} from '../utils/debtMath';
import { buildPayoffTimelineModel } from '../utils/payoffTimeline';

interface PayoffMilestoneTimelineProps {
  debts: DebtItem[];
  comparison: ComparisonSimulation;
  milestones: MilestoneItem[];
  currentPeriodKey?: string;
  isDark?: boolean;
  compact?: boolean;
  onViewFull?: () => void;
}

export function PayoffMilestoneTimeline({
  debts,
  comparison,
  milestones,
  currentPeriodKey,
  isDark = false,
  compact = false,
  onViewFull,
}: PayoffMilestoneTimelineProps) {
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);

  const model = useMemo(
    () => buildPayoffTimelineModel(debts, comparison, milestones, currentPeriodKey),
    [debts, comparison, milestones, currentPeriodKey],
  );

  // Merge chart points ensuring every milestone monthIndex is explicitly present so ReferenceDot lands precisely on the curve
  const chartData = useMemo(() => {
    const raw = comparison.chartSeries;
    const base = [...downsampleSeries(raw, 40)];
    const present = new Set(base.map((p) => p.monthIndex));
    for (const mk of model.markers) {
      if (!present.has(mk.monthIndex)) {
        const found = raw.find((r) => r.monthIndex === mk.monthIndex);
        if (found) {
          base.push(found);
          present.add(found.monthIndex);
        }
      }
    }
    return [...base].sort((a, b) => a.monthIndex - b.monthIndex);
  }, [comparison.chartSeries, model.markers]);

  const colors = {
    grid: isDark ? '#26332E' : '#E8ECEA',
    axis: isDark ? '#26332E' : '#E0E6E3',
    tick: isDark ? '#A1B0A9' : '#52635B',
    primary: isDark ? '#42C48A' : '#0F5132',
    baseline: isDark ? '#64748B' : '#94A3B8',
    debtDot: isDark ? '#42C48A' : '#0F5132',
    pctDot: isDark ? '#94A3B8' : '#64748B',
    bebasDot: isDark ? '#F59E0B' : '#B45309',
    tooltipBg: isDark ? '#141C19' : '#FFFFFF',
    tooltipBorder: isDark ? '#31423B' : '#E0E6E3',
    tooltipText: isDark ? '#E9F0EC' : '#111C18',
  };

  // Deduplicate visual ReferenceLines if multiple milestones fall on the same label
  const distinctLineLabels = useMemo(() => {
    const seen = new Set<string>();
    const list: { label: string; id: string; kind: MilestoneItem['kind']; shortLabel: string; balance: number }[] = [];
    // Prioritize bebas > debt > progress when picking label for same X tick
    const priority = { bebas: 0, debt: 1, progress: 2 };
    const sorted = [...model.markers].sort((a, b) => priority[a.kind] - priority[b.kind]);
    for (const mk of sorted) {
      if (seen.has(mk.label)) continue;
      seen.add(mk.label);
      list.push(mk);
    }
    return list.slice(0, compact ? 4 : 7);
  }, [model.markers, compact]);

  const activeDebtsCount = model.spans.length;

  return (
    <section
      data-testid="payoff-milestone-timeline"
      className="bg-white border border-[#E0E6E3] rounded-xl p-6 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-[#E6F2EC] text-[#0F5132] flex items-center justify-center shrink-0 mt-0.5">
            <Flag className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-base font-semibold text-[#111C18]">
              {compact
                ? 'Timeline & Milestone Pelunasan'
                : 'Chart & Timeline Milestone Pelunasan Hutang'}
            </h3>
            <p className="text-xs text-[#52635B] mt-0.5">
              Pantau titik lunas tiap pinjaman, progres 25%–100%, dan cicilan yang bebas setiap bulan.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {model.totalMonthlyFreedAtEnd > 0 && (
            <div className="text-left sm:text-right">
              <p className="text-[11px] text-[#73847C]">Arus kas bebas saat lunas</p>
              <p className="text-sm font-mono font-semibold tabular-nums text-[#0F5132]">
                +{formatIDR(model.totalMonthlyFreedAtEnd)}/bln
              </p>
            </div>
          )}
          {compact && onViewFull && (
            <button
              type="button"
              onClick={onViewFull}
              className="px-3 py-1.5 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg transition-colors whitespace-nowrap"
            >
              Timeline Lengkap
            </button>
          )}
        </div>
      </div>

      {/* Part A: Area Chart with Milestone Markers */}
      {!compact && chartData.length > 1 && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#52635B]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#111C18]">
              <TrendingDown className="w-3.5 h-3.5 text-[#0F5132]" />
              Kurva Penurunan Saldo &amp; Titik Lunas
            </span>
            <div className="flex flex-wrap items-center gap-4 text-[11px]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0F5132]" />
                Lunas Pinjaman
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#64748B]" />
                Target 25/50/75%
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#B45309]" />
                Bebas 100%
              </span>
            </div>
          </div>

          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height={270}>
              <AreaChart data={chartData} margin={{ top: 20, right: 24, left: 6, bottom: 4 }}>
                <defs>
                  <linearGradient id="msTimelineGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={colors.primary} stopOpacity={isDark ? 0.28 : 0.18} />
                    <stop offset="95%" stopColor={colors.primary} stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: colors.tick }}
                  axisLine={{ stroke: colors.axis }}
                  tickLine={false}
                  minTickGap={22}
                />
                <YAxis
                  tickFormatter={(v) => formatAxisIDR(Number(v))}
                  tick={{ fontSize: 11, fill: colors.tick, fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={72}
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatIDR(Number(value ?? 0)),
                    name === 'baselineBalance' ? 'Tanpa Ekstra' : 'Dengan Ekstra',
                  ]}
                  contentStyle={{
                    borderRadius: 10,
                    border: `1px solid ${colors.tooltipBorder}`,
                    fontSize: 12,
                    backgroundColor: colors.tooltipBg,
                    color: colors.tooltipText,
                  }}
                  labelStyle={{ color: colors.tooltipText }}
                  itemStyle={{ color: colors.tooltipText }}
                />
                <Area
                  type="monotone"
                  dataKey="baselineBalance"
                  stroke={colors.baseline}
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  fill="transparent"
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="acceleratedBalance"
                  stroke={colors.primary}
                  strokeWidth={2.5}
                  fill="url(#msTimelineGrad)"
                  isAnimationActive={false}
                />
                {distinctLineLabels.map((mk) => (
                  <ReferenceLine
                    key={`line-${mk.id}`}
                    x={mk.label}
                    stroke={
                      mk.kind === 'bebas'
                        ? colors.bebasDot
                        : mk.kind === 'debt'
                        ? colors.debtDot
                        : colors.pctDot
                    }
                    strokeDasharray="3 3"
                    strokeOpacity={selectedMarkerId === mk.id ? 0.95 : 0.45}
                  />
                ))}
                {distinctLineLabels.map((mk) => (
                  <ReferenceDot
                    key={`dot-${mk.id}`}
                    x={mk.label}
                    y={mk.balance}
                    r={selectedMarkerId === mk.id ? 7 : mk.kind === 'bebas' ? 6 : 4.5}
                    fill={
                      mk.kind === 'bebas'
                        ? colors.bebasDot
                        : mk.kind === 'debt'
                        ? colors.debtDot
                        : colors.pctDot
                    }
                    stroke={isDark ? '#141C19' : '#FFFFFF'}
                    strokeWidth={2}
                  />
                ))}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Part B: Horizontal Gantt-Style Debt Payoff Span Chart */}
      {activeDebtsCount > 0 && (
        <div className="space-y-3 pt-2 border-t border-[#EEF2F0]">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#111C18]">
              Linimasa Tiap Hutang (Sekarang → Lunas)
            </span>
            <span className="font-mono tabular-nums text-[#73847C] whitespace-nowrap shrink-0">
              Horizon: {formatDurationID(model.horizonMonths)}
            </span>
          </div>

          <div className="space-y-3">
            {(compact ? model.spans.slice(0, 4) : model.spans).map((span) => (
              <div key={span.debtId} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <div className="min-w-0 truncate">
                    <span className="font-medium text-[#111C18]">{span.name}</span>
                    {span.isPrepaid && (
                      <span className="ml-1.5 text-[10px] text-[#0F5132]">· di depan</span>
                    )}
                    {span.isDeferred && (
                      <span className="ml-1.5 text-[10px] text-[#73847C]">· ditunda</span>
                    )}
                  </div>
                  <div className="shrink-0 flex items-center gap-2 font-mono tabular-nums">
                    <span className="text-[11px] text-[#52635B]">{span.payoffLabel}</span>
                    <span className="text-[10px] text-[#0F5132]">
                      +{formatIDRCompact(span.monthlyPayment)}/bln
                    </span>
                  </div>
                </div>

                {/* Progress Track */}
                <div className="relative h-3 w-full bg-[#EEF2F0] rounded-full overflow-hidden">
                  <div
                    className={`absolute top-0 bottom-0 rounded-full transition-all duration-300 ${
                      span.isDeferred
                        ? 'bg-[#94A3B8]'
                        : span.isPrepaid
                        ? 'bg-[#2D6A4F]'
                        : 'bg-[#0F5132]'
                    }`}
                    style={{
                      left: `${span.startOffsetPct}%`,
                      width: `${span.durationWidthPct}%`,
                    }}
                    title={`${span.name}: bulan ke-${span.startMonth} s/d bulan ke-${span.payoffMonth} (${span.payoffLabel})`}
                  />
                </div>
              </div>
            ))}
            {compact && model.spans.length > 4 && (
              <p className="text-[11px] text-[#73847C]">
                +{model.spans.length - 4} hutang lainnya ditampilkan di Timeline Lengkap.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between text-[10px] font-mono text-[#73847C] pt-1">
            <span>Hari ini</span>
            <span>{Math.round(model.horizonMonths / 2)} bln</span>
            <span>{comparison.accelerated.payoffDateLabel}</span>
          </div>
        </div>
      )}

      {/* Part C: Vertical Milestone Rail */}
      {!compact && (
        <div className="pt-4 border-t border-[#EEF2F0]">
          <p className="text-xs font-medium text-[#111C18] mb-3">
            Rangkaian Tonggak Pencapaian ({milestones.filter((m) => m.reached).length}/{milestones.length} tercapai)
          </p>
          <ol className="relative border-l border-[#D4DCD8] ml-2.5 space-y-4">
            {milestones.map((ms) => {
              const isSelected = selectedMarkerId === ms.id;
              return (
                <li
                  key={ms.id}
                  onMouseEnter={() => setSelectedMarkerId(ms.id)}
                  onMouseLeave={() => setSelectedMarkerId(null)}
                  onClick={() => setSelectedMarkerId((prev) => (prev === ms.id ? null : ms.id))}
                  className={`pl-5 relative cursor-pointer rounded-r-lg py-1.5 transition-colors duration-150 ${
                    isSelected
                      ? 'bg-[#F3F6F4] dark:bg-white/[0.055]'
                      : 'hover:bg-[#F9FBFA] dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <span
                    className={`absolute -left-[9px] top-1.5 w-4 h-4 rounded-full border-2 border-white dark:border-[#131A17] flex items-center justify-center ${
                      ms.reached
                        ? 'bg-[#0F5132]'
                        : ms.kind === 'bebas'
                        ? 'bg-[#B45309]'
                        : ms.kind === 'debt'
                        ? 'bg-[#0F5132]/75'
                        : 'bg-[#94A3B8]'
                    }`}
                  >
                    {ms.reached && <CheckCircle2 className="w-3 h-3 text-white" />}
                  </span>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pr-2">
                    <div>
                      <p className="text-sm font-semibold text-[#111C18]">{ms.title}</p>
                      <p className="text-xs text-[#52635B]">{ms.subtitle}</p>
                    </div>
                    <div className="sm:text-right shrink-0">
                      <p
                        className={`text-xs font-semibold ${
                          ms.reached
                            ? 'text-[#0F5132]'
                            : ms.kind === 'bebas'
                            ? 'text-[#92400E]'
                            : 'text-[#111C18]'
                        }`}
                      >
                        {ms.targetDateLabel}
                      </p>
                      {!ms.reached && ms.monthsFromNow > 0 && (
                        <p className="text-[11px] font-mono text-[#73847C]">
                          {formatDurationID(ms.monthsFromNow)} lagi
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
