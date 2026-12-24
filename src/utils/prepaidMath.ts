import { DebtItem } from '../types';
import {
  calculateTenorEndDate,
  formatPeriodLabel,
  isValidDateStr,
  shiftPeriodKey,
} from './debtMath';

export const NO_DEDUCT_NOTE_TAG = '[Tanpa potong sisa]';

export type PrepaidAdjustMode = 'tanpa_potong' | 'potong_pokok';

export function getDebtStartPeriodKey(
  debt: Pick<DebtItem, 'tenorStartDate'>,
): string {
  if (!isValidDateStr(debt.tenorStartDate)) return '';
  return (debt.tenorStartDate as string).slice(0, 7);
}

/**
 * Returns true if the debt is active with remaining balance, and its remaining
 * tenor starts strictly after the given YYYY-MM period (meaning the debt has
 * already been paid ahead through at least the end of `periodKey`).
 */
export function isDebtPrepaidForPeriod(
  debt: Pick<DebtItem, 'status' | 'principalRemaining' | 'tenorStartDate'>,
  periodKey: string,
): boolean {
  if (debt.status !== 'aktif' || debt.principalRemaining <= 0) return false;
  if (!/^\d{4}-\d{2}$/.test(periodKey)) return false;
  const startPeriod = getDebtStartPeriodKey(debt);
  if (!startPeriod) return false;
  return startPeriod > periodKey;
}

/**
 * Counts how many monthly billing cycles fall inclusively between startDate and endDate.
 * Example: Feb 2027 – Oct 2027 => 9 monthly installments (Feb, Mar, ..., Oct).
 */
export function calculateRemainingTenorInclusive(
  startDateStr: string | undefined | null,
  endDateStr: string | undefined | null,
): number {
  if (!isValidDateStr(startDateStr) || !isValidDateStr(endDateStr)) return 0;
  if ((endDateStr as string) < (startDateStr as string)) return 0;
  const [sy, sm] = (startDateStr as string).split('-').map(Number);
  const [ey, em] = (endDateStr as string).split('-').map(Number);
  const diff = (ey - sy) * 12 + (em - sm) + 1;
  return Math.min(600, Math.max(0, diff));
}

export function getSuggestedMonthlyFromRemaining(
  remainingAmount: number,
  inclusiveMonths: number,
): number {
  if (!Number.isFinite(remainingAmount) || remainingAmount <= 0) return 0;
  if (!Number.isFinite(inclusiveMonths) || inclusiveMonths <= 0) return 0;
  return Math.round(remainingAmount / inclusiveMonths);
}

/**
 * Returns human-friendly label for the last month covered by a prepaid schedule.
 * E.g. startPeriod = "2027-02" => covered through "Januari 2027".
 */
export function getPrepaidUntilLabel(
  debt: Pick<DebtItem, 'tenorStartDate'>,
  full = true,
): string {
  const startPeriod = getDebtStartPeriodKey(debt);
  if (!startPeriod) return '';
  return formatPeriodLabel(shiftPeriodKey(startPeriod, -1), full);
}

export function isNoDeductPaymentNote(note: string | undefined | null): boolean {
  return typeof note === 'string' && note.includes(NO_DEDUCT_NOTE_TAG);
}

export interface PrepaidAdjustInput {
  debt: DebtItem;
  mode: PrepaidAdjustMode;
  monthsAhead: number;
  overrideRemaining: number;
  remainingStartDate: string;
  remainingEndDate: string;
  syncMonthlyPayment: boolean;
  syncDueDayFromStart: boolean;
}

export interface PrepaidAdjustPreview {
  valid: boolean;
  error?: string;
  nextRemaining: number;
  deductedAmount: number;
  inclusiveTenorMonths: number;
  suggestedMonthlyPayment: number;
  nextMonthlyPayment: number;
  nextStartDate: string;
  nextEndDate: string;
  nextDueDay: number;
  paidUntilLabel: string;
  nextStatus: 'aktif' | 'lunas';
}

export function calculatePrepaidAdjustment(
  input: PrepaidAdjustInput,
): PrepaidAdjustPreview {
  const baseRemaining = Math.max(0, Math.round(input.overrideRemaining));
  const months = Math.min(60, Math.max(0, Math.round(input.monthsAhead)));
  const startClean = input.remainingStartDate.trim();
  const endClean = input.remainingEndDate.trim();

  if (startClean && !isValidDateStr(startClean)) {
    return {
      valid: false,
      error: 'Tanggal mulai sisa tenor tidak valid.',
      nextRemaining: baseRemaining,
      deductedAmount: 0,
      inclusiveTenorMonths: 0,
      suggestedMonthlyPayment: 0,
      nextMonthlyPayment: input.debt.monthlyPayment,
      nextStartDate: startClean,
      nextEndDate: endClean,
      nextDueDay: input.debt.dueDay,
      paidUntilLabel: '',
      nextStatus: baseRemaining <= 0 ? 'lunas' : 'aktif',
    };
  }
  if (endClean && !isValidDateStr(endClean)) {
    return {
      valid: false,
      error: 'Tanggal selesai tenor tidak valid.',
      nextRemaining: baseRemaining,
      deductedAmount: 0,
      inclusiveTenorMonths: 0,
      suggestedMonthlyPayment: 0,
      nextMonthlyPayment: input.debt.monthlyPayment,
      nextStartDate: startClean,
      nextEndDate: endClean,
      nextDueDay: input.debt.dueDay,
      paidUntilLabel: '',
      nextStatus: baseRemaining <= 0 ? 'lunas' : 'aktif',
    };
  }
  if (startClean && endClean && endClean < startClean) {
    return {
      valid: false,
      error: 'Tanggal selesai tenor tidak boleh lebih awal dari mulai sisa tenor.',
      nextRemaining: baseRemaining,
      deductedAmount: 0,
      inclusiveTenorMonths: 0,
      suggestedMonthlyPayment: 0,
      nextMonthlyPayment: input.debt.monthlyPayment,
      nextStartDate: startClean,
      nextEndDate: endClean,
      nextDueDay: input.debt.dueDay,
      paidUntilLabel: '',
      nextStatus: baseRemaining <= 0 ? 'lunas' : 'aktif',
    };
  }

  let nextStartDate = startClean;
  let nextEndDate = endClean;

  const deductedAmount =
    input.mode === 'potong_pokok' && months > 0
      ? Math.min(baseRemaining, Math.round(input.debt.monthlyPayment * months))
      : 0;
  const nextRemaining = Math.max(0, baseRemaining - deductedAmount);

  if (input.mode === 'potong_pokok' && months > 0 && !startClean) {
    // Shift start forward from the debt's existing start date or current month's due day
    const baseStart = isValidDateStr(input.debt.tenorStartDate)
      ? (input.debt.tenorStartDate as string)
      : '';
    if (baseStart) {
      nextStartDate = calculateTenorEndDate(baseStart, months);
    }
  }

  const inclusiveTenorMonths =
    nextStartDate && nextEndDate
      ? calculateRemainingTenorInclusive(nextStartDate, nextEndDate)
      : Math.max(0, (input.debt.tenorMonths ?? 0) - (input.mode === 'potong_pokok' ? months : 0));

  const suggestedMonthlyPayment =
    inclusiveTenorMonths > 0
      ? getSuggestedMonthlyFromRemaining(nextRemaining, inclusiveTenorMonths)
      : Math.round(input.debt.monthlyPayment);

  const nextMonthlyPayment =
    input.syncMonthlyPayment && suggestedMonthlyPayment > 0
      ? suggestedMonthlyPayment
      : Math.max(1, Math.round(input.debt.monthlyPayment));

  const nextDueDay =
    input.syncDueDayFromStart && isValidDateStr(nextStartDate)
      ? Math.min(31, Math.max(1, Number(nextStartDate.split('-')[2])))
      : input.debt.dueDay;

  const paidUntilLabel = nextStartDate
    ? getPrepaidUntilLabel({ tenorStartDate: nextStartDate }, true)
    : '';

  return {
    valid: true,
    nextRemaining,
    deductedAmount,
    inclusiveTenorMonths,
    suggestedMonthlyPayment,
    nextMonthlyPayment,
    nextStartDate,
    nextEndDate,
    nextDueDay,
    paidUntilLabel,
    nextStatus: nextRemaining <= 0 ? 'lunas' : 'aktif',
  };
}
