import { DebtItem, PayoffStrategy, UserSettings, WalletItem } from '../types';
import {
  calculateTenorEndDate,
  formatPeriodLabel,
  getTodayDateStr,
  shiftPeriodKey,
  simulatePayoff,
  toPeriodKey,
} from './debtMath';
import { calculateLoanAutoValues, LoanProviderId } from './loanCalculator';
import { EarlyPaymentRule } from './paymentRules';

export interface AvailableLoanSource {
  id: string;
  name: string;
  providerId: LoanProviderId;
  availableLimit: number;
  monthlyInterestRatePct: number;
  upfrontFeePct: number;
  monthlyServiceFeePct: number;
  serviceFeeIncludesPpn: boolean;
  maxTenorMonths: number;
  earlyRule: EarlyPaymentRule;
  enabled: boolean;
}

export interface SurvivalPlannerConfig {
  sources: AvailableLoanSource[];
  survivalMonths: number; // 1..12 months survival horizon
  monthlySurvivalExpense: number; // essential survival living cost / month
  urgentCashNeeded: number; // extra lump-sum survival / emergency cash needed now
  includeLiquidWallets: boolean; // count current liquid wallet cash above safety floor
  customBorrowTargetNet?: number | null; // optional manual net cash target to stress-test
  postRecoveryExtraMonthly?: number; // extra payment committed after survival period
  preferredStrategy?: PayoffStrategy;
  monthlyIncomeOverride?: number | null; // optional stress-test monthly income override
  referenceDate?: Date;
}

export interface PlannedSourceDraw {
  sourceId: string;
  sourceName: string;
  providerId: LoanProviderId;
  earlyRule: EarlyPaymentRule;
  principalDrawn: number;
  netCashDisbursed: number;
  upfrontFeeRp: number;
  monthlyRatePct: number;
  tenorMonths: number;
  monthlyInstallment: number;
  totalInterestAndFees: number;
  remainingLimitAfterDraw: number;
  utilizationPct: number;
}

export interface StrictBorrowLimit {
  id: string;
  title: string;
  limitValue: string;
  detail: string;
  severity: 'wajib' | 'peringatan';
}

export type SurvivalPlanStatus =
  | 'aman_tanpa_pinjam'
  | 'layak_terkendali'
  | 'ketat_perlu_disiplin'
  | 'defisit_struktural';

export interface SurvivalPlanResult {
  status: SurvivalPlanStatus;
  totalMonthlyIncome: number;
  currentLiquidCash: number;
  usableLiquidCash: number;
  existingMinPaymentsNow: number;
  existingMinPaymentsPeak: number;
  monthlyGapBeforeLoan: number;
  cumulativeSurvivalNeedNet: number;
  recommendedNetCash: number;
  recommendedPrincipalTotal: number;
  shortfallBeyondLimits: number;
  totalAvailableLimit: number;
  safeNewInstallmentCeiling: number;
  hardMaxInstallmentCeiling: number;
  maxSafeTotalPrincipalAt12M: number;
  recommendedTenorMonths: number;
  minSafeTenorMonths: number | null;
  maxSafeTenorMonths: number;
  maxSafeMonthlyRatePct: number;
  plannedDraws: PlannedSourceDraw[];
  combinedNewMonthlyInstallment: number;
  combinedNewTotalInterest: number;
  projectedDtiWithNewLoanPct: number;
  monthlyBreathingRoomWithNewLoan: number;
  dailySurvivalBudgetWithNewLoan: number;
  limitsToObey: StrictBorrowLimit[];
  /** End-to-end roadmap combining existing active debts + recommended survival loans */
  is100PercentDebtFree: boolean;
  debtFreeMonths: number;
  debtFreeDateLabel: string;
  totalCombinedInterest: number;
  baselineDebtFreeMonths: number;
  baselineDebtFreeDateLabel: string;
  debtFreeOrder: { debtId: string; debtName: string; monthIndex: number; label: string }[];
  recoverySteps: { phase: string; title: string; detail: string }[];
  requiredMonthlyAdjustmentIfDeficit: number;
}

export const DEFAULT_AVAILABLE_LOAN_SOURCES: AvailableLoanSource[] = [
  {
    id: 'src-seabank',
    name: 'SeaBank Pinjam',
    providerId: 'seabank_pinjam',
    availableLimit: 8_000_000,
    monthlyInterestRatePct: 1.5,
    upfrontFeePct: 0,
    monthlyServiceFeePct: 0,
    serviceFeeIncludesPpn: false,
    maxTenorMonths: 12,
    earlyRule: 'monthly_or_full',
    enabled: true,
  },
  {
    id: 'src-spinjam',
    name: 'SPinjam',
    providerId: 'spinjam',
    availableLimit: 6_000_000,
    monthlyInterestRatePct: 1.95,
    upfrontFeePct: 1,
    monthlyServiceFeePct: 0,
    serviceFeeIncludesPpn: false,
    maxTenorMonths: 12,
    earlyRule: 'multi_month',
    enabled: true,
  },
  {
    id: 'src-kredivo',
    name: 'Kredivo Tunai',
    providerId: 'kredivo',
    availableLimit: 4_000_000,
    monthlyInterestRatePct: 1.99,
    upfrontFeePct: 6,
    monthlyServiceFeePct: 0,
    serviceFeeIncludesPpn: false,
    maxTenorMonths: 12,
    earlyRule: 'flexible',
    enabled: false,
  },
  {
    id: 'src-gopay',
    name: 'GoPay Pinjam',
    providerId: 'gopay_pinjam',
    availableLimit: 3_000_000,
    monthlyInterestRatePct: 1.26,
    upfrontFeePct: 1,
    monthlyServiceFeePct: 1.95,
    serviceFeeIncludesPpn: true,
    maxTenorMonths: 6,
    earlyRule: 'flexible',
    enabled: false,
  },
];

function sanitizeMoney(v: number): number {
  return Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
}

function getEffectiveMonthlyCostFactor(src: AvailableLoanSource, refTenor = 6): number {
  const r = Math.max(0, src.monthlyInterestRatePct) / 100;
  const svc = (Math.max(0, src.monthlyServiceFeePct) / 100) * (src.serviceFeeIncludesPpn ? 1.11 : 1);
  const up = Math.max(0, src.upfrontFeePct) / 100;
  const t = Math.max(1, Math.min(refTenor, src.maxTenorMonths || 6));
  return r + svc + up / t;
}

function isPrepaidPausedForPeriod(debt: DebtItem, periodKey: string, maxPausePeriod: string): boolean {
  const startKey =
    typeof debt.tenorStartDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(debt.tenorStartDate)
      ? debt.tenorStartDate.slice(0, 7)
      : '';
  return Boolean(startKey && startKey > periodKey && startKey <= maxPausePeriod);
}

/**
 * Computes conservative survival borrowing recommendation, max safe tenor & interest rate,
 * strict guardrails/limits to obey, and a verified 100% debt-free roadmap.
 */
export function planSurvivalLoanAndDebtFree(
  debts: DebtItem[],
  wallets: WalletItem[],
  settings: UserSettings,
  config: SurvivalPlannerConfig,
): SurvivalPlanResult {
  const refDate = config.referenceDate ?? new Date();
  const basePeriod = toPeriodKey(refDate);
  const maxPausePeriod = shiftPeriodKey(basePeriod, 24);
  const survivalMonths = Math.min(12, Math.max(1, Math.round(config.survivalMonths || 3)));
  const monthlySurvivalExpense = sanitizeMoney(config.monthlySurvivalExpense);
  const urgentCashNeeded = sanitizeMoney(config.urgentCashNeeded);
  const totalMonthlyIncome =
    config.monthlyIncomeOverride != null
      ? sanitizeMoney(config.monthlyIncomeOverride)
      : sanitizeMoney(settings.monthlySalary) + sanitizeMoney(settings.additionalIncome);

  const currentLiquidCash = wallets.reduce((sum, w) => sum + sanitizeMoney(w.balance), 0);
  // Keep Rp 500rb emergency cash floor untouched in wallets
  const usableLiquidCash = config.includeLiquidWallets
    ? Math.max(0, currentLiquidCash - 500_000)
    : 0;

  const activePrimaryDebts = debts.filter(
    (d) => d.status === 'aktif' && d.principalRemaining > 0 && d.paymentPriority !== 'ditunda',
  );
  const activeDebtsAll = debts.filter((d) => d.status === 'aktif' && d.principalRemaining > 0);
  const obligationDebts = activePrimaryDebts.length > 0 ? activePrimaryDebts : activeDebtsAll;

  const existingMinPaymentsPeak = obligationDebts.reduce(
    (sum, d) => sum + sanitizeMoney(d.monthlyPayment),
    0,
  );
  const nextPeriod = shiftPeriodKey(basePeriod, 1);
  const existingMinPaymentsNow = obligationDebts
    .filter((d) => !isPrepaidPausedForPeriod(d, nextPeriod, maxPausePeriod))
    .reduce((sum, d) => sum + sanitizeMoney(d.monthlyPayment), 0);

  // Sum cash deficit across the next `survivalMonths`
  let cumulativeOperatingDeficit = 0;
  for (let m = 1; m <= survivalMonths; m++) {
    const pKey = shiftPeriodKey(basePeriod, m);
    const minInMonth = obligationDebts
      .filter((d) => !isPrepaidPausedForPeriod(d, pKey, maxPausePeriod))
      .reduce((sum, d) => sum + sanitizeMoney(d.monthlyPayment), 0);
    const deficit = Math.max(0, monthlySurvivalExpense + minInMonth - totalMonthlyIncome);
    cumulativeOperatingDeficit += deficit;
  }

  const monthlyGapBeforeLoan = Math.max(
    0,
    monthlySurvivalExpense + existingMinPaymentsPeak - totalMonthlyIncome,
  );

  const grossSurvivalNeed = cumulativeOperatingDeficit + urgentCashNeeded;
  const autoSurvivalNetNeed = Math.max(0, grossSurvivalNeed - usableLiquidCash);
  const targetNetCash =
    config.customBorrowTargetNet != null
      ? sanitizeMoney(config.customBorrowTargetNet)
      : autoSurvivalNetNeed;

  // Conservative safe ceiling for any new monthly loan installment (protects 10% living cushion)
  const hardMaxInstallmentCeiling = Math.max(
    0,
    totalMonthlyIncome - monthlySurvivalExpense - existingMinPaymentsPeak,
  );
  const minBreathingReserve = Math.min(
    Math.round(totalMonthlyIncome * 0.08),
    Math.round(hardMaxInstallmentCeiling * 0.25),
  );
  const safeNewInstallmentCeiling = Math.max(
    0,
    Math.floor((hardMaxInstallmentCeiling - minBreathingReserve) / 25_000) * 25_000,
  );

  const enabledSources = config.sources
    .filter((s) => s.enabled && sanitizeMoney(s.availableLimit) > 0 && s.maxTenorMonths > 0)
    .sort((a, b) => getEffectiveMonthlyCostFactor(a) - getEffectiveMonthlyCostFactor(b));

  const totalAvailableLimit = enabledSources.reduce(
    (sum, s) => sum + sanitizeMoney(s.availableLimit),
    0,
  );

  const maxProviderTenor = enabledSources.reduce(
    (mx, s) => Math.max(mx, Math.min(24, Math.max(1, Math.round(s.maxTenorMonths)))),
    12,
  );

  // Allocate net cash target greedily across cheapest enabled sources
  const allocateAtTenor = (netTarget: number, tenor: number) => {
    let remNet = netTarget;
    const draws: PlannedSourceDraw[] = [];
    for (const src of enabledSources) {
      if (remNet <= 0) break;
      const upPct = Math.min(40, Math.max(0, src.upfrontFeePct));
      const netPerPrincipal = 1 - upPct / 100;
      if (netPerPrincipal <= 0) continue;

      const grossNeeded = Math.ceil(remNet / netPerPrincipal);
      const limit = sanitizeMoney(src.availableLimit);
      const principalDrawn = Math.min(limit, grossNeeded);
      if (principalDrawn <= 0) continue;

      const usedTenor = Math.min(tenor, Math.max(1, Math.round(src.maxTenorMonths)));
      const calc = calculateLoanAutoValues({
        mode: 'from_principal',
        principalAmount: principalDrawn,
        monthlyPaymentInput: 0,
        tenorMonths: usedTenor,
        monthlyInterestRatePct: src.monthlyInterestRatePct,
        interestType: 'flat',
        upfrontFeePct: upPct,
        monthlyServiceFeePct: src.monthlyServiceFeePct,
        serviceFeeIncludesPpn: src.serviceFeeIncludesPpn,
        monthlyAdminFeeRp: 0,
        paidInstallments: 0,
      });

      const netCash = calc.disbursedAmount;
      remNet = Math.max(0, remNet - netCash);
      draws.push({
        sourceId: src.id,
        sourceName: src.name,
        providerId: src.providerId,
        earlyRule: src.earlyRule,
        principalDrawn: calc.principalOriginal,
        netCashDisbursed: netCash,
        upfrontFeeRp: calc.upfrontFeeRp,
        monthlyRatePct: src.monthlyInterestRatePct,
        tenorMonths: usedTenor,
        monthlyInstallment: calc.monthlyPayment,
        totalInterestAndFees: calc.totalInterestAndFees,
        remainingLimitAfterDraw: Math.max(0, limit - calc.principalOriginal),
        utilizationPct: limit > 0 ? Math.round((calc.principalOriginal / limit) * 100) : 100,
      });
    }

    const totalInstallment = draws.reduce((s, d) => s + d.monthlyInstallment, 0);
    const totalPrincipal = draws.reduce((s, d) => s + d.principalDrawn, 0);
    const totalInterestAndFees = draws.reduce((s, d) => s + d.totalInterestAndFees, 0);
    const totalDisbursed = draws.reduce((s, d) => s + d.netCashDisbursed, 0);
    return {
      draws,
      totalInstallment,
      totalPrincipal,
      totalInterestAndFees,
      totalDisbursed,
      shortfallBeyondLimits: Math.max(0, remNet),
    };
  };

  // Compute maximum safe principal at 12 months (or maxProviderTenor) within safeNewInstallmentCeiling
  const primarySource = enabledSources[0] ?? DEFAULT_AVAILABLE_LOAN_SOURCES[0];
  const refTenorCeiling = Math.min(12, maxProviderTenor);
  const maxSafeTotalPrincipalAt12M =
    safeNewInstallmentCeiling > 0 && primarySource
      ? calculateLoanAutoValues({
          mode: 'from_installment',
          principalAmount: 0,
          monthlyPaymentInput: safeNewInstallmentCeiling,
          tenorMonths: refTenorCeiling,
          monthlyInterestRatePct: primarySource.monthlyInterestRatePct,
          interestType: 'flat',
          upfrontFeePct: primarySource.upfrontFeePct,
          monthlyServiceFeePct: primarySource.monthlyServiceFeePct,
          serviceFeeIncludesPpn: primarySource.serviceFeeIncludesPpn,
          monthlyAdminFeeRp: 0,
          paidInstallments: 0,
        }).principalOriginal
      : 0;

  // Evaluate tenor spectrum (3..maxProviderTenor)
  const effectiveEvaluationNet =
    targetNetCash > 0 ? targetNetCash : Math.min(totalAvailableLimit, Math.max(1_000_000, Math.round(maxSafeTotalPrincipalAt12M * 0.6)));

  let minSafeTenorMonths: number | null = null;
  let recommendedTenorMonths = Math.min(6, maxProviderTenor);
  let maxSafeTenorMonths = Math.min(12, maxProviderTenor);

  if (effectiveEvaluationNet > 0 && enabledSources.length > 0) {
    let foundMaxInterestCapTenor = 3;
    for (let t = 3; t <= maxProviderTenor; t++) {
      const trial = allocateAtTenor(effectiveEvaluationNet, t);
      if (trial.totalInstallment <= safeNewInstallmentCeiling && minSafeTenorMonths === null) {
        minSafeTenorMonths = t;
      }
      const interestRatio =
        trial.totalPrincipal > 0 ? trial.totalInterestAndFees / trial.totalPrincipal : 0;
      if (interestRatio <= 0.35 && t <= 12) {
        foundMaxInterestCapTenor = t;
      } else if (interestRatio <= 0.35 && minSafeTenorMonths !== null && t <= 18) {
        foundMaxInterestCapTenor = t;
      }
    }
    maxSafeTenorMonths = Math.max(minSafeTenorMonths ?? 3, Math.min(maxProviderTenor, foundMaxInterestCapTenor));
    recommendedTenorMonths =
      minSafeTenorMonths !== null
        ? Math.min(maxSafeTenorMonths, Math.max(minSafeTenorMonths, 3))
        : maxSafeTenorMonths;
  }

  // Final planned draw for actual `targetNetCash` (zero if no borrow needed!)
  const finalAlloc =
    targetNetCash > 0 && enabledSources.length > 0
      ? allocateAtTenor(targetNetCash, recommendedTenorMonths)
      : {
          draws: [] as PlannedSourceDraw[],
          totalInstallment: 0,
          totalPrincipal: 0,
          totalInterestAndFees: 0,
          totalDisbursed: 0,
          shortfallBeyondLimits: targetNetCash,
        };

  // Max safe monthly interest rate (%) at recommended tenor & principal
  const refPrincipalForRate =
    finalAlloc.totalPrincipal > 0
      ? finalAlloc.totalPrincipal
      : Math.max(1_000_000, Math.min(totalAvailableLimit, maxSafeTotalPrincipalAt12M || 3_000_000));
  const avgServiceRate =
    enabledSources.length > 0
      ? enabledSources.reduce(
          (s, src) =>
            s + (src.monthlyServiceFeePct / 100) * (src.serviceFeeIncludesPpn ? 1.11 : 1),
          0,
        ) / enabledSources.length
      : 0;
  const maxSafeMonthlyRateRaw =
    safeNewInstallmentCeiling > 0 && refPrincipalForRate > 0 && recommendedTenorMonths > 0
      ? (safeNewInstallmentCeiling / refPrincipalForRate -
          1 / recommendedTenorMonths -
          avgServiceRate) *
        100
      : 0;
  const maxSafeMonthlyRatePct = Math.max(0, Math.min(3.0, Math.round(maxSafeMonthlyRateRaw * 100) / 100));

  const combinedTotalMinWithNewLoan = existingMinPaymentsPeak + finalAlloc.totalInstallment;
  const projectedDtiWithNewLoanPct =
    totalMonthlyIncome > 0
      ? Math.round((combinedTotalMinWithNewLoan / totalMonthlyIncome) * 100)
      : 0;
  const monthlyBreathingRoomWithNewLoan = Math.max(
    0,
    totalMonthlyIncome - monthlySurvivalExpense - combinedTotalMinWithNewLoan,
  );
  const dailySurvivalBudgetWithNewLoan = Math.round(
    (monthlySurvivalExpense + monthlyBreathingRoomWithNewLoan * 0.4) / 30,
  );

  // Build synthetic DebtItems for the planned survival draws & simulate 100% debt-free roadmap!
  const todayStr = getTodayDateStr(refDate);
  const newDebtItems: DebtItem[] = finalAlloc.draws.map((d) => ({
    id: `survival-${d.sourceId}`,
    ownerId: settings.ownerId,
    name: `${d.sourceName} (Dana Bertahan)`,
    category: d.providerId === 'kredivo' ? 'paylater' : 'pinjaman',
    principalOriginal: d.principalDrawn,
    principalRemaining: d.principalDrawn,
    monthlyPayment: d.monthlyInstallment,
    annualInterestRate: Math.round(d.monthlyRatePct * 12 * 100) / 100,
    interestType: 'flat',
    tenorMonths: d.tenorMonths,
    tenorStartDate: todayStr,
    tenorEndDate: calculateTenorEndDate(todayStr, d.tenorMonths),
    dueDay: settings.paydayDay || 25,
    notes: 'Simulasi dana bertahan hidup',
    status: 'aktif',
    paymentPriority: 'utama',
  }));

  const combinedDebts = [...debts, ...newDebtItems];
  const strategy: PayoffStrategy = config.preferredStrategy ?? settings.strategy ?? 'avalanche';

  const baselineSim = simulatePayoff({
    debts,
    extraMonthlyPayment: 0,
    strategy,
    startDate: refDate,
  });

  // Safe post-survival extra payoff: use 70% of remaining breathing room (leaving 30% cushion!)
  const safeAutoExtra =
    Math.floor((Math.max(0, monthlyBreathingRoomWithNewLoan) * 0.7) / 50_000) * 50_000;
  const committedExtra =
    config.postRecoveryExtraMonthly != null
      ? Math.min(monthlyBreathingRoomWithNewLoan, sanitizeMoney(config.postRecoveryExtraMonthly))
      : safeAutoExtra;

  const combinedSim = simulatePayoff({
    debts: combinedDebts,
    extraMonthlyPayment: committedExtra,
    strategy,
    startDate: refDate,
  });

  const requiredMonthlyAdjustmentIfDeficit = Math.max(
    0,
    monthlySurvivalExpense + combinedTotalMinWithNewLoan - totalMonthlyIncome,
  );
  const is100PercentDebtFree =
    !combinedSim.capped &&
    (requiredMonthlyAdjustmentIfDeficit === 0 || activeDebtsAll.length + newDebtItems.length === 0);

  let status: SurvivalPlanStatus = 'layak_terkendali';
  if (requiredMonthlyAdjustmentIfDeficit > 0 || hardMaxInstallmentCeiling <= 0) {
    status = 'defisit_struktural';
  } else if (targetNetCash === 0) {
    status = 'aman_tanpa_pinjam';
  } else if (
    projectedDtiWithNewLoanPct > 45 ||
    finalAlloc.shortfallBeyondLimits > 0 ||
    monthlyBreathingRoomWithNewLoan < 400_000
  ) {
    status = 'ketat_perlu_disiplin';
  }

  const fmtRp = (v: number) => `Rp ${Math.round(v).toLocaleString('id-ID')}`;

  // Strict guardrails / limits the user MUST obey when drawing survival loans
  const limitsToObey: StrictBorrowLimit[] = [
    {
      id: 'limit-plafon',
      title: 'Batas Tarik Pinjaman Baru Maksimal',
      limitValue: fmtRp(Math.min(totalAvailableLimit, maxSafeTotalPrincipalAt12M || finalAlloc.totalPrincipal)),
      detail:
        finalAlloc.totalPrincipal > 0
          ? `Tarik secukupnya Rp ${finalAlloc.totalPrincipal.toLocaleString('id-ID')} (cair ${fmtRp(finalAlloc.totalDisbursed)}) agar sisa limit lain tetap jadi rem darurat.`
          : 'Tidak disarankan menarik limit baru selama arus kas masih positif; jadikan batas ini plafon darurat tertinggi.',
      severity: 'wajib',
    },
    {
      id: 'limit-cicilan',
      title: 'Batas Cicilan Tambahan / Bulan',
      limitValue: `${fmtRp(safeNewInstallmentCeiling)}/bln`,
      detail: `Menjaga total cicilan di ${projectedDtiWithNewLoanPct}% dari pemasukan dan mempertahankan ruang napas minimal ${fmtRp(minBreathingReserve)}/bln.`,
      severity: safeNewInstallmentCeiling <= 0 ? 'peringatan' : 'wajib',
    },
    {
      id: 'limit-bunga-tenor',
      title: 'Batas Bunga & Tenor Maksimal',
      limitValue: `Maks ${maxSafeMonthlyRatePct.toFixed(2).replace('.', ',')}%/bln · ${maxSafeTenorMonths} bln`,
      detail: `Pilih sumber dengan bunga terendah lebih dulu (hindari pinjaman >2%/bln atau tenor melebihi ${maxSafeTenorMonths} bulan karena total bunga cepat membengkak).`,
      severity: 'wajib',
    },
    {
      id: 'limit-bertahan',
      title: 'Batas Pengeluaran Harian Fase Bertahan',
      limitValue: `${fmtRp(Math.round(monthlySurvivalExpense / 30))}/hari`,
      detail: `Kunci biaya hidup pokok maksimal ${fmtRp(monthlySurvivalExpense)}/bln selama ${survivalMonths} bulan masa pemulihan dan hentikan seluruh pinjaman baru.`,
      severity: 'wajib',
    },
  ];

  // Actionable 3-phase recovery & 100% debt-free roadmap
  const firstClearLabel = combinedSim.debtFreeOrder[0]?.label ?? combinedSim.payoffDateLabel;
  const recoverySteps: { phase: string; title: string; detail: string }[] = [
    {
      phase: 'Fase 1 · Bertahan Hidup',
      title:
        finalAlloc.totalPrincipal > 0
          ? `Tarik ${fmtRp(finalAlloc.totalDisbursed)} bersih & kunci pengeluaran`
          : 'Pertahankan kas likuid & tahan penarikan limit baru',
      detail:
        finalAlloc.totalPrincipal > 0
          ? `Gunakan ${finalAlloc.draws.map((d) => `${d.sourceName} (${fmtRp(d.principalDrawn)}, tenor ${d.tenorMonths} bln)`).join(' + ')} khusus untuk biaya hidup & tagihan wajib selama ${survivalMonths} bulan.`
          : `Pemasukan dan saldo likuid saat ini masih menutup kebutuhan ${survivalMonths} bulan tanpa hutang tambahan.`,
    },
    {
      phase: 'Fase 2 · Stabilisasi & Rollover',
      title: `Hentikan gali lubang, fokus lunasi target pertama (${firstClearLabel})`,
      detail: `Begitu cicilan paling awal selesai, langsung gulungkan dananya beserta ekstra ${fmtRp(committedExtra)}/bln ke hutang berikutnya. Untuk SeaBank Pinjam kumpulkan di dana tampung hingga lunas total; untuk SPinjam bayar kelipatan bulan.`,
    },
    {
      phase: 'Fase 3 · Bebas Hutang 100%',
      title: is100PercentDebtFree
        ? `Target Bebas Hutang 100% pada ${combinedSim.payoffDateLabel}`
        : `Perlu penyesuaian ${fmtRp(requiredMonthlyAdjustmentIfDeficit)}/bln agar 100% lunas`,
      detail: is100PercentDebtFree
        ? `Seluruh hutang lama maupun pinjaman bertahan hidup selesai dalam ${combinedSim.months} bulan tanpa defisit arus kas.`
        : `Total kewajiban masih melebihi pemasukan bulanan sebesar ${fmtRp(requiredMonthlyAdjustmentIfDeficit)}/bln. Aktifkan status "Ditunda" pada hutang non-prioritas, turunkan biaya hidup sementara, atau tambah pemasukan minimal sebesar selisih tersebut agar jalan menuju 100% lunas terbuka.`,
    },
  ];

  return {
    status,
    totalMonthlyIncome,
    currentLiquidCash,
    usableLiquidCash,
    existingMinPaymentsNow,
    existingMinPaymentsPeak,
    monthlyGapBeforeLoan,
    cumulativeSurvivalNeedNet: grossSurvivalNeed,
    recommendedNetCash: targetNetCash,
    recommendedPrincipalTotal: finalAlloc.totalPrincipal,
    shortfallBeyondLimits: finalAlloc.shortfallBeyondLimits,
    totalAvailableLimit,
    safeNewInstallmentCeiling,
    hardMaxInstallmentCeiling,
    maxSafeTotalPrincipalAt12M,
    recommendedTenorMonths,
    minSafeTenorMonths,
    maxSafeTenorMonths,
    maxSafeMonthlyRatePct,
    plannedDraws: finalAlloc.draws,
    combinedNewMonthlyInstallment: finalAlloc.totalInstallment,
    combinedNewTotalInterest: finalAlloc.totalInterestAndFees,
    projectedDtiWithNewLoanPct,
    monthlyBreathingRoomWithNewLoan,
    dailySurvivalBudgetWithNewLoan,
    limitsToObey,
    is100PercentDebtFree,
    debtFreeMonths: combinedSim.months,
    debtFreeDateLabel: combinedSim.payoffDateLabel,
    totalCombinedInterest: combinedSim.totalInterest,
    baselineDebtFreeMonths: baselineSim.months,
    baselineDebtFreeDateLabel: baselineSim.payoffDateLabel,
    debtFreeOrder: combinedSim.debtFreeOrder,
    recoverySteps,
    requiredMonthlyAdjustmentIfDeficit,
  };
}
