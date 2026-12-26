import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMultiLineChatTransactions } from './chatParser';
import { WalletItem } from '../types';

const wallets: WalletItem[] = [
  { id: 'w-bca', ownerId: 'u1', name: 'BCA Utama', type: 'bank', balance: 5_000_000, accountHint: '', isDefault: true },
  { id: 'w-gopay', ownerId: 'u1', name: 'GoPay', type: 'ewallet', balance: 500_000, accountHint: '', isDefault: false },
  { id: 'w-cash', ownerId: 'u1', name: 'Tunai', type: 'cash', balance: 200_000, accountHint: '', isDefault: false },
];

test('parseMultiLineChatTransactions parses multi-line Indonesian chat list cleanly', () => {
  const raw = [
    '- kopi kenangan 22rb pake gopay',
    'bensin pertalite 50ribu bca',
    'terima refund 150rb masuk bca',
    'halo catatan kosong',
  ].join('\n');

  const items = parseMultiLineChatTransactions(raw, wallets, new Date(2026, 11, 25));
  assert.equal(items.length, 4);
  assert.equal(items[0].valid, true);
  assert.equal(items[0].amount, 22_000);
  assert.equal(items[0].walletId, 'w-gopay');

  assert.equal(items[1].valid, true);
  assert.equal(items[1].amount, 50_000);
  assert.equal(items[1].walletId, 'w-bca');

  assert.equal(items[2].valid, true);
  assert.equal(items[2].type, 'pemasukan');
  assert.equal(items[2].amount, 150_000);

  assert.equal(items[3].valid, false);
});
