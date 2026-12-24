import {
  CURRENT_SCHEMA_VERSION,
  DebtItem,
  DebtPaymentPriority,
  InterestType,
  UserSettings,
} from '../types';

/**
 * Safe, idempotent migration helpers so future app updates never break or wipe
 * records created under older schema versions (v1 -> v2 -> ...).
 */

function clampDay(value: unknown, fallback: number): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(31, Math.max(1, n));
}

function safeNonNeg(value: unknown, fallback = 0): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return n;
}

export function migrateDebt(raw: Partial<DebtItem> & Record<string, unknown>, ownerIdFallback = ''): DebtItem {
  const rem = safeNonNeg(raw.principalRemaining, 0);
  const orig = Math.max(rem, safeNonNeg(raw.principalOriginal, rem > 0 ? rem : 1));
  const interestType: InterestType = raw.interestType === 'flat' ? 'flat' : 'efektif';
  const paymentPriority: DebtPaymentPriority =
    raw.paymentPriority === 'ditunda' ? 'ditunda' : 'utama';

  return {
    ...raw,
    id: typeof raw.id === 'string' && raw.id ? raw.id : 'debt_legacy',
    ownerId: typeof raw.ownerId === 'string' ? raw.ownerId : ownerIdFallback,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Hutang',
    category: (raw.category as DebtItem['category']) ?? 'lainnya',
    principalOriginal: orig,
    principalRemaining: rem,
    monthlyPayment: Math.max(1, safeNonNeg(raw.monthlyPayment, 1)),
    annualInterestRate: Math.min(200, safeNonNeg(raw.annualInterestRate, 0)),
    interestType,
    adminFeeMonthly: safeNonNeg(raw.adminFeeMonthly, 0),
    tenorMonths: Math.max(0, Math.round(safeNonNeg(raw.tenorMonths, 0))),
    tenorStartDate:
      typeof raw.tenorStartDate === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(raw.tenorStartDate)
        ? raw.tenorStartDate
        : '',
    tenorEndDate:
      typeof raw.tenorEndDate === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(raw.tenorEndDate)
        ? raw.tenorEndDate
        : '',
    dueDay: clampDay(raw.dueDay, 15),
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    status: rem <= 0 || raw.status === 'lunas' ? 'lunas' : 'aktif',
    paymentPriority,
    deferredReason:
      typeof raw.deferredReason === 'string' ? raw.deferredReason.slice(0, 200) : '',
  };
}

export function migrateUserSettings(
  raw: Partial<UserSettings> & Record<string, unknown>,
  ownerIdFallback = '',
): UserSettings {
  const paydayDay = clampDay(raw.paydayDay, 25);
  const additionalIncomeDay = clampDay(raw.additionalIncomeDay, paydayDay);
  const incomingVersion =
    typeof raw.schemaVersion === 'number' && Number.isFinite(raw.schemaVersion)
      ? Math.max(1, Math.round(raw.schemaVersion))
      : 1;

  return {
    ...raw,
    ownerId: typeof raw.ownerId === 'string' ? raw.ownerId : ownerIdFallback,
    monthlySalary: safeNonNeg(raw.monthlySalary, 0),
    additionalIncome: safeNonNeg(raw.additionalIncome, 0),
    additionalIncomeDay,
    livingExpenses: safeNonNeg(raw.livingExpenses, 0),
    emergencySavings: safeNonNeg(raw.emergencySavings, 0),
    extraMonthlyBudget: safeNonNeg(raw.extraMonthlyBudget, 0),
    strategy: raw.strategy === 'snowball' ? 'snowball' : 'avalanche',
    reminderLeadDays: ([0, 1, 3, 7, 14].includes(Number(raw.reminderLeadDays))
      ? Number(raw.reminderLeadDays)
      : 7) as UserSettings['reminderLeadDays'],
    remindersEnabled: typeof raw.remindersEnabled === 'boolean' ? raw.remindersEnabled : true,
    browserNotifyEnabled:
      typeof raw.browserNotifyEnabled === 'boolean' ? raw.browserNotifyEnabled : false,
    paydayDay,
    dailyReminderEnabled:
      typeof raw.dailyReminderEnabled === 'boolean' ? raw.dailyReminderEnabled : true,
    dailyReminderTime:
      typeof raw.dailyReminderTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.dailyReminderTime)
        ? raw.dailyReminderTime
        : '20:00',
    dailyBudgetTarget: safeNonNeg(raw.dailyBudgetTarget, 100_000),
    emergencyFundGoal: safeNonNeg(raw.emergencyFundGoal, 0),
    emergencyFundCurrent: safeNonNeg(raw.emergencyFundCurrent, 0),
    displayName: typeof raw.displayName === 'string' ? raw.displayName : '',
    age: Math.min(120, Math.max(0, Math.round(safeNonNeg(raw.age, 0)))),
    occupationStatus: raw.occupationStatus ?? 'karyawan',
    maritalStatus: raw.maritalStatus ?? 'lajang',
    primaryGoal: raw.primaryGoal ?? 'bebas_hutang_cepat',
    onboardingCompleted:
      typeof raw.onboardingCompleted === 'boolean' ? raw.onboardingCompleted : false,
    schemaVersion: Math.max(incomingVersion, CURRENT_SCHEMA_VERSION),
  };
}
