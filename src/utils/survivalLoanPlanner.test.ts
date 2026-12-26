import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AVAILABLE_LOAN_SOURCES,
  planSurvivalLoanAndDebtFree,
} from './survivalLoanPlanner';
import { DebtItem, UserSettings, WalletItem } from '../types';

function makeBaseSettings(overrides: Partial<UserSettings> = {}): UserSettings {
  return {
    ownerId: 'u',
    monthlySalary: 11_000_000,
    additionalIncome: 1_000_000,
    livingExpenses: 4_000_000,
    emergencySavings: 500_000,
    extraMonthlyBudget: 1_000_000,
    strategy: 'avalanche',
    reminderLeadDays: 3,
    remindersEnabled: true,
    browserNotifyEnabled: false,
    paydayDay: 25,
    dailyReminderEnabled: false,
    dailyReminderTime: '20:00',
    dailyBudgetTarget: 120_000,
    ...overrides,
  };
}

function makeExistingDebts(monthlyTotal = 4_500_000): DebtItem[] {
  const each = Math.round(monthlyTotal / 3);
  return [
    {
      id: 'd1',
      ownerId: 'u',
      name: 'SeaBank Pinjam',
      category: 'pinjaman',
      principalOriginal: each * 8,
      principalRemaining: each * 6,
      monthlyPayment: each,
      annualInterestRate: 0,
      interestType: 'flat',
      dueDay: 1,
      notes: '',
      status: 'aktif',
    },
    {
      id: 'd2',
      ownerId: 'u',
      name: 'SPinjam 1',
      category: 'pinjaman',
      principalOriginal: each * 9,
      principalRemaining: each * 7,
      monthlyPayment: each,
      annualInterestRate: 0,
      interestType: 'flat',
      dueDay: 6,
      notes: '',
      status: 'aktif',
    },
    {
      id: 'd3',
      ownerId: 'u',
      name: 'SPinjam 2',
      category: 'pinjaman',
      principalOriginal: each * 10,
      principalRemaining: each * 8,
      monthlyPayment: each,
      annualInterestRate: 0,
      interestType: 'flat',
      dueDay: 4,
      notes: '',
      status: 'aktif',
    },
  ];
}

const emptyWallets: WalletItem[] = [
  {
    id: 'w1',
    ownerId: 'u',
    name: 'SeaBank',
    type: 'bank',
    balance: 500_000,
    accountHint: '',
    isDefault: true,
  },
];

test('recommends cheapest source draw, computes safe tenor/rate limits, and reaches 100% debt-free', () => {
  const debts = makeExistingDebts(4_500_000);
  const settings = makeBaseSettings({ monthlySalary: 14_000_000, additionalIncome: 1_000_000 }); // 15M income, 4M survival, 4.5M existing -> 6.5M free room
  const res = planSurvivalLoanAndDebtFree(debts, emptyWallets, settings, {
    sources: DEFAULT_AVAILABLE_LOAN_SOURCES,
    survivalMonths: 3,
    monthlySurvivalExpense: 4_000_000,
    urgentCashNeeded: 5_000_000,
    includeLiquidWallets: true,
    referenceDate: new Date(2026, 11, 23),
  });

  assert.equal(res.status, 'layak_terkendali');
  assert.equal(res.recommendedNetCash, 5_000_000);
  // SeaBank (1.5%/mo, 0% admin) is cheaper than SPinjam (1.95%/mo + 1% admin), so it is drawn first
  assert.equal(res.plannedDraws[0]?.sourceId, 'src-seabank');
  assert.equal(res.plannedDraws[0]?.principalDrawn, 5_000_000);
  assert.ok(res.safeNewInstallmentCeiling > 0);
  assert.ok(res.maxSafeTenorMonths >= res.recommendedTenorMonths);
  assert.ok(res.maxSafeMonthlyRatePct > 0);
  assert.equal(res.limitsToObey.length, 4);
  assert.equal(res.is100PercentDebtFree, true);
  assert.ok(res.debtFreeMonths > 0 && res.debtFreeMonths < 120);
  assert.ok(res.debtFreeOrder.some((d) => d.debtId === 'survival-src-seabank'));
});

test('splits urgent survival draw across multiple loan sources when one limit is not enough', () => {
  const debts = makeExistingDebts(3_000_000);
  const settings = makeBaseSettings({ monthlySalary: 14_000_000, additionalIncome: 1_000_000 });
  const res = planSurvivalLoanAndDebtFree(debts, emptyWallets, settings, {
    sources: DEFAULT_AVAILABLE_LOAN_SOURCES,
    survivalMonths: 4,
    monthlySurvivalExpense: 4_500_000,
    urgentCashNeeded: 10_000_000, // SeaBank limit is 8M -> must spill over 2M net to SPinjam!
    includeLiquidWallets: true,
    referenceDate: new Date(2026, 11, 23),
  });

  assert.equal(res.plannedDraws.length, 2);
  assert.equal(res.plannedDraws[0].sourceId, 'src-seabank');
  assert.equal(res.plannedDraws[0].netCashDisbursed, 8_000_000);
  assert.equal(res.plannedDraws[1].sourceId, 'src-spinjam');
  assert.ok(
    res.plannedDraws[1].netCashDisbursed >= 2_000_000 &&
      res.plannedDraws[1].netCashDisbursed <= 2_000_005,
  );
  assert.equal(res.shortfallBeyondLimits, 0);
  assert.equal(res.is100PercentDebtFree, true);
});

test('detects structural deficit honestly when obligations exceed income and reports exact adjustment needed', () => {
  const debts = makeExistingDebts(6_000_000);
  const settings = makeBaseSettings({ monthlySalary: 8_000_000, additionalIncome: 0 });
  const res = planSurvivalLoanAndDebtFree(debts, emptyWallets, settings, {
    sources: DEFAULT_AVAILABLE_LOAN_SOURCES,
    survivalMonths: 3,
    monthlySurvivalExpense: 4_000_000, // 4M + 6M = 10M > 8M income!
    urgentCashNeeded: 0,
    includeLiquidWallets: true,
    referenceDate: new Date(2026, 11, 23),
  });

  assert.equal(res.status, 'defisit_struktural');
  assert.equal(res.safeNewInstallmentCeiling, 0);
  assert.equal(res.is100PercentDebtFree, false);
  assert.ok(res.requiredMonthlyAdjustmentIfDeficit >= 2_000_000);
});

test('returns aman_tanpa_pinjam when income covers survival needs with no urgent shortfall', () => {
  const debts = makeExistingDebts(3_000_000);
  const settings = makeBaseSettings({ monthlySalary: 12_000_000, additionalIncome: 0 });
  const res = planSurvivalLoanAndDebtFree(debts, emptyWallets, settings, {
    sources: DEFAULT_AVAILABLE_LOAN_SOURCES,
    survivalMonths: 3,
    monthlySurvivalExpense: 4_000_000,
    urgentCashNeeded: 0,
    includeLiquidWallets: true,
    referenceDate: new Date(2026, 11, 23),
  });

  assert.equal(res.status, 'aman_tanpa_pinjam');
  assert.equal(res.recommendedPrincipalTotal, 0);
  assert.equal(res.plannedDraws.length, 0);
  assert.equal(res.is100PercentDebtFree, true);
  assert.ok(res.maxSafeTotalPrincipalAt12M > 0);
});

test('supports monthlyIncomeOverride for cashflow stress-test presets', () => {
  const debts = makeExistingDebts(4_500_000);
  const settings = makeBaseSettings({
    monthlySalary: 8_000_000,
    additionalIncome: 3_000_000, // combined 11M covers 4M + 4.5M = 8.5M
  });

  const normal = planSurvivalLoanAndDebtFree(debts, emptyWallets, settings, {
    sources: DEFAULT_AVAILABLE_LOAN_SOURCES,
    survivalMonths: 3,
    monthlySurvivalExpense: 4_000_000,
    urgentCashNeeded: 0,
    includeLiquidWallets: true,
    referenceDate: new Date(2026, 11, 23),
  });
  assert.equal(normal.totalMonthlyIncome, 11_000_000);
  assert.equal(normal.status, 'aman_tanpa_pinjam');

  // Drop additional income via monthlyIncomeOverride -> 8M < 8.5M obligation -> structural deficit
  const noAddIncome = planSurvivalLoanAndDebtFree(debts, emptyWallets, settings, {
    sources: DEFAULT_AVAILABLE_LOAN_SOURCES,
    survivalMonths: 3,
    monthlySurvivalExpense: 4_000_000,
    urgentCashNeeded: 0,
    includeLiquidWallets: true,
    monthlyIncomeOverride: settings.monthlySalary,
    referenceDate: new Date(2026, 11, 23),
  });
  assert.equal(noAddIncome.totalMonthlyIncome, 8_000_000);
  assert.equal(noAddIncome.status, 'defisit_struktural');
});

