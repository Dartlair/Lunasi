import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecurringTransactionPayload,
  getRecurringDueState,
  RecurringTransactionTemplate,
} from './recurringTransactions';
import { WalletItem } from '../types';

const sampleWallets: WalletItem[] = [
  {
    id: 'wal-bca',
    ownerId: 'u1',
    name: 'BCA Utama',
    type: 'bank',
    balance: 5_000_000,
    accountHint: '',
    isDefault: true,
  },
];

test('getRecurringDueState accurately marks due, upcoming, and already recorded templates', () => {
  const ref = new Date(2026, 11, 25); // 2026-12-25
  const base: RecurringTransactionTemplate = {
    id: 'rec-1',
    title: 'Gaji Bulanan',
    type: 'pemasukan',
    amount: 10_000_000,
    category: 'Gaji',
    walletId: 'wal-bca',
    dayOfMonth: 25,
    enabled: true,
    lastRecordedPeriod: '',
  };

  assert.equal(getRecurringDueState(base, ref).dueState, 'jatuh_tempo');
  assert.equal(
    getRecurringDueState({ ...base, dayOfMonth: 28 }, ref).dueState,
    'terjadwal',
  );
  assert.equal(
    getRecurringDueState({ ...base, lastRecordedPeriod: '2026-12' }, ref).dueState,
    'sudah_dicatat',
  );
});

test('buildRecurringTransactionPayload links selected wallet and today date', () => {
  const ref = new Date(2026, 11, 25);
  const payload = buildRecurringTransactionPayload(
    {
      id: 'rec-2',
      title: 'Bayar Kos',
      type: 'pengeluaran',
      amount: 1_500_000,
      category: 'Tagihan',
      walletId: 'wal-bca',
      dayOfMonth: 1,
      enabled: true,
      lastRecordedPeriod: '',
    },
    sampleWallets,
    ref,
  );
  assert.ok(payload);
  assert.equal(payload.type, 'pengeluaran');
  assert.equal(payload.amount, 1_500_000);
  assert.equal(payload.walletId, 'wal-bca');
  assert.equal(payload.txDate, '2026-12-25');
});
