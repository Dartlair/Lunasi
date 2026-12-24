import { DebtItem } from '../types';
import { formatPeriodLabel, shiftPeriodKey, simulatePayoff, toPeriodKey } from './debtMath';
import { EarlyPaymentRule, resolveEarlyPaymentRule } from './paymentRules';

export type AlternatingMode = 'single_rotate' | 'split_rotate' | 'priority_fill';

export interface AlternatingPrepayConfig {
  monthlySalary: number;
  additionalIncome: number;
  includeLivingExpenses: boolean;
  livingExpenses: number;
  includeEmergencySavings: boolean;
  emergencySavings: number;
  rotationDebtIds: string[];
  mode: AlternatingMode;
  /** Optional target extra/early payment per month; always clamped <= safe cap */
  customExtraCap?: number | null;
  /** Enforce real-world provider rules (SeaBank: 1x/mo or full payoff; SPinjam: multi-month multiples) */
  enforceProviderRules?: boolean;
  /** Optional per-debt override for EarlyPaymentRule */
  paymentRuleOverrides?: Record<string, EarlyPaymentRule>;
  maxMonths?: number;
  referenceDate?: Date;
}

export interface AlternatingAllocation {
  debtId: string;
  debtName: string;
  amount: number;
  monthsAheadEquivalent: number;
  paidOffThisMonth: boolean;
  paymentKind?: 'normal' | 'multi_month' | 'full_payoff';
  installmentMultiple?: number;
}

export interface AlternatingMonthRow {
  monthIndex: number;
  periodKey: string;
  label: string;
  totalIncome: number;
  essentialOutflow: number;
  savingsOutflow: number;
  minimumPaymentTotal: number;
  earlyPaymentTotal: number;
  sinkingFundContribution: number;
  sinkingFundBalance: number;
  sinkingFundTargetName: string;
  totalDebtOutflow: number;
  totalOutflow: number;
  remainingCash: number;
  isShortfall: boolean;
  shortfallAmount: number;
  allocations: AlternatingAllocation[];
  totalRemainingBalance: number;
  interestPaid: number;
}

export interface AlternatingPrepayResult {
  totalIncome: number;
  effectiveEssentials: number;
  effectiveSavings: number;
  maxDebtBudget: number;
  initialMinimums: number;
  safeInitialExtraCap: number;
  appliedMonthlyExtraCap: number;
  rows: AlternatingMonthRow[];
  months: number;
  payoffDateLabel: string;
  totalInterest: number;
  totalPaid: number;
  baselineMonths: number;
  baselinePayoffDateLabel: string;
  baselineInterest: number;
  monthsSaved: number;
  interestSaved: number;
  peakMonthlyOutflow: number;
  lowestRemainingCash: number;
  neverExceedsIncome: boolean;
  shortfallMonthsCount: number;
  sinkingFundPeak: number;
  providerRulesApplied: boolean;
  debtFreeOrder: { debtId: string; debtName: string; monthIndex: number; label: string }[];
  selectedDebtCount: number;
}

interface WorkingDebt {
  id: string;
  name: string;
  balance: number;
  originalPrincipal: number;
  monthlyRate: number;
  adminFeeMonthly: number;
  minPayment: number;
  interestType: 'efektif' | 'flat';
  isDeferred: boolean;
  startPeriodKey: string;
  paymentRule: EarlyPaymentRule;
  paidOffMonth: number | null;
}

function getStartPeriodKey(debt: DebtItem): string {
  return typeof debt.tenorStartDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(debt.tenorStartDate)
    ? debt.tenorStartDate.slice(0, 7)
    : '';
}

function sanitizeMoney(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

/**
 * Simulates alternating early / prepaid payments across a user-selected list of debts,
 * strictly enforcing: essentials + savings + minimum payments + early payments <= salary + additional income.
 */
export function simulateAlternatingPrepay(
  debts: DebtItem[],
  config: AlternatingPrepayConfig,
): AlternatingPrepayResult {
  const refDate = config.referenceDate ?? new Date();
  const basePeriod = toPeriodKey(refDate);
  const maxMonths = Math.min(240, Math.max(1, config.maxMonths ?? 180));

  const totalIncome =
    sanitizeMoney(config.monthlySalary) + sanitizeMoney(config.additionalIncome);
  const effectiveEssentials = config.includeLivingExpenses
    ? sanitizeMoney(config.livingExpenses)
    : 0;
  const effectiveSavings = config.includeEmergencySavings
    ? sanitizeMoney(config.emergencySavings)
    : 0;
  const maxDebtBudget = Math.max(0, totalIncome - effectiveEssentials - effectiveSavings);

  // Baseline (no extra/early payments) for honest comparison
  const baseline = simulatePayoff({
    debts,
    extraMonthlyPayment: 0,
    strategy: 'avalanche',
    lumpSumAmount: 0,
    lumpSumMonthIndex: 1,
    startDate: refDate,
  });

  const activeDebts = debts.filter((d) => d.status === 'aktif' && d.principalRemaining > 0);
  if (activeDebts.length === 0) {
    return {
      totalIncome,
      effectiveEssentials,
      effectiveSavings,
      maxDebtBudget,
      initialMinimums: 0,
      safeInitialExtraCap: maxDebtBudget,
      appliedMonthlyExtraCap: 0,
      rows: [],
      months: 0,
      payoffDateLabel: 'Sudah bebas hutang',
      totalInterest: 0,
      totalPaid: 0,
      baselineMonths: baseline.months,
      baselinePayoffDateLabel: baseline.payoffDateLabel,
      baselineInterest: baseline.totalInterest,
      monthsSaved: 0,
      interestSaved: 0,
      peakMonthlyOutflow: effectiveEssentials + effectiveSavings,
      lowestRemainingCash: maxDebtBudget,
      neverExceedsIncome: effectiveEssentials + effectiveSavings <= totalIncome,
      shortfallMonthsCount: effectiveEssentials + effectiveSavings > totalIncome ? 1 : 0,
      sinkingFundPeak: 0,
      providerRulesApplied: Boolean(config.enforceProviderRules),
      debtFreeOrder: [],
      selectedDebtCount: 0,
    };
  }

  const maxPrepaidPausePeriod = shiftPeriodKey(basePeriod, 24);
  const enforceRules = Boolean(config.enforceProviderRules);
  const working: WorkingDebt[] = activeDebts.map((d) => ({
    id: d.id,
    name: d.name,
    balance: d.principalRemaining,
    originalPrincipal: d.principalOriginal > 0 ? d.principalOriginal : d.principalRemaining,
    monthlyRate: Math.max(0, d.annualInterestRate) / 100 / 12,
    adminFeeMonthly: Math.max(0, d.adminFeeMonthly ?? 0),
    minPayment: Math.max(0, d.monthlyPayment),
    interestType: d.interestType === 'flat' ? 'flat' : 'efektif',
    isDeferred: d.paymentPriority === 'ditunda',
    startPeriodKey: getStartPeriodKey(d),
    paymentRule: enforceRules
      ? resolveEarlyPaymentRule(d, config.paymentRuleOverrides)
      : 'flexible',
    paidOffMonth: null,
  }));

  // Preserve exact user-specified rotation order for valid active debts
  const validIdSet = new Set(working.map((w) => w.id));
  const rotationIds = config.rotationDebtIds.filter(
    (id, idx, arr) => validIdSet.has(id) && arr.indexOf(id) === idx,
  );

  // Initial minimum obligations (for display & initial cap slider)
  const initialNextPeriod = shiftPeriodKey(basePeriod, 1);
  const hasInitialPrimary = working.some((w) => !w.isDeferred && w.balance > 0.5);
  const initialMinimums = Math.round(
    working
      .filter(
        (w) =>
          !(w.startPeriodKey && w.startPeriodKey > initialNextPeriod && w.startPeriodKey <= maxPrepaidPausePeriod) &&
          (!hasInitialPrimary || !w.isDeferred),
      )
      .reduce((sum, w) => sum + Math.min(w.balance, w.minPayment), 0),
  );
  const safeInitialExtraCap = Math.max(0, maxDebtBudget - initialMinimums);
  const appliedMonthlyExtraCap =
    config.customExtraCap == null
      ? safeInitialExtraCap
      : Math.min(safeInitialExtraCap, sanitizeMoney(config.customExtraCap));

  const rows: AlternatingMonthRow[] = [];
  const debtFreeOrder: { debtId: string; debtName: string; monthIndex: number; label: string }[] = [];
  let cumulativeInterest = 0;
  let totalPaid = 0;
  let peakMonthlyOutflow = 0;
  let lowestRemainingCash = Number.POSITIVE_INFINITY;
  let neverExceedsIncome = true;
  let shortfallMonthsCount = 0;
  let sinkingFundBalance = 0;
  let sinkingFundPeak = 0;
  let rotationCursor = 0;

  for (let monthIndex = 1; monthIndex <= maxMonths; monthIndex++) {
    const remainingTotalStart = working.reduce((sum, w) => sum + w.balance, 0);
    if (remainingTotalStart <= 0.5) break;

    const periodKey = shiftPeriodKey(basePeriod, monthIndex);
    const label = formatPeriodLabel(periodKey, true);

    const isPrepaidPaused = (w: WorkingDebt) =>
      Boolean(
        w.startPeriodKey &&
          w.startPeriodKey > periodKey &&
          w.startPeriodKey <= maxPrepaidPausePeriod,
      );

    // 1. Accrue monthly interest only on non-paused active debts
    let monthInterest = 0;
    for (const item of working) {
      if (item.balance <= 0.5 || isPrepaidPaused(item)) continue;
      const baseForInterest =
        item.interestType === 'flat' ? item.originalPrincipal : item.balance;
      const rawInterest = baseForInterest * item.monthlyRate + item.adminFeeMonthly;
      const interest =
        item.interestType === 'flat' ? Math.min(rawInterest, item.balance * 2) : rawInterest;
      item.balance += interest;
      monthInterest += interest;
    }

    // 2. Pay scheduled minimum payments for non-paused active phase debts
    const hasActivePrimary = working.some((w) => !w.isDeferred && w.balance > 0.5);
    let minPaidTotal = 0;
    for (const item of working) {
      if (item.balance <= 0.5 || isPrepaidPaused(item)) continue;
      if (hasActivePrimary && item.isDeferred) continue;
      const pay = Math.min(item.balance, item.minPayment);
      item.balance -= pay;
      minPaidTotal += pay;
      if (item.balance <= 0.5 && item.paidOffMonth === null) {
        item.balance = 0;
        item.paidOffMonth = monthIndex;
        debtFreeOrder.push({
          debtId: item.id,
          debtName: item.name,
          monthIndex,
          label,
        });
      }
    }

    // 3. Strictly compute remaining safe cashflow room for early / prepaid payments.
    // Roll over freed minimums from paid-off debts (matching simulatePayoff baseline)
    // while keeping the user's reserved monthly living buffer intact and never exceeding total income.
    const roomForEarly = Math.max(0, maxDebtBudget - minPaidTotal);
    const reservedBuffer =
      config.customExtraCap == null
        ? 0
        : Math.max(0, safeInitialExtraCap - sanitizeMoney(config.customExtraCap));
    const targetEarlyBudget =
      config.customExtraCap == null
        ? roomForEarly
        : Math.min(roomForEarly, Math.max(0, maxDebtBudget - reservedBuffer - minPaidTotal));

    // Only eligible selected debts that still carry a balance (even if their scheduled min is prepaid-paused!)
    const eligibleRotation = rotationIds
      .map((id) => working.find((w) => w.id === id))
      .filter((w): w is WorkingDebt => Boolean(w && w.balance > 0.5));

    const allocationsMap = new Map<string, AlternatingAllocation>();
    let earlyPaidTotal = 0;
    let usedFromSinkingFund = 0;
    let sinkingFundContribution = 0;
    let sinkingFundTargetName = '';
    let remainingBudget = targetEarlyBudget;

    const recordDebtPaidOff = (target: WorkingDebt) => {
      if (target.balance <= 0.5 && target.paidOffMonth === null) {
        target.balance = 0;
        target.paidOffMonth = monthIndex;
        debtFreeOrder.push({
          debtId: target.id,
          debtName: target.name,
          monthIndex,
          label,
        });
        return true;
      }
      return false;
    };

    const upsertAllocation = (
      target: WorkingDebt,
      pay: number,
      paidOffThisMonth: boolean,
      paymentKind: AlternatingAllocation['paymentKind'],
      installmentMultiple?: number,
    ) => {
      const prev = allocationsMap.get(target.id);
      const totalAllocated = (prev?.amount ?? 0) + pay;
      const mergedMultiple =
        installmentMultiple != null
          ? (prev?.installmentMultiple ?? 0) + installmentMultiple
          : prev?.installmentMultiple;
      allocationsMap.set(target.id, {
        debtId: target.id,
        debtName: target.name,
        amount: Math.round(totalAllocated),
        monthsAheadEquivalent:
          target.minPayment > 0 ? Number((totalAllocated / target.minPayment).toFixed(1)) : 0,
        paidOffThisMonth: paidOffThisMonth || Boolean(prev?.paidOffThisMonth),
        paymentKind:
          paymentKind === 'full_payoff' || prev?.paymentKind === 'full_payoff'
            ? 'full_payoff'
            : paymentKind ?? prev?.paymentKind ?? 'normal',
        installmentMultiple: mergedMultiple,
      });
    };

    const applyEarly = (target: WorkingDebt, amount: number): number => {
      if (amount <= 0.5 || target.balance <= 0.5) return 0;

      // Full payoff check for `monthly_or_full` (SeaBank Pinjam: NO partial double payments!)
      if (enforceRules && target.paymentRule === 'monthly_or_full') {
        const totalAvailableForFull = sinkingFundBalance + remainingBudget;
        if (totalAvailableForFull + 0.5 >= target.balance) {
          const pay = target.balance;
          const fromSink = Math.min(sinkingFundBalance, pay);
          const fromBudget = Math.max(0, pay - fromSink);
          sinkingFundBalance = Math.max(0, sinkingFundBalance - fromSink);
          usedFromSinkingFund += fromSink;
          remainingBudget = Math.max(0, remainingBudget - fromBudget);
          target.balance -= pay;
          earlyPaidTotal += pay;
          const paidOffThisMonth = recordDebtPaidOff(target);
          upsertAllocation(target, pay, paidOffThisMonth, 'full_payoff');
          return pay;
        }
        return 0;
      }

      // Multi-month installment rule for `multi_month` (SPinjam: integer multiples or full payoff)
      if (enforceRules && target.paymentRule === 'multi_month') {
        const effectiveCap = Math.min(amount, remainingBudget);
        if (effectiveCap + 0.5 >= target.balance) {
          const pay = target.balance;
          target.balance -= pay;
          earlyPaidTotal += pay;
          remainingBudget = Math.max(0, remainingBudget - pay);
          const paidOffThisMonth = recordDebtPaidOff(target);
          upsertAllocation(target, pay, paidOffThisMonth, 'full_payoff');
          return pay;
        }
        if (target.minPayment > 0 && effectiveCap >= target.minPayment) {
          const count = Math.floor(effectiveCap / target.minPayment);
          const pay = Math.min(target.balance, count * target.minPayment);
          if (count <= 0 || pay <= 0.5) return 0;
          target.balance -= pay;
          earlyPaidTotal += pay;
          remainingBudget = Math.max(0, remainingBudget - pay);
          const paidOffThisMonth = recordDebtPaidOff(target);
          upsertAllocation(
            target,
            pay,
            paidOffThisMonth,
            paidOffThisMonth ? 'full_payoff' : 'multi_month',
            count,
          );
          return pay;
        }
        return 0;
      }

      // Flexible: arbitrary extra amount
      const pay = Math.min(target.balance, amount, remainingBudget);
      if (pay <= 0.5) return 0;
      target.balance -= pay;
      earlyPaidTotal += pay;
      remainingBudget = Math.max(0, remainingBudget - pay);
      const paidOffThisMonth = recordDebtPaidOff(target);
      upsertAllocation(
        target,
        pay,
        paidOffThisMonth,
        paidOffThisMonth ? 'full_payoff' : 'normal',
      );
      return pay;
    };

    const parkInSinkingFund = (amount: number, targetName: string) => {
      const safe = Math.min(amount, remainingBudget);
      if (safe <= 0.5) return;
      sinkingFundBalance += safe;
      sinkingFundContribution += safe;
      sinkingFundTargetName = targetName;
      remainingBudget = Math.max(0, remainingBudget - safe);
    };

    const monthlyFullTargets = eligibleRotation.filter(
      (w) => w.paymentRule === 'monthly_or_full' && w.balance > 0.5,
    );

    // If all monthly_or_full debts are already cleared (or removed from rotation), release sinking fund cleanly
    if (enforceRules && monthlyFullTargets.length === 0 && sinkingFundBalance > 0.5) {
      const released = sinkingFundBalance;
      sinkingFundBalance = 0;
      // Released cash came from previous months' savings, so track it as non-new-outflow
      for (const candidate of eligibleRotation) {
        if (candidate.balance <= 0.5) continue;
        const pay = Math.min(candidate.balance, released);
        candidate.balance -= pay;
        earlyPaidTotal += pay;
        usedFromSinkingFund += pay;
        const paidOffThisMonth = recordDebtPaidOff(candidate);
        upsertAllocation(
          candidate,
          pay,
          paidOffThisMonth,
          paidOffThisMonth ? 'full_payoff' : 'normal',
        );
        break;
      }
    }

    if ((remainingBudget > 0.5 || sinkingFundBalance > 0.5) && eligibleRotation.length > 0) {
      // 1. If a `monthly_or_full` debt can be paid off in full right now using sinkingFund + budget, do it!
      if (enforceRules && sinkingFundBalance > 0.5) {
        for (const mf of monthlyFullTargets) {
          if (mf.balance > 0.5 && sinkingFundBalance + remainingBudget + 0.5 >= mf.balance) {
            applyEarly(mf, mf.balance);
            break;
          }
        }
      }

      if (remainingBudget > 0.5) {
        if (config.mode === 'priority_fill') {
          for (const debt of eligibleRotation) {
            if (remainingBudget <= 0.5 || debt.balance <= 0.5) continue;
            if (enforceRules && debt.paymentRule === 'monthly_or_full') {
              if (sinkingFundBalance + remainingBudget + 0.5 >= debt.balance) {
                applyEarly(debt, debt.balance);
              } else {
                parkInSinkingFund(remainingBudget, debt.name);
                break;
              }
            } else {
              applyEarly(debt, remainingBudget);
            }
          }
        } else if (config.mode === 'split_rotate' && eligibleRotation.length >= 2) {
          const firstIdx = rotationCursor % eligibleRotation.length;
          const secondIdx = (rotationCursor + 1) % eligibleRotation.length;
          const first = eligibleRotation[firstIdx];
          const second = eligibleRotation[secondIdx];
          const half = Math.floor(remainingBudget / 2);

          const allocateSlot = (slotDebt: WorkingDebt, share: number) => {
            if (share <= 0.5 || slotDebt.balance <= 0.5) return;
            if (enforceRules && slotDebt.paymentRule === 'monthly_or_full') {
              if (sinkingFundBalance + remainingBudget + 0.5 >= slotDebt.balance) {
                applyEarly(slotDebt, slotDebt.balance);
              } else {
                parkInSinkingFund(share, slotDebt.name);
              }
            } else {
              applyEarly(slotDebt, share);
            }
          };

          allocateSlot(first, half);
          allocateSlot(second, Math.min(half, remainingBudget));

          if (remainingBudget > 0.5) {
            for (let offset = 0; offset < eligibleRotation.length; offset++) {
              if (remainingBudget <= 0.5) break;
              const candidate = eligibleRotation[(firstIdx + offset) % eligibleRotation.length];
              if (enforceRules && candidate.paymentRule === 'monthly_or_full') continue;
              applyEarly(candidate, remainingBudget);
            }
          }
          rotationCursor = (rotationCursor + 1) % eligibleRotation.length;
        } else {
          // single_rotate: 1 debt gets the full alternating early payment per month, cycling cleanly
          const startIdx = rotationCursor % eligibleRotation.length;
          const primaryTurn = eligibleRotation[startIdx];
          if (enforceRules && primaryTurn.paymentRule === 'monthly_or_full') {
            if (sinkingFundBalance + remainingBudget + 0.5 >= primaryTurn.balance) {
              applyEarly(primaryTurn, primaryTurn.balance);
            } else {
              parkInSinkingFund(remainingBudget, primaryTurn.name);
            }
          } else {
            for (let offset = 0; offset < eligibleRotation.length; offset++) {
              if (remainingBudget <= 0.5) break;
              const candidate = eligibleRotation[(startIdx + offset) % eligibleRotation.length];
              if (enforceRules && candidate.paymentRule === 'monthly_or_full') continue;
              applyEarly(candidate, remainingBudget);
            }
          }
          rotationCursor = (rotationCursor + 1) % eligibleRotation.length;
        }
      }

      // Park any unspent remainder (e.g., after SPinjam integer multiples) into sinking fund for a monthly_or_full debt
      if (enforceRules && remainingBudget > 0.5) {
        const remainingMf = eligibleRotation.find(
          (w) => w.paymentRule === 'monthly_or_full' && w.balance > 0.5,
        );
        if (remainingMf) {
          parkInSinkingFund(remainingBudget, remainingMf.name);
        }
      }
    }

    sinkingFundPeak = Math.max(sinkingFundPeak, Math.round(sinkingFundBalance));

    const newCashEarlyPaid = Math.max(0, earlyPaidTotal - usedFromSinkingFund);
    const totalDebtOutflow = Math.round(minPaidTotal + earlyPaidTotal);
    const totalOutflow =
      effectiveEssentials +
      effectiveSavings +
      Math.round(minPaidTotal + newCashEarlyPaid + sinkingFundContribution);
    const rawDiff = totalIncome - totalOutflow;
    const isShortfall = rawDiff < -1;
    const shortfallAmount = isShortfall ? Math.abs(Math.round(rawDiff)) : 0;
    const remainingCash = Math.max(0, Math.round(rawDiff));

    if (isShortfall) {
      shortfallMonthsCount += 1;
      if (newCashEarlyPaid > 0.5 || sinkingFundContribution > 0.5) {
        neverExceedsIncome = false;
      }
    }

    peakMonthlyOutflow = Math.max(peakMonthlyOutflow, totalOutflow);
    lowestRemainingCash = Math.min(lowestRemainingCash, remainingCash);
    cumulativeInterest += monthInterest;
    totalPaid += minPaidTotal + earlyPaidTotal;

    const totalRemainingBalance = Math.round(working.reduce((sum, w) => sum + w.balance, 0));

    rows.push({
      monthIndex,
      periodKey,
      label,
      totalIncome,
      essentialOutflow: effectiveEssentials,
      savingsOutflow: effectiveSavings,
      minimumPaymentTotal: Math.round(minPaidTotal),
      earlyPaymentTotal: Math.round(earlyPaidTotal),
      sinkingFundContribution: Math.round(sinkingFundContribution),
      sinkingFundBalance: Math.round(sinkingFundBalance),
      sinkingFundTargetName,
      totalDebtOutflow,
      totalOutflow,
      remainingCash,
      isShortfall,
      shortfallAmount,
      allocations: Array.from(allocationsMap.values()),
      totalRemainingBalance,
      interestPaid: Math.round(monthInterest),
    });
  }

  const finalRemaining = working.reduce((sum, w) => sum + w.balance, 0);
  const months = rows.length;
  const lastPeriod = rows[rows.length - 1]?.periodKey ?? basePeriod;
  const payoffDateLabel =
    finalRemaining > 1
      ? `> ${formatPeriodLabel(lastPeriod, true)}`
      : formatPeriodLabel(lastPeriod, true);

  return {
    totalIncome,
    effectiveEssentials,
    effectiveSavings,
    maxDebtBudget,
    initialMinimums,
    safeInitialExtraCap,
    appliedMonthlyExtraCap,
    rows,
    months,
    payoffDateLabel,
    totalInterest: Math.round(cumulativeInterest),
    totalPaid: Math.round(totalPaid),
    baselineMonths: baseline.months,
    baselinePayoffDateLabel: baseline.payoffDateLabel,
    baselineInterest: baseline.totalInterest,
    monthsSaved: Math.max(0, baseline.months - months),
    interestSaved: Math.max(0, baseline.totalInterest - Math.round(cumulativeInterest)),
    peakMonthlyOutflow,
    lowestRemainingCash: Number.isFinite(lowestRemainingCash) ? lowestRemainingCash : maxDebtBudget,
    neverExceedsIncome,
    shortfallMonthsCount,
    sinkingFundPeak,
    providerRulesApplied: enforceRules,
    debtFreeOrder,
    selectedDebtCount: rotationIds.length,
  };
}

export interface RotationRecommendation {
  id: 'seimbang' | 'lega' | 'hemat_bunga';
  title: string;
  tagline: string;
  isPrimary: boolean;
  mode: AlternatingMode;
  modeLabel: string;
  rotationDebtIds: string[];
  orderLabel: string;
  extraCap: number;
  monthlyBuffer: number;
  dailyBuffer: number;
  months: number;
  monthsSaved: number;
  interestSaved: number;
  payoffDateLabel: string;
  comfortStatus: 'lega' | 'seimbang' | 'ketat';
  reason: string;
}

export function getAlternatingModeLabel(mode: AlternatingMode): string {
  if (mode === 'single_rotate') return 'Selang-Seling 1 Hutang';
  if (mode === 'split_rotate') return '2 Hutang Bergilir';
  return 'Urutan Fokus';
}

function buildBalancedOrder(debts: DebtItem[]): DebtItem[] {
  const byRate = [...debts].sort((a, b) => b.annualInterestRate - a.annualInterestRate);
  const bySmall = [...debts].sort((a, b) => a.principalRemaining - b.principalRemaining);
  const result: DebtItem[] = [];
  const used = new Set<string>();
  let ri = 0;
  let si = 0;
  let pickRate = true;
  while (result.length < debts.length) {
    if (pickRate) {
      while (ri < byRate.length && used.has(byRate[ri].id)) ri++;
      if (ri < byRate.length) {
        result.push(byRate[ri]);
        used.add(byRate[ri].id);
        ri++;
      }
    } else {
      while (si < bySmall.length && used.has(bySmall[si].id)) si++;
      if (si < bySmall.length) {
        result.push(bySmall[si]);
        used.add(bySmall[si].id);
        si++;
      }
    }
    pickRate = !pickRate;
  }
  return result;
}

/**
 * Evaluates candidate alternating rotation orders and modes while reserving a realistic
 * monthly living cushion so the user never feels financially squeezed.
 */
export function recommendAlternatingRotation(
  debts: DebtItem[],
  config: Omit<AlternatingPrepayConfig, 'mode' | 'customExtraCap'>,
): RotationRecommendation[] {
  const activeDebts = debts.filter((d) => d.status === 'aktif' && d.principalRemaining > 0);
  const pool =
    config.rotationDebtIds.length > 0
      ? activeDebts.filter((d) => config.rotationDebtIds.includes(d.id))
      : activeDebts.filter((d) => d.paymentPriority !== 'ditunda');

  if (pool.length === 0) return [];

  const totalIncome =
    sanitizeMoney(config.monthlySalary) + sanitizeMoney(config.additionalIncome);
  const effectiveEssentials = config.includeLivingExpenses
    ? sanitizeMoney(config.livingExpenses)
    : 0;
  const effectiveSavings = config.includeEmergencySavings
    ? sanitizeMoney(config.emergencySavings)
    : 0;

  // Probe baseline cap using full income room
  const probe = simulateAlternatingPrepay(debts, {
    ...config,
    rotationDebtIds: pool.map((d) => d.id),
    mode: 'single_rotate',
    customExtraCap: null,
  });
  const safeCap = probe.safeInitialExtraCap;

  if (safeCap <= 0) {
    const order = [...pool].sort((a, b) => b.annualInterestRate - a.annualInterestRate);
    return [
      {
        id: 'lega',
        title: 'Fokus Cicilan Normal Dulu',
        tagline: 'Belum ada ruang aman untuk bayar awal bulan ini',
        isPrimary: true,
        mode: 'priority_fill',
        modeLabel: getAlternatingModeLabel('priority_fill'),
        rotationDebtIds: order.map((d) => d.id),
        orderLabel: 'Bunga tertinggi',
        extraCap: 0,
        monthlyBuffer: Math.max(0, totalIncome - effectiveEssentials - effectiveSavings - probe.initialMinimums),
        dailyBuffer: 0,
        months: probe.months,
        monthsSaved: 0,
        interestSaved: 0,
        payoffDateLabel: probe.payoffDateLabel,
        comfortStatus: 'ketat',
        reason:
          'Pendapatan saat ini sudah terserap oleh kebutuhan pokok, tabungan, dan cicilan minimum. Pertahankan cicilan normal agar arus kas harian tetap aman tanpa berhutang ulang.',
      },
    ];
  }

  // Reserve healthy cushion (~10% of total income, capped at 50% of surplus so progress still happens)
  const targetBuffer = Math.round((totalIncome * 0.1) / 50_000) * 50_000;
  const balancedBuffer = Math.min(Math.round(safeCap * 0.5), Math.max(Math.min(500_000, Math.round(safeCap * 0.35)), targetBuffer));
  const balancedExtraCap = Math.max(0, Math.round((safeCap - balancedBuffer) / 50_000) * 50_000);
  const actualBalancedBuffer = Math.max(0, safeCap - balancedExtraCap);

  const gentleExtraCap = Math.max(0, Math.round((safeCap * 0.5) / 50_000) * 50_000);
  const gentleBuffer = Math.max(0, safeCap - gentleExtraCap);

  const optimalExtraCap = Math.max(0, Math.round((safeCap * 0.8) / 50_000) * 50_000);
  const optimalBuffer = Math.max(0, safeCap - optimalExtraCap);

  const avalancheOrder = [...pool].sort((a, b) => b.annualInterestRate - a.annualInterestRate);
  const snowballOrder = [...pool].sort((a, b) => a.principalRemaining - b.principalRemaining);
  const balancedOrder = buildBalancedOrder(pool);

  // Pick best balanced rotation among single_rotate / split_rotate and 3 orders using balancedExtraCap
  const candidates: {
    mode: AlternatingMode;
    order: DebtItem[];
    orderLabel: string;
    sim: ReturnType<typeof simulateAlternatingPrepay>;
    score: number;
  }[] = [];

  const orderDefs = [
    { order: avalancheOrder, label: 'Bunga tertinggi' },
    { order: snowballOrder, label: 'Saldo terkecil' },
    { order: balancedOrder, label: 'Kombinasi bunga & saldo' },
  ];
  const modes: AlternatingMode[] =
    pool.length >= 2 ? ['single_rotate', 'split_rotate'] : ['single_rotate'];

  for (const m of modes) {
    for (const def of orderDefs) {
      const sim = simulateAlternatingPrepay(debts, {
        ...config,
        rotationDebtIds: def.order.map((d) => d.id),
        mode: m,
        customExtraCap: balancedExtraCap,
      });
      // Score balances interest saved, speed, and psychological breathing room (earlier first payoff)
      const firstPayoffMonth = sim.debtFreeOrder[0]?.monthIndex ?? sim.months;
      const score =
        sim.interestSaved * 1.0 +
        sim.monthsSaved * 250_000 +
        Math.max(0, 12 - firstPayoffMonth) * 180_000 +
        (m === 'single_rotate' ? 90_000 : 120_000);
      candidates.push({ mode: m, order: def.order, orderLabel: def.label, sim, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const bestBalanced = candidates[0];

  const gentleSim = simulateAlternatingPrepay(debts, {
    ...config,
    rotationDebtIds: snowballOrder.map((d) => d.id),
    mode: pool.length >= 2 ? 'split_rotate' : 'single_rotate',
    customExtraCap: gentleExtraCap,
  });

  const optimalSim = simulateAlternatingPrepay(debts, {
    ...config,
    rotationDebtIds: avalancheOrder.map((d) => d.id),
    mode: 'priority_fill',
    customExtraCap: optimalExtraCap,
  });

  const fmtBuffer = (v: number) => `Rp ${Math.round(v).toLocaleString('id-ID')}`;
  const hasMonthlyOrFull =
    Boolean(config.enforceProviderRules) &&
    pool.some((d) => resolveEarlyPaymentRule(d, config.paymentRuleOverrides) === 'monthly_or_full');
  const hasMultiMonth =
    Boolean(config.enforceProviderRules) &&
    pool.some((d) => resolveEarlyPaymentRule(d, config.paymentRuleOverrides) === 'multi_month');
  const ruleSuffix = hasMonthlyOrFull && hasMultiMonth
    ? ' SeaBank ditabung hingga cukup lunas total; SPinjam dibayar kelipatan beberapa bulan.'
    : hasMonthlyOrFull
    ? ' Dana ekstra untuk SeaBank ditabung dulu hingga cukup lunas total (tanpa bayar dobel).'
    : hasMultiMonth
    ? ' SPinjam dibayar di depan dalam kelipatan cicilan bulanan.'
    : '';

  return [
    {
      id: 'seimbang',
      title: 'Paling Seimbang (Direkomendasikan)',
      tagline: `${getAlternatingModeLabel(bestBalanced.mode)} · ${bestBalanced.orderLabel}`,
      isPrimary: true,
      mode: bestBalanced.mode,
      modeLabel: getAlternatingModeLabel(bestBalanced.mode),
      rotationDebtIds: bestBalanced.order.map((d) => d.id),
      orderLabel: bestBalanced.orderLabel,
      extraCap: balancedExtraCap,
      monthlyBuffer: actualBalancedBuffer,
      dailyBuffer: Math.round(actualBalancedBuffer / 30),
      months: bestBalanced.sim.months,
      monthsSaved: bestBalanced.sim.monthsSaved,
      interestSaved: bestBalanced.sim.interestSaved,
      payoffDateLabel: bestBalanced.sim.payoffDateLabel,
      comfortStatus: 'seimbang',
      reason: `Menyisakan ruang napas ${fmtBuffer(actualBalancedBuffer)}/bln (~${fmtBuffer(Math.round(actualBalancedBuffer / 30))}/hari) di luar pokok & tabungan.${ruleSuffix}`,
    },
    {
      id: 'lega',
      title: 'Lega Maksimal',
      tagline: `${getAlternatingModeLabel(pool.length >= 2 ? 'split_rotate' : 'single_rotate')} · Saldo terkecil`,
      isPrimary: false,
      mode: pool.length >= 2 ? 'split_rotate' : 'single_rotate',
      modeLabel: getAlternatingModeLabel(pool.length >= 2 ? 'split_rotate' : 'single_rotate'),
      rotationDebtIds: snowballOrder.map((d) => d.id),
      orderLabel: 'Saldo terkecil',
      extraCap: gentleExtraCap,
      monthlyBuffer: gentleBuffer,
      dailyBuffer: Math.round(gentleBuffer / 30),
      months: gentleSim.months,
      monthsSaved: gentleSim.monthsSaved,
      interestSaved: gentleSim.interestSaved,
      payoffDateLabel: gentleSim.payoffDateLabel,
      comfortStatus: 'lega',
      reason: `Hanya memakai separuh ruang ekstra sehingga sisa napas hidup tetap besar (${fmtBuffer(gentleBuffer)}/bln), cocok bila ada kebutuhan rumah tangga atau sosial yang berubah-ubah.`,
    },
    {
      id: 'hemat_bunga',
      title: 'Hemat Bunga Optimal',
      tagline: 'Urutan Fokus · Bunga tertinggi',
      isPrimary: false,
      mode: 'priority_fill',
      modeLabel: getAlternatingModeLabel('priority_fill'),
      rotationDebtIds: avalancheOrder.map((d) => d.id),
      orderLabel: 'Bunga tertinggi',
      extraCap: optimalExtraCap,
      monthlyBuffer: optimalBuffer,
      dailyBuffer: Math.round(optimalBuffer / 30),
      months: optimalSim.months,
      monthsSaved: optimalSim.monthsSaved,
      interestSaved: optimalSim.interestSaved,
      payoffDateLabel: optimalSim.payoffDateLabel,
      comfortStatus: optimalBuffer < 500_000 ? 'ketat' : 'seimbang',
      reason: `Memfokuskan 80% ruang ekstra ke hutang berbunga tertinggi untuk penghematan maksimal sambil tetap menyisakan cadangan ${fmtBuffer(optimalBuffer)}/bln.`,
    },
  ];
}

