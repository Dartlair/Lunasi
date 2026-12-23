import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDebtReminders,
  comparePayoffStrategies,
  formatIDR,
  generateFinancialTips,
  parseDecimalRateInput,
  simulatePayoff,
  toAnnualInterestRate,
  toMonthlyInterestRate,
} from './debtMath';
import { DebtItem, PaymentRecord, UserSettings } from '../types';

const sampleDebts: DebtItem[] = [
  {
    id: 'd1',
    ownerId: 'u1',
    name: 'Kartu Kredit',
    category: 'kartu_kredit',
    principalOriginal: 12000000,
    principalRemaining: 10000000,
    monthlyPayment: 1000000,
    annualInterestRate: 24,
    dueDay: 15,
    notes: '',
    status: 'aktif',
  },
  {
    id: 'd2',
    ownerId: 'u1',
    name: 'Pinjaman Koperasi',
    category: 'pinjaman',
    principalOriginal: 6000000,
    principalRemaining: 4000000,
    monthlyPayment: 800000,
    annualInterestRate: 6,
    dueDay: 31,
    notes: '',
    status: 'aktif',
  },
];

const sampleSettings: UserSettings = {
  ownerId: 'u1',
  monthlySalary: 12000000,
  additionalIncome: 0,
  livingExpenses: 5000000,
  emergencySavings: 1000000,
  extraMonthlyBudget: 1000000,
  strategy: 'avalanche',
  reminderLeadDays: 7,
  remindersEnabled: true,
  browserNotifyEnabled: false,
  paydayDay: 25,
  dailyReminderEnabled: true,
  dailyReminderTime: '20:00',
  dailyBudgetTarget: 100000,
};

test('formatIDR formats Indonesian Rupiah without decimals', () => {
  const formatted = formatIDR(1500000);
  assert.ok(formatted.includes('1.500.000'));
});

test('simulatePayoff handles zero interest accurately', () => {
  const zeroInterestDebt: DebtItem[] = [
    {
      ...sampleDebts[1],
      principalRemaining: 4000000,
      monthlyPayment: 1000000,
      annualInterestRate: 0,
    },
  ];
  const result = simulatePayoff({
    debts: zeroInterestDebt,
    extraMonthlyPayment: 0,
    strategy: 'avalanche',
    startDate: new Date(2026, 0, 1),
  });
  assert.equal(result.months, 4);
  assert.equal(result.totalInterest, 0);
  assert.equal(result.capped, false);
});

test('extra monthly payment accelerates payoff and saves interest', () => {
  const comparison = comparePayoffStrategies(
    sampleDebts,
    1000000,
    'avalanche',
    0,
    1,
    new Date(2026, 11, 1),
  );
  assert.ok(comparison.accelerated.months < comparison.baseline.months);
  assert.ok(comparison.interestSaved > 0);
  assert.ok(comparison.monthsSaved > 0);
});

test('avalanche pays less or equal interest than snowball', () => {
  const av = simulatePayoff({
    debts: sampleDebts,
    extraMonthlyPayment: 1000000,
    strategy: 'avalanche',
    startDate: new Date(2026, 11, 1),
  });
  const sn = simulatePayoff({
    debts: sampleDebts,
    extraMonthlyPayment: 1000000,
    strategy: 'snowball',
    startDate: new Date(2026, 11, 1),
  });
  assert.ok(av.totalInterest <= sn.totalInterest);
});

test('lump sum bonus further reduces payoff time', () => {
  const noBonus = simulatePayoff({
    debts: sampleDebts,
    extraMonthlyPayment: 500000,
    lumpSumAmount: 0,
  });
  const withBonus = simulatePayoff({
    debts: sampleDebts,
    extraMonthlyPayment: 500000,
    lumpSumAmount: 3000000,
    lumpSumMonthIndex: 1,
  });
  assert.ok(withBonus.months <= noBonus.months);
  assert.ok(withBonus.totalInterest < noBonus.totalInterest);
});

test('buildDebtReminders clamps day 31 in February and marks paid items', () => {
  const payments: PaymentRecord[] = [
    {
      id: 'p1',
      ownerId: 'u1',
      debtId: 'd1',
      debtName: 'Kartu Kredit',
      periodKey: '2026-02',
      amountPaid: 1000000,
      extraAmount: 0,
      paidDate: '2026-02-10',
      note: '',
    },
  ];
  const reminders = buildDebtReminders(
    sampleDebts,
    payments,
    '2026-02',
    7,
    new Date(2026, 1, 25), // 25 Feb 2026
  );
  const d2 = reminders.find((r) => r.debt.id === 'd2');
  const d1 = reminders.find((r) => r.debt.id === 'd1');
  assert.equal(d2?.dueDateStr, '2026-02-28');
  assert.equal(d2?.urgency, 'segera');
  assert.equal(d1?.urgency, 'lunas');
  assert.equal(d1?.isPaidThisMonth, true);
});

test('generateFinancialTips references highest APR debt and produces tips', () => {
  const comparison = comparePayoffStrategies(sampleDebts, 1000000, 'avalanche');
  const tips = generateFinancialTips(sampleDebts, sampleSettings, comparison);
  assert.ok(tips.length >= 4);
  assert.ok(tips[0].title.includes('Kartu Kredit'));
});

test('interest rate helpers convert cleanly between monthly and annual rates', () => {
  assert.equal(toAnnualInterestRate(2, 'bulanan'), 24);
  assert.equal(toAnnualInterestRate(1.75, 'bulanan'), 21);
  assert.equal(toAnnualInterestRate(12, 'tahunan'), 12);
  assert.equal(toAnnualInterestRate(-3, 'bulanan'), 0);
  assert.equal(toMonthlyInterestRate(24), 2);
  assert.equal(toMonthlyInterestRate(21), 1.75);
  assert.equal(toMonthlyInterestRate(0), 0);
  assert.equal(parseDecimalRateInput('1,75'), 1.75);
  assert.equal(parseDecimalRateInput('2.5'), 2.5);
  assert.equal(parseDecimalRateInput(''), 0);
  assert.ok(Number.isNaN(parseDecimalRateInput('abc')));
});

test('simulatePayoff applies flat interest on original principal and adds monthly admin fee', () => {
  const baseDebt: DebtItem = {
    id: 'df1',
    ownerId: 'u1',
    name: 'KTA',
    category: 'pinjaman',
    principalOriginal: 12_000_000,
    principalRemaining: 6_000_000,
    monthlyPayment: 1_200_000,
    annualInterestRate: 12,
    dueDay: 10,
    notes: '',
    status: 'aktif',
  };
  const efektif = simulatePayoff({
    debts: [{ ...baseDebt, interestType: 'efektif', adminFeeMonthly: 0 }],
    extraMonthlyPayment: 0,
    strategy: 'avalanche',
  });
  const flatWithAdmin = simulatePayoff({
    debts: [{ ...baseDebt, interestType: 'flat', adminFeeMonthly: 25_000 }],
    extraMonthlyPayment: 0,
    strategy: 'avalanche',
  });
  assert.ok(flatWithAdmin.totalInterest > efektif.totalInterest);
  assert.ok(flatWithAdmin.months >= efektif.months);
});
