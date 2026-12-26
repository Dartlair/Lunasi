import { TransactionRecord, TransactionType, WalletItem } from '../types';
import { getTodayDateStr, toPeriodKey } from './debtMath';

export interface RecurringTransactionTemplate {
  id: string;
  title: string;
  type: Exclude<TransactionType, 'transfer'>;
  amount: number;
  category: string;
  walletId: string;
  dayOfMonth: number; // 1..31
  enabled: boolean;
  lastRecordedPeriod: string; // YYYY-MM or ''
}

export type RecurringDueState = 'sudah_dicatat' | 'jatuh_tempo' | 'terjadwal';

export interface RecurringStatusItem {
  template: RecurringTransactionTemplate;
  dueState: RecurringDueState;
  daysUntilDue: number;
}

export function getRecurringDueState(
  template: RecurringTransactionTemplate,
  referenceDate = new Date(),
): RecurringStatusItem {
  const currentPeriod = toPeriodKey(referenceDate);
  if (template.lastRecordedPeriod === currentPeriod) {
    return { template, dueState: 'sudah_dicatat', daysUntilDue: 0 };
  }
  const todayDay = referenceDate.getDate();
  const daysInMonth = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth() + 1,
    0,
  ).getDate();
  const clampedDue = Math.min(daysInMonth, Math.max(1, Math.round(template.dayOfMonth)));
  const diff = clampedDue - todayDay;
  return {
    template,
    dueState: diff <= 0 ? 'jatuh_tempo' : 'terjadwal',
    daysUntilDue: diff,
  };
}

export function buildRecurringTransactionPayload(
  template: RecurringTransactionTemplate,
  wallets: WalletItem[],
  referenceDate = new Date(),
): Omit<TransactionRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> | null {
  const wallet = wallets.find((w) => w.id === template.walletId) ?? wallets.find((w) => w.isDefault) ?? wallets[0];
  if (!wallet || template.amount <= 0) return null;
  return {
    type: template.type,
    amount: Math.round(template.amount),
    category: template.category || (template.type === 'pemasukan' ? 'Gaji' : 'Tagihan'),
    walletId: wallet.id,
    walletName: wallet.name,
    targetWalletId: '',
    description: `${template.title} (rutin tgl ${template.dayOfMonth})`,
    rawInput: `Rutin tgl ${template.dayOfMonth}`,
    txDate: getTodayDateStr(referenceDate),
  };
}

const STORAGE_PREFIX = 'lunasi:recurring:v1:';

export function loadRecurringTemplates(scopeKey: string): RecurringTransactionTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${scopeKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RecurringTransactionTemplate =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.amount === 'number' &&
        item.amount > 0,
    );
  } catch {
    return [];
  }
}

export function saveRecurringTemplates(
  scopeKey: string,
  templates: RecurringTransactionTemplate[],
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${scopeKey}`,
      JSON.stringify(templates.slice(0, 40)),
    );
  } catch {
    // ignore storage quota errors
  }
}
