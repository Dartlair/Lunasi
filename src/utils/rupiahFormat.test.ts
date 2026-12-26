import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countDigitsBeforeCursor,
  findCursorPosForDigitIndex,
  formatRupiahInputText,
  formatThousandsID,
  parseRupiahDigits,
} from './rupiahFormat';

test('formatThousandsID formats Indonesian thousand separators cleanly', () => {
  assert.equal(formatThousandsID(0), '0');
  assert.equal(formatThousandsID(50000), '50.000');
  assert.equal(formatThousandsID(14500000), '14.500.000');
  assert.equal(formatRupiahInputText(0, true), '');
  assert.equal(formatRupiahInputText(0, false), '0');
});

test('parseRupiahDigits extracts numeric value from formatted string', () => {
  assert.equal(parseRupiahDigits('14.500.000'), 14_500_000);
  assert.equal(parseRupiahDigits('Rp 250.000'), 250_000);
  assert.equal(parseRupiahDigits(''), 0);
});

test('cursor tracking keeps caret at the same logical digit after reformatting', () => {
  const raw = '1450.000';
  const before = countDigitsBeforeCursor(raw, 4); // "1450" -> 4 digits
  assert.equal(before, 4);
  const formatted = formatThousandsID(parseRupiahDigits(raw)); // "1.450.000"
  assert.equal(formatted, '1.450.000');
  const nextCursor = findCursorPosForDigitIndex(formatted, before);
  assert.equal(formatted.slice(0, nextCursor), '1.450');
});
