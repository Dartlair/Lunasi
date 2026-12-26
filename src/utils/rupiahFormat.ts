/**
 * Pure formatting and cursor-preservation helpers for Indonesian Rupiah numeric inputs.
 */

export function formatThousandsID(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  return Math.round(value).toLocaleString('id-ID');
}

export function extractDigitsOnly(raw: string): string {
  return raw.replace(/[^\d]/g, '');
}

export function parseRupiahDigits(raw: string): number {
  const digits = extractDigitsOnly(raw);
  if (!digits) return 0;
  const num = Number(digits);
  return Number.isFinite(num) ? Math.max(0, Math.round(num)) : 0;
}

export function formatRupiahInputText(value: number, allowEmpty = false): string {
  if (!Number.isFinite(value) || value <= 0) {
    return allowEmpty ? '' : '0';
  }
  return Math.round(value).toLocaleString('id-ID');
}

/**
 * Counts how many numeric digits appear before `cursorPos` so caret position stays accurate
 * after inserting or removing Indonesian thousand-separator dots.
 */
export function countDigitsBeforeCursor(text: string, cursorPos: number): number {
  let count = 0;
  const limit = Math.min(text.length, Math.max(0, cursorPos));
  for (let i = 0; i < limit; i++) {
    if (text[i] >= '0' && text[i] <= '9') count++;
  }
  return count;
}

export function findCursorPosForDigitIndex(formattedText: string, targetDigitsBefore: number): number {
  if (targetDigitsBefore <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formattedText.length; i++) {
    if (formattedText[i] >= '0' && formattedText[i] <= '9') {
      seen++;
      if (seen === targetDigitsBefore) {
        return i + 1;
      }
    }
  }
  return formattedText.length;
}
