import { ComparisonSimulation, DebtItem, MilestoneItem } from '../types';
import { formatPeriodLabel } from './debtMath';

export interface ChartMilestoneMarker {
  id: string;
  monthIndex: number;
  label: string;
  periodKey: string;
  balance: number;
  title: string;
  shortLabel: string;
  kind: MilestoneItem['kind'];
  freedMonthly: number;
}

export interface DebtTimelineSpan {
  debtId: string;
  name: string;
  category: DebtItem['category'];
  isDeferred: boolean;
  isPrepaid: boolean;
  startMonth: number;
  payoffMonth: number;
  totalHorizonMonths: number;
  payoffLabel: string;
  monthlyPayment: number;
  principalRemaining: number;
  startOffsetPct: number;
  durationWidthPct: number;
  endMarkerPct: number;
  cumulativeFreedAfter: number;
}

export interface PayoffTimelineModel {
  markers: ChartMilestoneMarker[];
  spans: DebtTimelineSpan[];
  horizonMonths: number;
  totalMonthlyFreedAtEnd: number;
  nextMilestone?: MilestoneItem;
}

function shortenTitle(title: string): string {
  const clean = title.replace(/^Lunas:\s*/i, '').trim();
  if (clean.length <= 16) return clean;
  return `${clean.slice(0, 15).trim()}…`;
}

export function buildPayoffTimelineModel(
  debts: DebtItem[],
  comparison: ComparisonSimulation,
  milestones: MilestoneItem[],
  currentPeriodKey?: string,
): PayoffTimelineModel {
  const series = comparison.accelerated.monthlySeries;
  const activeDebts = debts.filter((d) => d.status === 'aktif' && d.principalRemaining > 0);
  const horizonMonths = Math.max(1, comparison.accelerated.months || series.length - 1 || 1);

  // Build chart milestone markers aligned to exact simulation monthIndex points
  const markers: ChartMilestoneMarker[] = [];
  for (const ms of milestones) {
    if (ms.reached) continue;
    const idx = Math.min(Math.max(0, ms.monthsFromNow), Math.max(0, series.length - 1));
    const point = series[idx];
    if (!point) continue;

    // Avoid piling duplicate dots at the exact same month index for readability: prefer debt > bebas > progress
    const shortLabel =
      ms.kind === 'bebas'
        ? 'Bebas 100%'
        : ms.kind === 'progress'
        ? ms.title.replace(/\s*Hutang Terbayar/i, '')
        : shortenTitle(ms.title);

    markers.push({
      id: ms.id,
      monthIndex: point.monthIndex,
      label: point.label,
      periodKey: point.periodKey,
      balance: point.totalBalance,
      title: ms.title,
      shortLabel,
      kind: ms.kind,
      freedMonthly: ms.freedMonthly ?? 0,
    });
  }

  // Sort spans by payoff order from simulation
  const payoffByDebt = new Map(
    comparison.accelerated.debtFreeOrder.map((entry) => [entry.debtId, entry]),
  );

  let runningFreed = 0;
  const orderedActive = [...activeDebts].sort((a, b) => {
    const am = payoffByDebt.get(a.id)?.monthIndex ?? horizonMonths;
    const bm = payoffByDebt.get(b.id)?.monthIndex ?? horizonMonths;
    if (am !== bm) return am - bm;
    return a.principalRemaining - b.principalRemaining;
  });

  const spans: DebtTimelineSpan[] = orderedActive.map((debt) => {
    const payoffEntry = payoffByDebt.get(debt.id);
    const payoffMonth = Math.min(
      horizonMonths,
      Math.max(1, payoffEntry?.monthIndex ?? horizonMonths),
    );
    const isDeferred = debt.paymentPriority === 'ditunda';
    const startPeriod =
      typeof debt.tenorStartDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(debt.tenorStartDate)
        ? debt.tenorStartDate.slice(0, 7)
        : '';
    const refPeriod = currentPeriodKey ?? series[0]?.periodKey ?? '';
    const isPrepaid = Boolean(refPeriod && startPeriod && startPeriod > refPeriod);

    let startMonth = 0;
    if (isPrepaid && refPeriod) {
      const [ry, rm] = refPeriod.split('-').map(Number);
      const [sy, sm] = startPeriod.split('-').map(Number);
      const diff = (sy - ry) * 12 + (sm - rm);
      startMonth = Math.min(Math.max(0, diff), Math.max(0, payoffMonth - 1));
    }

    runningFreed += debt.monthlyPayment;

    const startOffsetPct = Math.min(95, Math.max(0, (startMonth / horizonMonths) * 100));
    const endMarkerPct = Math.min(100, Math.max(4, (payoffMonth / horizonMonths) * 100));
    const durationWidthPct = Math.max(4, endMarkerPct - startOffsetPct);

    return {
      debtId: debt.id,
      name: debt.name,
      category: debt.category,
      isDeferred,
      isPrepaid,
      startMonth,
      payoffMonth,
      totalHorizonMonths: horizonMonths,
      payoffLabel:
        payoffEntry?.label ??
        (series[payoffMonth]
          ? formatPeriodLabel(series[payoffMonth].periodKey, true)
          : comparison.accelerated.payoffDateLabel),
      monthlyPayment: debt.monthlyPayment,
      principalRemaining: debt.principalRemaining,
      startOffsetPct,
      durationWidthPct,
      endMarkerPct,
      cumulativeFreedAfter: runningFreed,
    };
  });

  const nextMilestone = milestones.find((m) => !m.reached);

  return {
    markers,
    spans,
    horizonMonths,
    totalMonthlyFreedAtEnd: runningFreed,
    nextMilestone,
  };
}
