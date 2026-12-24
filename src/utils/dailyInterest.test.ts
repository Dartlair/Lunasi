import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDailyInterestBreakdown,
  getDaysBetweenDates,
  pickPrimaryYieldWallet,
  summarizeInterestIncome,
} from './dailyInterest';
import { parseIndonesianChatTransaction } from './chatParser';
import { comparePayoffStrategies, downsampleSeries } from './debtMath';
import { buildDebtMilestones } from './planningMath';
import { buildPayoffTimelineModel } from './payoffTimeline';
import { DebtItem, TransactionRecord, WalletItem } from '../types';

test('calculateDailyInterestBreakdown computes SeaBank 3.5% p.a. with and without 20% tax threshold', () => {
  // Above Rp 7,5 jt -> 20% tax applied automatically
  const above = calculateDailyInterestBreakdown(12_000_000, 3.5, 20, 1, true);
  // 12,000,000 * 0.035 / 365 = 1150.68 gross; 20% tax = 230.14; net = 920.55
  assert.equal(above.taxApplied, true);
  assert.equal(above.grossDaily, 1151);
  assert.equal(above.taxDaily, 230);
  assert.equal(above.netDaily, 921);
  assert.ok(above.monthlyEstimateNet > 27_000 && above.monthlyEstimateNet < 28_000);

  // Below Rp 7,5 jt -> tax waived when applyTaxThreshold is true
  const below = calculateDailyInterestBreakdown(5_000_000, 3.5, 20, 1, true);
  assert.equal(below.taxApplied, false);
  assert.equal(below.taxDaily, 0);
  assert.equal(below.netDaily, below.grossDaily);

  // Multi-day catch-up (5 days)
  const fiveDays = calculateDailyInterestBreakdown(12_000_000, 3.5, 20, 5, true);
  assert.equal(fiveDays.days, 5);
  assert.equal(fiveDays.netForDays, Math.round(((12_000_000 * 0.035) / 365) * 0.8 * 5));
});

test('getDaysBetweenDates calculates positive difference and clamps safely', () => {
  assert.equal(getDaysBetweenDates('2026-12-20', '2026-12-23'), 3);
  assert.equal(getDaysBetweenDates('2026-12-23', '2026-12-23'), 0);
  assert.equal(getDaysBetweenDates('2026-12-25', '2026-12-23'), 0);
  assert.equal(getDaysBetweenDates('', '2026-12-23'), 1);
  assert.equal(getDaysBetweenDates('2025-01-01', '2026-12-23'), 366);
});

test('summarizeInterestIncome aggregates today, month, and all-time interest transactions', () => {
  const txs: TransactionRecord[] = [
    {
      id: 't1',
      ownerId: 'u',
      type: 'pemasukan',
      amount: 920,
      category: 'Bunga Harian',
      walletId: 'w_sea',
      walletName: 'SeaBank',
      targetWalletId: '',
      description: 'Bunga harian SeaBank',
      rawInput: '',
      txDate: '2026-12-23',
    },
    {
      id: 't2',
      ownerId: 'u',
      type: 'pemasukan',
      amount: 915,
      category: 'Bunga Harian',
      walletId: 'w_sea',
      walletName: 'SeaBank',
      targetWalletId: '',
      description: 'Bunga harian SeaBank',
      rawInput: '',
      txDate: '2026-12-22',
    },
    {
      id: 't3',
      ownerId: 'u',
      type: 'pemasukan',
      amount: 1200,
      category: 'Bunga Harian',
      walletId: 'w_sea',
      walletName: 'SeaBank',
      targetWalletId: '',
      description: 'Bunga harian SeaBank',
      rawInput: '',
      txDate: '2026-11-30',
    },
    {
      id: 't4',
      ownerId: 'u',
      type: 'pemasukan',
      amount: 5_000_000,
      category: 'Gaji',
      walletId: 'w_sea',
      walletName: 'SeaBank',
      targetWalletId: '',
      description: 'Gaji bulan ini',
      rawInput: '',
      txDate: '2026-12-20',
    },
  ];

  const sum = summarizeInterestIncome(txs, '2026-12', '2026-12-23', 'w_sea');
  assert.equal(sum.todayTotal, 920);
  assert.equal(sum.monthTotal, 1835);
  assert.equal(sum.allTimeTotal, 3035);
  assert.equal(sum.monthCount, 2);
  assert.equal(sum.lastRecordedDate, '2026-12-23');
});

test('chatParser detects bunga harian SeaBank as pemasukan Bunga Harian', () => {
  const wallets: WalletItem[] = [
    { id: 'w_bca', ownerId: 'u', name: 'BCA', type: 'bank', balance: 5_000_000, accountHint: '', isDefault: true },
    { id: 'w_sea', ownerId: 'u', name: 'SeaBank', type: 'bank', balance: 12_000_000, accountHint: '', isDefault: false, annualYieldRate: 3.5 },
  ];
  const parsed = parseIndonesianChatTransaction('bunga harian seabank 1200', wallets);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.type, 'pemasukan');
  assert.equal(parsed.category, 'Bunga Harian');
  assert.equal(parsed.walletId, 'w_sea');
  assert.equal(parsed.amount, 1200);
  assert.equal(pickPrimaryYieldWallet(wallets)?.id, 'w_sea');
});

test('buildPayoffTimelineModel maps milestones to markers and computes debt spans & cumulative freed cashflow', () => {
  const debts: DebtItem[] = [
    {
      id: 'd1',
      ownerId: 'u',
      name: 'SeaBank Pinjam',
      category: 'pinjaman',
      principalOriginal: 20_000_000,
      principalRemaining: 17_437_500,
      monthlyPayment: 1_937_500,
      annualInterestRate: 0,
      interestType: 'flat',
      tenorStartDate: '2027-02-01',
      tenorEndDate: '2027-10-01',
      dueDay: 1,
      notes: '',
      status: 'aktif',
    },
    {
      id: 'd2',
      ownerId: 'u',
      name: 'SPinjam 1',
      category: 'pinjaman',
      principalOriginal: 24_000_000,
      principalRemaining: 19_176_000,
      monthlyPayment: 2_130_667,
      annualInterestRate: 0,
      interestType: 'flat',
      tenorStartDate: '2027-03-06',
      tenorEndDate: '2027-11-06',
      dueDay: 6,
      notes: '',
      status: 'aktif',
    },
  ];
  const ref = new Date(2026, 11, 23);
  const comp = comparePayoffStrategies(debts, 0, 'snowball', 0, 1, ref);
  const milestones = buildDebtMilestones(debts, comp, ref);
  const model = buildPayoffTimelineModel(debts, comp, milestones, '2026-12');

  assert.equal(model.spans.length, 2);
  assert.ok(model.spans[0].isPrepaid);
  assert.ok(model.spans[0].startOffsetPct > 0);
  assert.equal(model.totalMonthlyFreedAtEnd, 1_937_500 + 2_130_667);
  assert.equal(model.spans[1].cumulativeFreedAfter, model.totalMonthlyFreedAtEnd);
  assert.ok(model.markers.some((m) => m.kind === 'bebas'));
  assert.ok(model.nextMilestone !== undefined);
});

test('downsampleSeries returns a fresh mutable array even when input is frozen and shorter than maxPoints', () => {
  const frozen = Object.freeze([
    { monthIndex: 2, val: 20 },
    { monthIndex: 0, val: 0 },
    { monthIndex: 1, val: 10 },
  ]) as { monthIndex: number; val: number }[];
  const copy = downsampleSeries(frozen, 40);
  assert.notEqual(copy, frozen);
  copy.push({ monthIndex: 3, val: 30 });
  copy.sort((a, b) => a.monthIndex - b.monthIndex);
  assert.deepEqual(
    copy.map((p) => p.monthIndex),
    [0, 1, 2, 3],
  );
});

