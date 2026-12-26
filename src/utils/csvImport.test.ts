import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCsvImportPreview,
  guessCsvMapping,
  normalizeCsvDate,
  parseCsvMonetaryAmount,
  parseCsvText,
} from './csvImport';

test('parseCsvText handles semicolon Indonesian bank CSV and quotes cleanly', () => {
  const raw = [
    'Tanggal;Keterangan;Debit;Kredit',
    '25/12/2026;"QRIS Kopi Kenangan";25.000;0',
    '25/12/2026;"Gaji Bulanan PT Maju";0;"Rp 12.500.000,00"',
  ].join('\n');

  const table = parseCsvText(raw);
  assert.equal(table.delimiter, ';');
  assert.equal(table.headers.length, 4);

  const mapping = guessCsvMapping(table.headers);
  assert.equal(mapping.dateCol, 0);
  assert.equal(mapping.descCol, 1);
  assert.equal(mapping.debitCol, 2);
  assert.equal(mapping.creditCol, 3);

  const rows = buildCsvImportPreview(table, mapping, '2026-12-25');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], {
    rowIndex: 1,
    txDate: '2026-12-25',
    description: 'QRIS Kopi Kenangan',
    type: 'pengeluaran',
    amount: 25_000,
    category: 'Makanan',
  });
  assert.deepEqual(rows[1], {
    rowIndex: 2,
    txDate: '2026-12-25',
    description: 'Gaji Bulanan PT Maju',
    type: 'pemasukan',
    amount: 12_500_000,
    category: 'Gaji',
  });
});

test('parseCsvMonetaryAmount and normalizeCsvDate handle CR/DB and Indonesian month names', () => {
  assert.equal(normalizeCsvDate('05 Des 2026'), '2026-12-05');
  const cr = parseCsvMonetaryAmount('Rp 350.000 CR');
  assert.equal(cr.value, 350_000);
  assert.equal(cr.crDbHint, 'cr');

  const neg = parseCsvMonetaryAmount('-75.000');
  assert.equal(neg.value, 75_000);
  assert.equal(neg.isNegativeHint, true);
});
