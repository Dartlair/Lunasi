import {
  AntiSqueezePlan,
  ComparisonSimulation,
  DailyBudgetPlan,
  DebtItem,
  DebtReminder,
  MilestoneItem,
  PaymentWeekBucket,
  TransactionRecord,
  UserSettings,
  WalletItem,
} from '../types';
import { formatIDR, formatPeriodLabel, getDaysInMonth, toPeriodKey } from './debtMath';

export function calculateHealthyDailyBudget(
  debts: DebtItem[],
  settings: UserSettings,
  referenceDate = new Date(),
): DailyBudgetPlan {
  const activeDebts = debts.filter((d) => d.status === 'aktif' && d.principalRemaining > 0);
  const primaryActive = activeDebts.filter((d) => (d.paymentPriority ?? 'utama') !== 'ditunda');
  const obligationDebts = primaryActive.length > 0 ? primaryActive : activeDebts;
  const totalIncome = Math.max(0, settings.monthlySalary + settings.additionalIncome);
  const totalMinDebt = obligationDebts.reduce((sum, d) => sum + d.monthlyPayment, 0);
  const fixedCommitments =
    totalMinDebt + settings.extraMonthlyBudget + settings.emergencySavings;

  const monthlyFlexiblePool = Math.max(0, totalIncome - fixedCommitments);
  const daysInMonth = getDaysInMonth(referenceDate.getFullYear(), referenceDate.getMonth());
  const remainingDaysInMonth = Math.max(1, daysInMonth - referenceDate.getDate() + 1);

  const rawDaily = Math.floor(monthlyFlexiblePool / 30 / 1000) * 1000;
  const recommendedDailyBudget = Math.max(0, rawDaily);
  const weekdayBudget = Math.round((recommendedDailyBudget * 0.9) / 1000) * 1000;
  const weekendBudget = Math.round((recommendedDailyBudget * 1.25) / 1000) * 1000;

  let healthStatus: DailyBudgetPlan['healthStatus'] = 'sehat';
  if (recommendedDailyBudget < 50_000) healthStatus = 'terjepit';
  else if (recommendedDailyBudget < 90_000) healthStatus = 'ketat';

  const splits = [
    { label: 'Makan & Minum', percent: 45 },
    { label: 'Transportasi', percent: 20 },
    { label: 'Kebutuhan Harian', percent: 20 },
    { label: 'Fleksibel / Istirahat', percent: 15 },
  ];

  return {
    totalIncome,
    fixedCommitments,
    monthlyFlexiblePool,
    recommendedDailyBudget,
    weekdayBudget,
    weekendBudget,
    remainingDaysInMonth,
    healthStatus,
    allocations: splits.map((s) => {
      const monthlyAmount = Math.round((monthlyFlexiblePool * s.percent) / 100);
      return {
        label: s.label,
        percent: s.percent,
        monthlyAmount,
        dailyAmount: Math.round(monthlyAmount / 30 / 1000) * 1000,
      };
    }),
  };
}

export function buildDebtMilestones(
  debts: DebtItem[],
  comparison: ComparisonSimulation,
  startDate = new Date(),
): MilestoneItem[] {
  const milestones: MilestoneItem[] = [];
  const totalOriginal = debts.reduce(
    (sum, d) => sum + Math.max(d.principalOriginal, d.principalRemaining),
    0,
  );
  const activeDebts = debts.filter((d) => d.status === 'aktif' && d.principalRemaining > 0);
  const currentRemaining = activeDebts.reduce((sum, d) => sum + d.principalRemaining, 0);
  const currentPaidRatio =
    totalOriginal > 0 ? ((totalOriginal - currentRemaining) / totalOriginal) * 100 : 100;

  // Percentage progress milestones (25%, 50%, 75%)
  const pctTargets = [25, 50, 75];
  for (const pct of pctTargets) {
    const targetBalance = totalOriginal * (1 - pct / 100);
    if (totalOriginal <= 0) continue;

    if (currentPaidRatio >= pct) {
      milestones.push({
        id: `ms-pct-${pct}`,
        kind: 'progress',
        title: `${pct}% Hutang Terbayar`,
        subtitle: `Saldo tersisa di bawah ${formatIDR(targetBalance)}`,
        targetDateLabel: 'Sudah tercapai',
        monthsFromNow: 0,
        reached: true,
      });
    } else {
      const hitPoint = comparison.accelerated.monthlySeries.find(
        (p) => p.totalBalance <= targetBalance,
      );
      milestones.push({
        id: `ms-pct-${pct}`,
        kind: 'progress',
        title: `${pct}% Hutang Terbayar`,
        subtitle: `Sisa hutang turun ke ${formatIDR(targetBalance)}`,
        targetDateLabel: hitPoint
          ? formatPeriodLabel(hitPoint.periodKey, true)
          : comparison.accelerated.payoffDateLabel,
        monthsFromNow: hitPoint ? hitPoint.monthIndex : comparison.accelerated.months,
        reached: false,
      });
    }
  }

  // Individual debt payoff milestones
  for (const item of comparison.accelerated.debtFreeOrder) {
    const debt = debts.find((d) => d.id === item.debtId);
    milestones.push({
      id: `ms-debt-${item.debtId}`,
      kind: 'debt',
      title: `Lunas: ${item.debtName}`,
      subtitle: debt
        ? `Membebaskan cicilan ${formatIDR(debt.monthlyPayment)}/bulan`
        : 'Hutang selesai sepenuhnya',
      targetDateLabel: item.label,
      monthsFromNow: item.monthIndex,
      freedMonthly: debt?.monthlyPayment ?? 0,
      reached: false,
    });
  }

  // Final 100% Debt-Free milestone
  const finalPeriod =
    activeDebts.length === 0
      ? formatPeriodLabel(toPeriodKey(startDate), true)
      : comparison.accelerated.payoffDateLabel;

  milestones.push({
    id: 'ms-bebas-100',
    kind: 'bebas',
    title: 'Bebas Hutang 100%',
    subtitle: 'Seluruh cicilan selesai, arus kas penuh menjadi milik Anda',
    targetDateLabel: finalPeriod,
    monthsFromNow: activeDebts.length === 0 ? 0 : comparison.accelerated.months,
    reached: activeDebts.length === 0,
  });

  return milestones.sort((a, b) => {
    if (a.reached !== b.reached) return a.reached ? -1 : 1;
    if (a.monthsFromNow !== b.monthsFromNow) return a.monthsFromNow - b.monthsFromNow;
    const rank = { progress: 0, debt: 1, bebas: 2 };
    return rank[a.kind] - rank[b.kind];
  });
}

export function buildAntiSqueezePlan(
  debts: DebtItem[],
  wallets: WalletItem[],
  reminders: DebtReminder[],
  settings: UserSettings,
): AntiSqueezePlan {
  const activeDebts = debts.filter((d) => d.status === 'aktif' && d.principalRemaining > 0);
  const primaryActive = activeDebts.filter((d) => (d.paymentPriority ?? 'utama') !== 'ditunda');
  const obligationDebts = primaryActive.length > 0 ? primaryActive : activeDebts;
  const totalLiquidBalance = wallets.reduce((sum, w) => sum + w.balance, 0);
  const totalIncome = settings.monthlySalary + settings.additionalIncome;
  const totalMinDebt = obligationDebts.reduce((sum, d) => sum + d.monthlyPayment, 0);
  const unpaidBillsThisMonth = reminders
    .filter((r) => !r.isPaidThisMonth && r.urgency !== 'ditunda')
    .reduce((sum, r) => sum + r.debt.monthlyPayment, 0);

  const liquidityGap = totalLiquidBalance - unpaidBillsThisMonth;
  const minimumHealthyLivingFloor = Math.max(settings.livingExpenses, 2_250_000);
  const monthlySurplusAfterDebt =
    totalIncome - totalMinDebt - settings.emergencySavings - minimumHealthyLivingFloor;
  const safeMaxExtraPayment = Math.max(
    0,
    Math.floor((Math.max(0, monthlySurplusAfterDebt) * 0.7) / 50_000) * 50_000,
  );
  const dtiRatio = totalIncome > 0 ? Math.round((totalMinDebt / totalIncome) * 100) : 0;

  let safetyStatus: AntiSqueezePlan['safetyStatus'] = 'aman';
  if (liquidityGap < 0 || monthlySurplusAfterDebt < 0 || dtiRatio > 42) {
    safetyStatus = 'terjepit';
  } else if (dtiRatio > 30 || settings.extraMonthlyBudget > safeMaxExtraPayment + 250_000) {
    safetyStatus = 'waspada';
  }

  const weekMeta: { weekNumber: 1 | 2 | 3 | 4; label: string; dayRange: string; min: number; max: number }[] = [
    { weekNumber: 1, label: 'Minggu 1', dayRange: 'Tgl 1–7', min: 1, max: 7 },
    { weekNumber: 2, label: 'Minggu 2', dayRange: 'Tgl 8–14', min: 8, max: 14 },
    { weekNumber: 3, label: 'Minggu 3', dayRange: 'Tgl 15–21', min: 15, max: 21 },
    { weekNumber: 4, label: 'Minggu 4', dayRange: 'Tgl 22–31', min: 22, max: 31 },
  ];

  const weeks: PaymentWeekBucket[] = weekMeta.map((wm) => {
    const items = obligationDebts
      .filter((d) => d.dueDay >= wm.min && d.dueDay <= wm.max)
      .sort((a, b) => a.dueDay - b.dueDay);
    return {
      weekNumber: wm.weekNumber,
      label: wm.label,
      dayRange: wm.dayRange,
      isPaydayWeek: settings.paydayDay >= wm.min && settings.paydayDay <= wm.max,
      debts: items,
      subtotal: items.reduce((sum, d) => sum + d.monthlyPayment, 0),
    };
  });

  const recommendations: { title: string; detail: string }[] = [];

  if (liquidityGap < 0) {
    recommendations.push({
      title: 'Tutup celah likuiditas tagihan bulan ini terlebih dahulu',
      detail: `Saldo seluruh dompet Anda (${formatIDR(totalLiquidBalance)}) masih kurang ${formatIDR(Math.abs(liquidityGap))} dibanding tagihan yang belum dibayar bulan ini (${formatIDR(unpaidBillsThisMonth)}). Tunda sementara pembayaran ekstra agar kas harian tidak habis.`,
    });
  } else {
    recommendations.push({
      title: 'Saldo dompet mencukupi tagihan tersisa bulan ini',
      detail: `Setelah seluruh tagihan belum lunas bulan ini (${formatIDR(unpaidBillsThisMonth)}) dibayar, masih tersedia bantalan kas ${formatIDR(liquidityGap)} di dompet Anda.`,
    });
  }

  const heaviestWeek = [...weeks].sort((a, b) => b.subtotal - a.subtotal)[0];
  if (heaviestWeek && heaviestWeek.subtotal > 0 && heaviestWeek.subtotal > totalMinDebt * 0.45) {
    recommendations.push({
      title: `Pisahkan dana sejak gajian (Tgl ${settings.paydayDay}) untuk ${heaviestWeek.label}`,
      detail: `Sebanyak ${formatIDR(heaviestWeek.subtotal)} cicilan menumpuk di ${heaviestWeek.label} (${heaviestWeek.dayRange}). Langsung sisihkan ke rekening khusus cicilan saat gaji masuk supaya tidak terpakai kebutuhan harian.`,
    });
  }

  if (settings.extraMonthlyBudget > safeMaxExtraPayment && safeMaxExtraPayment > 0) {
    recommendations.push({
      title: 'Batas ekstra aman agar hidup tetap lega',
      detail: `Target ekstra Anda saat ini (${formatIDR(settings.extraMonthlyBudget)}/bln) melebihi batas nyaman. Pertimbangkan menurunkan ekstra ke ${formatIDR(safeMaxExtraPayment)}/bln supaya budget makan dan dana darurat tetap aman.`,
    });
  } else if (safeMaxExtraPayment > 0) {
    recommendations.push({
      title: 'Ruang ekstra aman tersedia tanpa mengorbankan kebutuhan',
      detail: `Anda dapat mengalokasikan hingga ${formatIDR(safeMaxExtraPayment)}/bln sebagai pembayaran ekstra sambil tetap menjaga pengeluaran pokok minimal ${formatIDR(minimumHealthyLivingFloor)}/bln.`,
    });
  }

  if (dtiRatio > 35) {
    recommendations.push({
      title: 'Pertimbangkan negosiasi tanggal jatuh tempo atau keringanan bunga',
      detail: `Rasio cicilan ${dtiRatio}% termasuk padat. Anda bisa meminta bank memindahkan tanggal jatuh tempo mendekati tanggal gajian (${settings.paydayDay}) atau melunasi saldo terkecil dulu agar jumlah cicilan cepat berkurang.`,
    });
  }

  return {
    safetyStatus,
    totalLiquidBalance,
    unpaidBillsThisMonth,
    liquidityGap,
    monthlySurplusAfterDebt,
    safeMaxExtraPayment,
    minimumHealthyLivingFloor,
    dtiRatio,
    weeks,
    recommendations,
  };
}

export interface SpendingCategorySummary {
  category: string;
  amount: number;
  percent: number;
}

export interface SpendingSnapshot {
  todayExpense: number;
  todayIncome: number;
  dailyBudgetLimit: number;
  todayRemaining: number;
  todayUsagePercent: number;
  todayStatus: 'aman' | 'mendekati' | 'melebihi';
  monthExpense: number;
  monthIncome: number;
  monthNet: number;
  expenseByCategory: SpendingCategorySummary[];
}

export function calculateDailyAndMonthlySpending(
  transactions: TransactionRecord[],
  todayDateStr: string,
  currentPeriodKey: string,
  dailyBudgetLimit: number,
): SpendingSnapshot {
  let todayExpense = 0;
  let todayIncome = 0;
  let monthExpense = 0;
  let monthIncome = 0;
  const catMap = new Map<string, number>();

  for (const t of transactions) {
    if (t.txDate === todayDateStr) {
      if (t.type === 'pengeluaran') todayExpense += t.amount;
      if (t.type === 'pemasukan') todayIncome += t.amount;
    }
    if (t.txDate.startsWith(currentPeriodKey)) {
      if (t.type === 'pengeluaran') {
        monthExpense += t.amount;
        const cat = t.category || 'Lainnya';
        catMap.set(cat, (catMap.get(cat) ?? 0) + t.amount);
      }
      if (t.type === 'pemasukan') monthIncome += t.amount;
    }
  }

  const safeLimit = Math.max(0, dailyBudgetLimit);
  const todayRemaining = safeLimit - todayExpense;
  const todayUsagePercent =
    safeLimit > 0 ? Math.round((todayExpense / safeLimit) * 100) : todayExpense > 0 ? 100 : 0;

  let todayStatus: SpendingSnapshot['todayStatus'] = 'aman';
  if (safeLimit > 0 && todayExpense > safeLimit) {
    todayStatus = 'melebihi';
  } else if (safeLimit > 0 && todayUsagePercent >= 75) {
    todayStatus = 'mendekati';
  }

  const expenseByCategory: SpendingCategorySummary[] = Array.from(catMap.entries())
    .map(([category, amount]) => ({
      category,
      amount: Math.round(amount),
      percent: monthExpense > 0 ? Math.round((amount / monthExpense) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  return {
    todayExpense: Math.round(todayExpense),
    todayIncome: Math.round(todayIncome),
    dailyBudgetLimit: Math.round(safeLimit),
    todayRemaining: Math.round(todayRemaining),
    todayUsagePercent,
    todayStatus,
    monthExpense: Math.round(monthExpense),
    monthIncome: Math.round(monthIncome),
    monthNet: Math.round(monthIncome - monthExpense),
    expenseByCategory,
  };
}

