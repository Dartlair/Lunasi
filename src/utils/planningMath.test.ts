import test from 'node:test';
import assert from 'node:assert/strict';
import { extractIndonesianAmount, parseIndonesianChatTransaction } from './chatParser';
import {
  buildAntiSqueezePlan,
  buildDebtMilestones,
  calculateDailyAndMonthlySpending,
  calculateHealthyDailyBudget,
} from './planningMath';
import {
  buildDebtsCsv,
  buildTransactionsCsv,
  validateAndNormalizeBackup,
} from './exportImport';
import { comparePayoffStrategies, buildDebtReminders } from './debtMath';
import { DebtItem, TransactionRecord, UserSettings, WalletItem } from '../types';

const wallets: WalletItem[] = [
  { id: 'w_bca', ownerId: 'u1', name: 'BCA Utama', type: 'bank', balance: 5000000, accountHint: '', isDefault: true },
  { id: 'w_gopay', ownerId: 'u1', name: 'GoPay', type: 'ewallet', balance: 500000, accountHint: '', isDefault: false },
  { id: 'w_cash', ownerId: 'u1', name: 'Dompet Tunai', type: 'cash', balance: 300000, accountHint: '', isDefault: false },
];

const debts: DebtItem[] = [
  {
    id: 'd1',
    ownerId: 'u1',
    name: 'PayLater',
    category: 'paylater',
    principalOriginal: 4000000,
    principalRemaining: 2000000,
    monthlyPayment: 500000,
    annualInterestRate: 24,
    dueDay: 20,
    notes: '',
    status: 'aktif',
  },
  {
    id: 'd2',
    ownerId: 'u1',
    name: 'Motor',
    category: 'kendaraan',
    principalOriginal: 12000000,
    principalRemaining: 6000000,
    monthlyPayment: 1000000,
    annualInterestRate: 10,
    dueDay: 27,
    notes: '',
    status: 'aktif',
  },
];

const settings: UserSettings = {
  ownerId: 'u1',
  monthlySalary: 10000000,
  additionalIncome: 0,
  livingExpenses: 3500000,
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

test('extractIndonesianAmount parses various Indonesian shorthand units', () => {
  assert.equal(extractIndonesianAmount('seharga 50ribu'), 50000);
  assert.equal(extractIndonesianAmount('bayar 25rb'), 25000);
  assert.equal(extractIndonesianAmount('kopi 18k'), 18000);
  assert.equal(extractIndonesianAmount('gajian 12,5 juta'), 12500000);
  assert.equal(extractIndonesianAmount('bonus 1.500.000'), 1500000);
});

test('parseIndonesianChatTransaction detects food expense and cash/ewallet wallet', () => {
  const res = parseIndonesianChatTransaction('aku baru beli makanan seharga 50ribu pake gopay', wallets);
  assert.equal(res.valid, true);
  assert.equal(res.type, 'pengeluaran');
  assert.equal(res.amount, 50000);
  assert.equal(res.category, 'Makanan');
  assert.equal(res.walletId, 'w_gopay');
});

test('parseIndonesianChatTransaction detects salary income accurately', () => {
  const res = parseIndonesianChatTransaction('aku baru gajian senilai 12 juta masuk bca', wallets);
  assert.equal(res.valid, true);
  assert.equal(res.type, 'pemasukan');
  assert.equal(res.amount, 12000000);
  assert.equal(res.category, 'Gaji');
  assert.equal(res.walletId, 'w_bca');
});

test('parseIndonesianChatTransaction detects transfer between wallets', () => {
  const res = parseIndonesianChatTransaction('transfer 500rb dari bca ke gopay', wallets);
  assert.equal(res.valid, true);
  assert.equal(res.type, 'transfer');
  assert.equal(res.amount, 500000);
  assert.equal(res.walletId, 'w_bca');
  assert.equal(res.targetWalletId, 'w_gopay');
});

test('calculateHealthyDailyBudget returns positive safe budget and allocations summing to 100%', () => {
  const plan = calculateHealthyDailyBudget(debts, settings, new Date(2026, 11, 22));
  assert.ok(plan.recommendedDailyBudget > 100000);
  assert.equal(plan.healthStatus, 'sehat');
  const sumPct = plan.allocations.reduce((s, a) => s + a.percent, 0);
  assert.equal(sumPct, 100);
});

test('buildDebtMilestones includes progress, individual debts, and 100% debt-free', () => {
  const comp = comparePayoffStrategies(debts, 1000000, 'avalanche', 0, 1, new Date(2026, 11, 1));
  const ms = buildDebtMilestones(debts, comp, new Date(2026, 11, 1));
  assert.ok(ms.some((m) => m.title.includes('50%')));
  assert.ok(ms.some((m) => m.title.includes('Lunas: PayLater')));
  assert.ok(ms.some((m) => m.kind === 'bebas'));
});

test('buildAntiSqueezePlan identifies liquidity coverage and payday week', () => {
  const reminders = buildDebtReminders(debts, [], '2026-12', 7, new Date(2026, 11, 22));
  const plan = buildAntiSqueezePlan(debts, wallets, reminders, settings);
  assert.equal(plan.totalLiquidBalance, 5800000);
  assert.equal(plan.safetyStatus, 'aman');
  assert.equal(plan.weeks[3].isPaydayWeek, true);
});

test('calculateDailyAndMonthlySpending computes status and category breakdown', () => {
  const txs: TransactionRecord[] = [
    {
      id: 't1',
      ownerId: 'u1',
      type: 'pengeluaran',
      amount: 60000,
      category: 'Makanan',
      walletId: 'w_gopay',
      walletName: 'GoPay',
      targetWalletId: '',
      description: 'Makan siang',
      rawInput: '',
      txDate: '2026-12-22',
    },
    {
      id: 't2',
      ownerId: 'u1',
      type: 'pengeluaran',
      amount: 20000,
      category: 'Transportasi',
      walletId: 'w_gopay',
      walletName: 'GoPay',
      targetWalletId: '',
      description: 'Ojek',
      rawInput: '',
      txDate: '2026-12-22',
    },
    {
      id: 't3',
      ownerId: 'u1',
      type: 'pengeluaran',
      amount: 120000,
      category: 'Makanan',
      walletId: 'w_bca',
      walletName: 'BCA Utama',
      targetWalletId: '',
      description: 'Belanja dapur',
      rawInput: '',
      txDate: '2026-12-10',
    },
    {
      id: 't4',
      ownerId: 'u1',
      type: 'pemasukan',
      amount: 10000000,
      category: 'Gaji',
      walletId: 'w_bca',
      walletName: 'BCA Utama',
      targetWalletId: '',
      description: 'Gaji bulanan',
      rawInput: '',
      txDate: '2026-12-01',
    },
  ];
  const snap = calculateDailyAndMonthlySpending(txs, '2026-12-22', '2026-12', 100000);
  assert.equal(snap.todayExpense, 80000);
  assert.equal(snap.todayRemaining, 20000);
  assert.equal(snap.todayStatus, 'mendekati');
  assert.equal(snap.monthExpense, 200000);
  assert.equal(snap.monthIncome, 10000000);
  assert.equal(snap.expenseByCategory[0].category, 'Makanan');
  assert.equal(snap.expenseByCategory[0].amount, 180000);

  const over = calculateDailyAndMonthlySpending(txs, '2026-12-22', '2026-12', 50000);
  assert.equal(over.todayStatus, 'melebihi');
  assert.equal(over.todayRemaining, -30000);
});

test('validateAndNormalizeBackup rejects invalid input, clamps values, and drops orphan tx', () => {
  const bad = validateAndNormalizeBackup('not-an-object');
  assert.equal(bad.ok, false);

  const empty = validateAndNormalizeBackup({});
  assert.equal(empty.ok, false);

  const good = validateAndNormalizeBackup({
    wallets: [{ id: 'w1', name: 'BCA', type: 'bank', balance: -500, isDefault: true }],
    debts: [
      {
        id: 'd1',
        name: 'Pinjaman',
        category: 'pinjaman',
        principalOriginal: 1000000,
        principalRemaining: 500000,
        monthlyPayment: 100000,
        annualInterestRate: 999,
        interestType: 'flat',
        adminFeeMonthly: 15000,
        tenorMonths: 12,
        dueDay: 45,
      },
    ],
    transactions: [
      {
        id: 't1',
        type: 'pengeluaran',
        amount: 25000,
        category: 'Makan',
        walletId: 'w1',
        walletName: 'BCA',
        description: 'Kopi',
        txDate: '2026-12-22',
      },
      {
        id: 't_orphan',
        type: 'pengeluaran',
        amount: 10000,
        category: 'Lainnya',
        walletId: 'w_missing',
        walletName: 'Hilang',
        description: 'Orphan',
        txDate: '2026-12-22',
      },
    ],
  });
  assert.equal(good.ok, true);
  if (good.ok) {
    assert.equal(good.data.wallets[0].balance, 0);
    assert.equal(good.data.debts[0].dueDay, 31);
    assert.equal(good.data.debts[0].annualInterestRate, 200);
    assert.equal(good.data.debts[0].interestType, 'flat');
    assert.equal(good.data.transactions.length, 1);
  }
});

test('CSV exports neutralize spreadsheet formula injection', () => {
  const csvTx = buildTransactionsCsv([
    {
      id: 't1',
      ownerId: 'u1',
      type: 'pengeluaran',
      amount: 50000,
      category: 'Lainnya',
      walletId: 'w1',
      walletName: 'BCA',
      targetWalletId: '',
      description: '=SUM(A1:A2)',
      rawInput: '',
      txDate: '2026-12-22',
    },
  ]);
  assert.ok(csvTx.includes('"\'=SUM(A1:A2)"'));

  const csvDebt = buildDebtsCsv([
    {
      ...debts[0],
      name: '+CMD|test',
      interestType: 'flat',
      adminFeeMonthly: 20000,
    },
  ]);
  assert.ok(csvDebt.includes('"\'+CMD|test"'));
  assert.ok(csvDebt.includes('"flat"'));
});

