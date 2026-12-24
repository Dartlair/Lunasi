import assert from 'node:assert/strict';
import test from 'node:test';
import { DebtItem } from '../types';
import { buildDebtReminders, simulatePayoff } from './debtMath';
import {
  calculatePrepaidAdjustment,
  calculateRemainingTenorInclusive,
  getPrepaidUntilLabel,
  getSuggestedMonthlyFromRemaining,
  isDebtPrepaidForPeriod,
  isNoDeductPaymentNote,
  NO_DEDUCT_NOTE_TAG,
} from './prepaidMath';

function makeDebt(overrides: Partial<DebtItem>): DebtItem {
  return {
    id: 'd1',
    ownerId: 'u1',
    name: 'Pinjaman',
    category: 'pinjaman',
    principalOriginal: 20_000_000,
    principalRemaining: 17_437_500,
    monthlyPayment: 1_937_500,
    annualInterestRate: 0,
    interestType: 'flat',
    dueDay: 15,
    notes: '',
    status: 'aktif',
    ...overrides,
  };
}

test('calculateRemainingTenorInclusive matches SeaBank, SPinjam 1, and SPinjam 2 schedules', () => {
  // SeaBank: Feb 2027 - Oct 2027 => 9 monthly payments
  const sbMonths = calculateRemainingTenorInclusive('2027-02-01', '2027-10-01');
  assert.equal(sbMonths, 9);
  assert.equal(getSuggestedMonthlyFromRemaining(17_437_500, sbMonths), 1_937_500);

  // SPinjam 1: 6 Mar 2027 - 6 Nov 2027 => 9 monthly payments
  const sp1Months = calculateRemainingTenorInclusive('2027-03-06', '2027-11-06');
  assert.equal(sp1Months, 9);
  assert.equal(getSuggestedMonthlyFromRemaining(19_176_000, sp1Months), 2_130_667);

  // SPinjam 2: 4 Mar 2027 - 4 Dec 2027 => 10 monthly payments
  const sp2Months = calculateRemainingTenorInclusive('2027-03-04', '2027-12-04');
  assert.equal(sp2Months, 10);
  assert.equal(getSuggestedMonthlyFromRemaining(16_859_420, sp2Months), 1_685_942);
});

test('isDebtPrepaidForPeriod and getPrepaidUntilLabel classify future-start debts accurately', () => {
  const sp1 = makeDebt({
    name: 'SPinjam 1',
    tenorStartDate: '2027-03-06',
    tenorEndDate: '2027-11-06',
  });
  assert.equal(isDebtPrepaidForPeriod(sp1, '2026-12'), true);
  assert.equal(isDebtPrepaidForPeriod(sp1, '2027-02'), true);
  assert.equal(isDebtPrepaidForPeriod(sp1, '2027-03'), false);
  assert.equal(getPrepaidUntilLabel(sp1), 'Februari 2027');
});

test('calculatePrepaidAdjustment tanpa_potong keeps remaining balance intact and syncs due day & monthly payment', () => {
  const debt = makeDebt({
    name: 'SPinjam 2',
    principalRemaining: 16_859_420,
    monthlyPayment: 1_500_000,
    dueDay: 15,
  });
  const res = calculatePrepaidAdjustment({
    debt,
    mode: 'tanpa_potong',
    monthsAhead: 0,
    overrideRemaining: 16_859_420,
    remainingStartDate: '2027-03-04',
    remainingEndDate: '2027-12-04',
    syncMonthlyPayment: true,
    syncDueDayFromStart: true,
  });

  assert.equal(res.valid, true);
  assert.equal(res.deductedAmount, 0);
  assert.equal(res.nextRemaining, 16_859_420);
  assert.equal(res.inclusiveTenorMonths, 10);
  assert.equal(res.nextMonthlyPayment, 1_685_942);
  assert.equal(res.nextDueDay, 4);
  assert.equal(res.paidUntilLabel, 'Februari 2027');
});

test('calculatePrepaidAdjustment potong_pokok deducts N months of installments cleanly', () => {
  const debt = makeDebt({
    principalRemaining: 10_000_000,
    monthlyPayment: 1_000_000,
    tenorStartDate: '2027-01-10',
    tenorEndDate: '2027-10-10',
    tenorMonths: 10,
  });
  const res = calculatePrepaidAdjustment({
    debt,
    mode: 'potong_pokok',
    monthsAhead: 2,
    overrideRemaining: 10_000_000,
    remainingStartDate: '',
    remainingEndDate: '2027-10-10',
    syncMonthlyPayment: false,
    syncDueDayFromStart: false,
  });

  assert.equal(res.valid, true);
  assert.equal(res.deductedAmount, 2_000_000);
  assert.equal(res.nextRemaining, 8_000_000);
  assert.equal(res.nextStartDate, '2027-03-10');
  assert.equal(res.inclusiveTenorMonths, 8);
});

test('buildDebtReminders marks prepaid debts as dibayar_depan calmly without overdue alert', () => {
  const prepaid = makeDebt({
    id: 'p-sb',
    name: 'SeaBank',
    dueDay: 1,
    tenorStartDate: '2027-02-01',
    tenorEndDate: '2027-10-01',
  });
  const reminders = buildDebtReminders(
    [prepaid],
    [],
    '2026-12',
    7,
    new Date('2026-12-23T00:00:00'),
  );
  assert.equal(reminders[0].urgency, 'dibayar_depan');
  assert.equal(reminders[0].isPaidThisMonth, false);
});

test('simulatePayoff skips minimum payments during prepaid gap months', () => {
  const seaBank = makeDebt({
    id: 'sb',
    name: 'SeaBank',
    principalOriginal: 17_437_500,
    principalRemaining: 17_437_500,
    monthlyPayment: 1_937_500,
    annualInterestRate: 0,
    tenorStartDate: '2027-02-01',
    tenorEndDate: '2027-10-01',
    tenorMonths: 9,
  });
  // startDate = Dec 2026 -> monthIndex 1 is Jan 2027 (prepaid!), monthIndex 2 is Feb 2027 (first due!)
  const summary = simulatePayoff({
    debts: [seaBank],
    extraMonthlyPayment: 0,
    strategy: 'avalanche',
    startDate: new Date(2026, 11, 1),
  });
  assert.equal(summary.monthlySeries[1].totalPayment, 0);
  assert.equal(summary.monthlySeries[2].totalPayment, 1_937_500);
  assert.equal(summary.months, 10); // 1 gap month (Jan 2027) + 9 installments (Feb–Oct 2027)
});

test('isNoDeductPaymentNote detects tag reliably', () => {
  assert.equal(isNoDeductPaymentNote(`Transfer ${NO_DEDUCT_NOTE_TAG}`), true);
  assert.equal(isNoDeductPaymentNote('Transfer m-banking biasa'), false);
});
