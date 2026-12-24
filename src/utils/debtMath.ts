import {
  ComparisonSimulation,
  DebtItem,
  DebtReminder,
  FinancialTip,
  PaymentRecord,
  PayoffStrategy,
  PayoffSummary,
  ReminderUrgency,
  SimulationPoint,
  UserSettings,
} from '../types';

const INDONESIAN_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const INDONESIAN_MONTHS_FULL = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MAX_SIMULATION_MONTHS = 600;

export function formatIDR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  })
    .format(safe)
    .replace(/\u00a0/g, ' ');
}

export function formatIDRCompact(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace('.', ',')} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace('.', ',')} jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${Math.round(abs / 1_000)} rb`;
  }
  return formatIDR(safe);
}

export function formatAxisIDR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(safe) < 1) return '0';
  return formatIDRCompact(safe).replace(/^Rp[\s\u00a0]*/, '');
}

export function parseNumericInput(raw: string): number {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return 0;
  const num = Number(digits);
  return Number.isFinite(num) ? num : 0;
}

export type InterestRatePeriod = 'tahunan' | 'bulanan';

export function toAnnualInterestRate(rate: number, period: InterestRatePeriod): number {
  if (!Number.isFinite(rate) || rate <= 0) return 0;
  const annual = period === 'bulanan' ? rate * 12 : rate;
  return Math.round(annual * 100) / 100;
}

export function toMonthlyInterestRate(annualRate: number): number {
  if (!Number.isFinite(annualRate) || annualRate <= 0) return 0;
  return Math.round((annualRate / 12) * 100) / 100;
}

export function parseDecimalRateInput(raw: string): number {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return 0;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : NaN;
}

export function toPeriodKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function shiftPeriodKey(periodKey: string, deltaMonths: number): string {
  const [yStr, mStr] = periodKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const d = new Date(y, m + deltaMonths, 1);
  return toPeriodKey(d);
}

export function formatPeriodLabel(periodKey: string, full = true): string {
  const [yStr, mStr] = periodKey.split('-');
  const mIdx = Number(mStr) - 1;
  if (mIdx < 0 || mIdx > 11 || !yStr) return periodKey;
  const names = full ? INDONESIAN_MONTHS_FULL : INDONESIAN_MONTHS;
  return `${names[mIdx]} ${yStr}`;
}

export function getTodayDateStr(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDaysInMonth(year: number, monthZeroIndexed: number): number {
  return new Date(year, monthZeroIndexed + 1, 0).getDate();
}

export function formatDurationID(months: number): string {
  if (months <= 0) return '0 bulan';
  const years = Math.floor(months / 12);
  const rem = months % 12;
  if (years === 0) return `${rem} bulan`;
  if (rem === 0) return `${years} tahun`;
  return `${years} thn ${rem} bln`;
}

export function isValidDateStr(dateStr: string | undefined | null): boolean {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const maxDay = getDaysInMonth(y, m - 1);
  return d <= maxDay;
}

export function calculateTenorEndDate(startDateStr: string, tenorMonths: number): string {
  if (!isValidDateStr(startDateStr)) return '';
  const months = Math.round(tenorMonths);
  if (!Number.isFinite(months) || months <= 0) return '';
  const [y, m, d] = startDateStr.split('-').map(Number);
  const targetYear = y + Math.floor((m - 1 + months) / 12);
  const targetMonthZero = (m - 1 + months) % 12;
  const clampedDay = Math.min(d, getDaysInMonth(targetYear, targetMonthZero));
  return `${targetYear}-${String(targetMonthZero + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function calculateTenorMonthsBetween(startDateStr: string, endDateStr: string): number {
  if (!isValidDateStr(startDateStr) || !isValidDateStr(endDateStr)) return 0;
  if (endDateStr < startDateStr) return 0;
  const [sy, sm, sd] = startDateStr.split('-').map(Number);
  const [ey, em, ed] = endDateStr.split('-').map(Number);
  let months = (ey - sy) * 12 + (em - sm);
  // If end day is significantly past the start day (half a month or more), round up by 1 month
  if (ed - sd >= 16) {
    months += 1;
  }
  return Math.min(600, Math.max(0, months));
}

export function formatShortDateID(dateStr: string | undefined | null): string {
  if (!isValidDateStr(dateStr)) return '';
  const [y, m, d] = (dateStr as string).split('-').map(Number);
  return `${d} ${INDONESIAN_MONTHS[m - 1]} ${y}`;
}

export function getTenorRangeLabel(
  debt: Pick<DebtItem, 'tenorMonths' | 'tenorStartDate' | 'tenorEndDate'>,
): string {
  const startLabel = formatShortDateID(debt.tenorStartDate);
  const endLabel = formatShortDateID(debt.tenorEndDate);
  const months = debt.tenorMonths && debt.tenorMonths > 0 ? Math.round(debt.tenorMonths) : 0;

  if (startLabel && endLabel) {
    return months > 0
      ? `${startLabel} – ${endLabel} (${months} bln)`
      : `${startLabel} – ${endLabel}`;
  }
  if (startLabel) {
    return months > 0 ? `Mulai ${startLabel} (${months} bln)` : `Mulai ${startLabel}`;
  }
  if (endLabel) {
    return months > 0 ? `Selesai ${endLabel} (${months} bln)` : `Selesai ${endLabel}`;
  }
  if (months > 0) {
    return `Tenor ${months} bln`;
  }
  return '';
}


export interface SimulateOptions {
  debts: DebtItem[];
  extraMonthlyPayment?: number;
  strategy?: PayoffStrategy;
  lumpSumAmount?: number;
  lumpSumMonthIndex?: number; // 1-based month index when bonus hits
  startDate?: Date;
}

export function simulatePayoff({
  debts,
  extraMonthlyPayment = 0,
  strategy = 'avalanche',
  lumpSumAmount = 0,
  lumpSumMonthIndex = 1,
  startDate = new Date(),
}: SimulateOptions): PayoffSummary {
  const startYear = startDate.getFullYear();
  const startMonth = startDate.getMonth();

  const working = debts
    .filter((d) => d.status === 'aktif' && d.principalRemaining > 0.01)
    .map((d) => ({
      id: d.id,
      name: d.name,
      originalPrincipal: Math.max(d.principalOriginal, d.principalRemaining),
      balance: d.principalRemaining,
      minPayment: Math.max(1, d.monthlyPayment),
      monthlyRate: Math.max(0, d.annualInterestRate) / 100 / 12,
      interestType: d.interestType === 'flat' ? ('flat' as const) : ('efektif' as const),
      adminFeeMonthly: Math.max(0, d.adminFeeMonthly ?? 0),
      isDeferred: d.paymentPriority === 'ditunda',
      startPeriodKey: isValidDateStr(d.tenorStartDate) ? (d.tenorStartDate as string).slice(0, 7) : '',
      paidOffMonth: null as number | null,
    }));

  const initialPeriod = toPeriodKey(new Date(startYear, startMonth, 1));
  const initialTotal = working.reduce((sum, w) => sum + w.balance, 0);

  if (working.length === 0 || initialTotal <= 0) {
    return {
      months: 0,
      payoffDateLabel: formatPeriodLabel(initialPeriod, true),
      payoffPeriodKey: initialPeriod,
      totalInterest: 0,
      totalPaid: 0,
      capped: false,
      debtFreeOrder: [],
      monthlySeries: [
        {
          monthIndex: 0,
          periodKey: initialPeriod,
          label: formatPeriodLabel(initialPeriod, false),
          totalBalance: 0,
          interestPaid: 0,
          principalPaid: 0,
          totalPayment: 0,
          cumulativeInterest: 0,
        },
      ],
    };
  }

  const series: PayoffSummary['monthlySeries'] = [
    {
      monthIndex: 0,
      periodKey: initialPeriod,
      label: formatPeriodLabel(initialPeriod, false),
      totalBalance: Math.round(initialTotal),
      interestPaid: 0,
      principalPaid: 0,
      totalPayment: 0,
      cumulativeInterest: 0,
    },
  ];

  const debtFreeOrder: PayoffSummary['debtFreeOrder'] = [];
  let cumulativeInterest = 0;
  let totalPaid = 0;
  let monthIndex = 0;
  let capped = false;
  const safeExtra = Math.max(0, extraMonthlyPayment);
  const safeLump = Math.max(0, lumpSumAmount);
  const targetLumpMonth = Math.max(1, Math.round(lumpSumMonthIndex));

  while (working.some((w) => w.balance > 0.5)) {
    monthIndex += 1;
    if (monthIndex > MAX_SIMULATION_MONTHS) {
      capped = true;
      monthIndex = MAX_SIMULATION_MONTHS;
      break;
    }

    const periodDate = new Date(startYear, startMonth + monthIndex, 1);
    const periodKey = toPeriodKey(periodDate);
    const label = formatPeriodLabel(periodKey, false);

    // 1. Accrue monthly interest (flat uses initial principal, efektif uses remaining balance) + admin fee
    // Skip accrual and payment during prepaid gap months (tenorStartDate strictly after current periodKey).
    const maxPrepaidPausePeriod = shiftPeriodKey(initialPeriod, 24);
    const isPrepaidInMonth = (w: (typeof working)[number]) =>
      Boolean(
        w.startPeriodKey &&
          w.startPeriodKey > periodKey &&
          w.startPeriodKey <= maxPrepaidPausePeriod,
      );

    let monthInterest = 0;
    for (const item of working) {
      if (item.balance <= 0.5 || isPrepaidInMonth(item)) continue;
      const baseForInterest =
        item.interestType === 'flat' ? item.originalPrincipal : item.balance;
      const rawInterest = baseForInterest * item.monthlyRate + item.adminFeeMonthly;
      // Avoid infinite loop if a flat interest exceeds payment on final tiny residue
      const interest = item.interestType === 'flat' ? Math.min(rawInterest, item.balance * 2) : rawInterest;
      item.balance += interest;
      monthInterest += interest;
    }

    let monthPrincipal = 0;
    let monthPaymentTotal = 0;

    // 2. Calculate snowball rollover from debts already paid off
    const freedMinimums = working
      .filter((w) => w.balance <= 0.5)
      .reduce((sum, w) => sum + w.minPayment, 0);

    // 2b. Check if any primary ('utama') non-prepaid debt is still active.
    // Postponed ('ditunda') debts stay paused until all primary debts reach zero.
    // Prepaid debts are paused while periodKey < tenorStartDate (YYYY-MM).
    const hasActivePrimary = working.some((w) => !w.isDeferred && w.balance > 0.5);
    const activePhaseSet = new Set(
      working
        .filter(
          (w) =>
            w.balance > 0.5 &&
            !isPrepaidInMonth(w) &&
            (!hasActivePrimary || !w.isDeferred),
        )
        .map((w) => w.id),
    );

    let extraPool = safeExtra + freedMinimums;
    if (safeLump > 0 && monthIndex === targetLumpMonth) {
      extraPool += safeLump;
    }

    // 3. Pay minimum payments on active phase debts only
    for (const item of working) {
      if (item.balance <= 0.5 || !activePhaseSet.has(item.id)) continue;
      const pay = Math.min(item.balance, item.minPayment);
      item.balance -= pay;
      monthPaymentTotal += pay;
      if (item.balance <= 0.5 && item.paidOffMonth === null) {
        item.balance = 0;
        item.paidOffMonth = monthIndex;
        debtFreeOrder.push({
          debtId: item.id,
          debtName: item.name,
          monthIndex,
          label: formatPeriodLabel(periodKey, true),
        });
      }
    }

    // 4. Sort active debts by strategy and apply extra pool
    const sortByStrategy = (a: (typeof working)[number], b: (typeof working)[number]) => {
      if (strategy === 'avalanche') {
        if (Math.abs(b.monthlyRate - a.monthlyRate) > 1e-9) {
          return b.monthlyRate - a.monthlyRate;
        }
        return a.balance - b.balance;
      }
      if (Math.abs(a.balance - b.balance) > 1) {
        return a.balance - b.balance;
      }
      return b.monthlyRate - a.monthlyRate;
    };

    const prioritized = working
      .filter((w) => w.balance > 0.5 && activePhaseSet.has(w.id))
      .sort(sortByStrategy);
    for (const item of prioritized) {
      if (extraPool <= 0.5) break;
      const pay = Math.min(item.balance, extraPool);
      item.balance -= pay;
      extraPool -= pay;
      monthPaymentTotal += pay;
      if (item.balance <= 0.5 && item.paidOffMonth === null) {
        item.balance = 0;
        item.paidOffMonth = monthIndex;
        debtFreeOrder.push({
          debtId: item.id,
          debtName: item.name,
          monthIndex,
          label: formatPeriodLabel(periodKey, true),
        });
      }
    }

    monthPrincipal = Math.max(0, monthPaymentTotal - monthInterest);
    cumulativeInterest += monthInterest;
    totalPaid += monthPaymentTotal;

    const totalRemaining = working.reduce((sum, w) => sum + w.balance, 0);
    series.push({
      monthIndex,
      periodKey,
      label,
      totalBalance: Math.max(0, Math.round(totalRemaining)),
      interestPaid: Math.round(monthInterest),
      principalPaid: Math.round(monthPrincipal),
      totalPayment: Math.round(monthPaymentTotal),
      cumulativeInterest: Math.round(cumulativeInterest),
    });
  }

  const finalPeriodDate = new Date(startYear, startMonth + monthIndex, 1);
  const payoffPeriodKey = toPeriodKey(finalPeriodDate);

  return {
    months: monthIndex,
    payoffDateLabel: capped
      ? `Lebih dari ${MAX_SIMULATION_MONTHS / 12} tahun`
      : formatPeriodLabel(payoffPeriodKey, true),
    payoffPeriodKey,
    totalInterest: Math.round(cumulativeInterest),
    totalPaid: Math.round(totalPaid),
    capped,
    debtFreeOrder,
    monthlySeries: series,
  };
}

export function comparePayoffStrategies(
  debts: DebtItem[],
  extraMonthlyPayment: number,
  strategy: PayoffStrategy,
  lumpSumAmount = 0,
  lumpSumMonthIndex = 1,
  startDate = new Date(),
): ComparisonSimulation {
  const baseline = simulatePayoff({
    debts,
    extraMonthlyPayment: 0,
    strategy,
    lumpSumAmount: 0,
    startDate,
  });

  const accelerated = simulatePayoff({
    debts,
    extraMonthlyPayment,
    strategy,
    lumpSumAmount,
    lumpSumMonthIndex,
    startDate,
  });

  const altStrategy: PayoffStrategy = strategy === 'avalanche' ? 'snowball' : 'avalanche';
  const alternativeStrategySummary = simulatePayoff({
    debts,
    extraMonthlyPayment,
    strategy: altStrategy,
    lumpSumAmount,
    lumpSumMonthIndex,
    startDate,
  });

  const maxLen = Math.max(baseline.monthlySeries.length, accelerated.monthlySeries.length);
  const chartSeries: SimulationPoint[] = [];

  for (let i = 0; i < maxLen; i += 1) {
    const basePt = baseline.monthlySeries[i];
    const accPt = accelerated.monthlySeries[i];
    const refPt = basePt ?? accPt;
    chartSeries.push({
      monthIndex: i,
      periodKey: refPt.periodKey,
      label: refPt.label,
      baselineBalance: basePt ? basePt.totalBalance : 0,
      acceleratedBalance: accPt ? accPt.totalBalance : 0,
      baselineInterestCum: basePt ? basePt.cumulativeInterest : baseline.totalInterest,
      acceleratedInterestCum: accPt ? accPt.cumulativeInterest : accelerated.totalInterest,
    });
  }

  return {
    baseline,
    accelerated,
    chartSeries,
    monthsSaved: Math.max(0, baseline.months - accelerated.months),
    interestSaved: Math.max(0, baseline.totalInterest - accelerated.totalInterest),
    alternativeStrategySummary,
  };
}

export function downsampleSeries<T>(items: T[], maxPoints = 36): T[] {
  if (items.length <= maxPoints) return [...items];
  const step = Math.ceil((items.length - 1) / (maxPoints - 1));
  const result: T[] = [];
  for (let i = 0; i < items.length; i += step) {
    result.push(items[i]);
  }
  const last = items[items.length - 1];
  if (result[result.length - 1] !== last) {
    result.push(last);
  }
  return result;
}

export function buildDebtReminders(
  debts: DebtItem[],
  payments: PaymentRecord[],
  periodKey: string,
  leadDays: number,
  today = new Date(),
): DebtReminder[] {
  const [yStr, mStr] = periodKey.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const maxDayInMonth = getDaysInMonth(year, monthIdx);

  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  const paymentMap = new Map<string, PaymentRecord>();
  for (const p of payments) {
    if (p.periodKey === periodKey) {
      paymentMap.set(p.debtId, p);
    }
  }

  const hasActivePrimary = debts.some(
    (d) => d.status === 'aktif' && d.principalRemaining > 0 && d.paymentPriority !== 'ditunda',
  );

  return debts
    .filter((d) => d.status === 'aktif' || paymentMap.has(d.id))
    .map((debt) => {
      const clampedDueDay = Math.min(Math.max(1, debt.dueDay), maxDayInMonth);
      const dueDate = new Date(year, monthIdx, clampedDueDay);
      const dueDateStr = getTodayDateStr(dueDate);
      const diffMs = dueDate.getTime() - todayMidnight.getTime();
      const daysUntilDue = Math.round(diffMs / (1000 * 60 * 60 * 24));

      const paymentThisMonth = paymentMap.get(debt.id);
      const isPaidThisMonth = Boolean(paymentThisMonth) || debt.status === 'lunas';
      const startPeriod = isValidDateStr(debt.tenorStartDate)
        ? (debt.tenorStartDate as string).slice(0, 7)
        : '';
      const isPrepaidNow = !isPaidThisMonth && Boolean(startPeriod && startPeriod > periodKey);
      const isDeferredNow =
        debt.paymentPriority === 'ditunda' && hasActivePrimary && !isPaidThisMonth && !isPrepaidNow;

      let urgency: ReminderUrgency;
      if (isPaidThisMonth) {
        urgency = 'lunas';
      } else if (isPrepaidNow) {
        urgency = 'dibayar_depan';
      } else if (isDeferredNow) {
        urgency = 'ditunda';
      } else if (daysUntilDue < 0) {
        urgency = 'terlambat';
      } else if (daysUntilDue === 0) {
        urgency = 'hari_ini';
      } else if (daysUntilDue <= leadDays) {
        urgency = 'segera';
      } else {
        urgency = 'terjadwal';
      }

      return {
        debt,
        periodKey,
        dueDateStr,
        dueDateFormatted: `${clampedDueDay} ${INDONESIAN_MONTHS_FULL[monthIdx]} ${year}`,
        daysUntilDue,
        urgency,
        isPaidThisMonth,
        paymentThisMonth,
      };
    })
    .sort((a, b) => {
      const rank: Record<ReminderUrgency, number> = {
        terlambat: 0,
        hari_ini: 1,
        segera: 2,
        terjadwal: 3,
        dibayar_depan: 4,
        ditunda: 5,
        lunas: 6,
      };
      if (rank[a.urgency] !== rank[b.urgency]) {
        return rank[a.urgency] - rank[b.urgency];
      }
      return a.daysUntilDue - b.daysUntilDue;
    });
}

export function generateFinancialTips(
  debts: DebtItem[],
  settings: UserSettings,
  comparison: ComparisonSimulation,
): FinancialTip[] {
  const tips: FinancialTip[] = [];
  const activeDebts = debts.filter((d) => d.status === 'aktif' && d.principalRemaining > 0);

  const totalIncome = settings.monthlySalary + settings.additionalIncome;
  const totalMinPayment = activeDebts.reduce((sum, d) => sum + d.monthlyPayment, 0);
  const cashSurplus = Math.max(
    0,
    totalIncome - settings.livingExpenses - settings.emergencySavings - totalMinPayment,
  );
  const dtiRatio = totalIncome > 0 ? (totalMinPayment / totalIncome) * 100 : 0;

  if (activeDebts.length === 0) {
    return [
      {
        id: 'tip-bebas',
        category: 'kebiasaan',
        title: 'Pertahankan status bebas hutang Anda',
        summary:
          'Tidak ada hutang aktif tercatat saat ini. Alihkan dana yang sebelumnya dipakai untuk cicilan ke dana darurat dan investasi jangka panjang.',
        actionLabel: 'Tambah Hutang Baru',
        targetTab: 'hutang',
        impactNote: 'Target dana darurat: 6x pengeluaran pokok bulanan',
      },
    ];
  }

  // 1. Highest interest rate target
  const highestRateDebt = [...activeDebts].sort(
    (a, b) => b.annualInterestRate - a.annualInterestRate,
  )[0];
  if (highestRateDebt && highestRateDebt.annualInterestRate > 0) {
    tips.push({
      id: 'tip-bunga-tertinggi',
      category: 'prioritas',
      title: `Prioritaskan "${highestRateDebt.name}" terlebih dahulu`,
      summary: `Hutang ini memiliki suku bunga tertinggi (${highestRateDebt.annualInterestRate}%/tahun) dengan sisa ${formatIDR(highestRateDebt.principalRemaining)}. Setiap tambahan pokok yang Anda bayarkan di sini langsung memangkas bunga terbesar.`,
      actionLabel: 'Buka Simulasi Ekstra',
      targetTab: 'simulasi',
      impactNote: `Bunga tahunan tertinggi di portofolio Anda`,
    });
  }

  // 2. DTI Ratio insight
  if (totalIncome > 0) {
    if (dtiRatio > 35) {
      tips.push({
        id: 'tip-dti-tinggi',
        category: 'arus_kas',
        title: `Rasio cicilan Anda mencapai ${Math.round(dtiRatio)}% dari penghasilan`,
        summary: `Idealnya total cicilan bulanan berada di bawah 30% penghasilan (${formatIDR(totalIncome * 0.3)}). Pertimbangkan menunda cicilan konsumtif baru dan fokus menyelesaikan saldo kecil agar ruang napas bulanan segera longgar.`,
        actionLabel: 'Atur Anggaran Gaji',
        targetTab: 'simulasi',
        impactNote: `Kelebihan beban cicilan sekitar ${formatIDR(totalMinPayment - totalIncome * 0.3)}/bulan`,
      });
    } else if (dtiRatio <= 30) {
      tips.push({
        id: 'tip-dti-sehat',
        category: 'arus_kas',
        title: `Rasio cicilan sehat (${Math.round(dtiRatio)}% dari penghasilan)`,
        summary: `Total cicilan minimum (${formatIDR(totalMinPayment)}) masih berada di bawah batas aman 30%. Ini posisi ideal untuk mempercepat pelunasan dengan cicilan ekstra tanpa mengganggu kebutuhan pokok.`,
        actionLabel: 'Optimalkan Sisa Gaji',
        targetTab: 'simulasi',
        impactNote: `Tersisa ruang aman ${formatIDR(cashSurplus)}/bulan untuk ekstra`,
      });
    }
  }

  // 3. Surplus cashflow utilization
  if (cashSurplus > 0) {
    const suggestedExtra = Math.round((cashSurplus * 0.7) / 50000) * 50000;
    const finalSuggestion = Math.max(100000, suggestedExtra);
    tips.push({
      id: 'tip-surplus-gaji',
      category: 'arus_kas',
      title: `Manfaatkan sisa gaji ${formatIDRCompact(cashSurplus)} untuk pelunasan ekstra`,
      summary: `Setelah pengeluaran pokok, dana darurat, dan cicilan minimum, Anda memiliki sisa arus kas ${formatIDR(cashSurplus)}/bulan. Mengalokasikan 70% (${formatIDR(finalSuggestion)}) ke hutang target tetap memberi cadangan fleksibel 30%.`,
      actionLabel: 'Hitung di Simulasi',
      targetTab: 'simulasi',
      impactNote: `Potensi dana ekstra: ${formatIDR(finalSuggestion)}/bulan`,
    });
  }

  // 4. Strategy comparison (Avalanche vs Snowball)
  const currentTotalInterest = comparison.accelerated.totalInterest;
  const altTotalInterest = comparison.alternativeStrategySummary.totalInterest;
  const interestDiff = Math.abs(currentTotalInterest - altTotalInterest);
  const avalancheCheaper =
    settings.strategy === 'avalanche'
      ? currentTotalInterest <= altTotalInterest
      : altTotalInterest <= currentTotalInterest;

  tips.push({
    id: 'tip-strategi-banding',
    category: 'strategi',
    title: avalancheCheaper
      ? 'Metode Avalanche paling hemat bunga untuk Anda'
      : 'Snowball dan Avalanche memberikan hasil seimbang',
    summary:
      interestDiff > 50000
        ? `Berdasarkan susunan hutang Anda, metode Avalanche menghemat sekitar ${formatIDR(interestDiff)} lebih banyak bunga dibanding Snowball. Namun jika Anda butuh motivasi cepat dari cicilan yang segera lunas, Snowball tetap efektif.`
        : `Perbedaan bunga antara Avalanche dan Snowball relatif tipis (${formatIDR(interestDiff)}). Pilih Snowball untuk melunasi saldo terkecil lebih dulu agar daftar tagihan cepat berkurang.`,
    actionLabel: 'Bandingkan Metode',
    targetTab: 'simulasi',
    impactNote: `Selisih total bunga: ${formatIDR(interestDiff)}`,
  });

  // 5. Smallest balance quick win
  const smallestDebt = [...activeDebts].sort(
    (a, b) => a.principalRemaining - b.principalRemaining,
  )[0];
  if (smallestDebt && smallestDebt.id !== highestRateDebt?.id) {
    tips.push({
      id: 'tip-quick-win',
      category: 'strategi',
      title: `Kemenangan cepat: selesaikan "${smallestDebt.name}"`,
      summary: `Saldo tersisa hanya ${formatIDR(smallestDebt.principalRemaining)}. Setelah hutang ini lunas, dana cicilannya (${formatIDR(smallestDebt.monthlyPayment)}/bulan) bisa langsung digulung ke hutang berikutnya (efek bola salju).`,
      actionLabel: 'Lihat Daftar Hutang',
      targetTab: 'hutang',
      impactNote: `Membebaskan arus kas ${formatIDR(smallestDebt.monthlyPayment)}/bulan`,
    });
  }

  // 6. Auto-reminder / late-fee prevention
  tips.push({
    id: 'tip-autodebet',
    category: 'kebiasaan',
    title: 'Aktifkan pengingat H-7 dan bayar segera setelah gajian',
    summary:
      'Denda keterlambatan kartu kredit atau PayLater bisa memakan 1–3% per bulan. Mengatur pengingat otomatis lebih awal dan membayar cicilan di hari gajian mencegah kebocoran biaya denda yang sia-sia.',
    actionLabel: 'Atur Pengingat',
    targetTab: 'pengingat',
    impactNote: `Menghindari denda keterlambatan & bunga majemuk`,
  });

  // 7. THR / Bonus rule
  if (settings.monthlySalary > 0) {
    const bonusHalf = Math.round(settings.monthlySalary * 0.5);
    tips.push({
      id: 'tip-thr',
      category: 'kebiasaan',
      title: 'Terapkan aturan 50% untuk THR atau bonus tahunan',
      summary: `Saat menerima THR atau bonus setara 1 bulan gaji (${formatIDR(settings.monthlySalary)}), sisihkan minimal 50% (${formatIDR(bonusHalf)}) sebagai pembayaran ekstra sekaligus ke pokok hutang berbunga tinggi.`,
      actionLabel: 'Coba Bonus di Kalkulator',
      targetTab: 'simulasi',
      impactNote: `Contoh simulasi bonus: ${formatIDR(bonusHalf)}`,
    });
  }

  return tips;
}
