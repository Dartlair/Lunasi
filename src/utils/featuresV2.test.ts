import assert from 'node:assert/strict';
import test from 'node:test';
import { CURRENT_SCHEMA_VERSION, DebtItem, UserSettings } from '../types';
import { buildDebtReminders, simulatePayoff } from './debtMath';
import { migrateDebt, migrateUserSettings } from './schemaMigration';
import {
  buildPaymentPlanCsv,
  buildPaymentPlanHtmlDocument,
  buildPaymentPlanReportData,
} from './paymentPlanReport';

const baseSettings: UserSettings = {
  ownerId: 'u1',
  monthlySalary: 10_000_000,
  additionalIncome: 2_000_000,
  additionalIncomeDay: 12,
  livingExpenses: 4_500_000,
  emergencySavings: 500_000,
  extraMonthlyBudget: 1_000_000,
  strategy: 'avalanche',
  reminderLeadDays: 7,
  remindersEnabled: true,
  browserNotifyEnabled: false,
  paydayDay: 25,
  dailyReminderEnabled: true,
  dailyReminderTime: '20:00',
  dailyBudgetTarget: 150_000,
  emergencyFundGoal: 27_000_000,
  emergencyFundCurrent: 5_000_000,
  displayName: 'Budi',
  age: 30,
  occupationStatus: 'karyawan',
  maritalStatus: 'menikah',
  primaryGoal: 'bebas_hutang_cepat',
  onboardingCompleted: true,
  schemaVersion: CURRENT_SCHEMA_VERSION,
};

function makeDebt(overrides: Partial<DebtItem>): DebtItem {
  return {
    id: 'd1',
    ownerId: 'u1',
    name: 'Pinjaman Utama',
    category: 'pinjaman',
    principalOriginal: 10_000_000,
    principalRemaining: 4_000_000,
    monthlyPayment: 1_000_000,
    annualInterestRate: 12,
    interestType: 'efektif',
    adminFeeMonthly: 0,
    tenorMonths: 10,
    dueDay: 15,
    notes: '',
    status: 'aktif',
    paymentPriority: 'utama',
    deferredReason: '',
    ...overrides,
  };
}

test('migrateDebt and migrateUserSettings preserve unknown fields and upgrade legacy v1 safely', () => {
  const legacyDebt = {
    id: 'legacy-1',
    ownerId: 'u1',
    name: 'KTA Lama',
    category: 'pinjaman',
    principalOriginal: 5_000_000,
    principalRemaining: 2_500_000,
    monthlyPayment: 500_000,
    annualInterestRate: 10,
    dueDay: 20,
    notes: 'lama',
    status: 'aktif',
    futureCustomFlag: 'keep-me',
  } as Partial<DebtItem> & Record<string, unknown>;

  const migratedDebt = migrateDebt(legacyDebt, 'fallback');
  assert.equal(migratedDebt.paymentPriority, 'utama');
  assert.equal(migratedDebt.deferredReason, '');
  assert.equal((migratedDebt as unknown as Record<string, unknown>).futureCustomFlag, 'keep-me');
  assert.equal(migratedDebt.interestType, 'efektif');

  const legacySettings = {
    ownerId: 'u1',
    monthlySalary: 8_000_000,
    paydayDay: 28,
    futurePreference: 42,
  } as Partial<UserSettings> & Record<string, unknown>;

  const migratedSettings = migrateUserSettings(legacySettings, 'fallback');
  assert.equal(migratedSettings.additionalIncomeDay, 28);
  assert.equal(migratedSettings.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal((migratedSettings as unknown as Record<string, unknown>).futurePreference, 42);
  // Idempotency
  const remigrated = migrateUserSettings(
    migratedSettings as unknown as Record<string, unknown>,
    'fallback',
  );
  assert.equal(remigrated.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(remigrated.additionalIncomeDay, 28);
});

test('simulatePayoff pauses deferred debts until primary debts reach zero', () => {
  const primary = makeDebt({
    id: 'p1',
    name: 'Kartu Kredit',
    principalOriginal: 2_000_000,
    principalRemaining: 2_000_000,
    monthlyPayment: 1_000_000,
    annualInterestRate: 0,
    paymentPriority: 'utama',
  });
  const deferred = makeDebt({
    id: 'def1',
    name: 'Hutang Keluarga',
    principalOriginal: 3_000_000,
    principalRemaining: 3_000_000,
    monthlyPayment: 500_000,
    annualInterestRate: 0,
    paymentPriority: 'ditunda',
  });

  const summary = simulatePayoff({
    debts: [primary, deferred],
    extraMonthlyPayment: 0,
    strategy: 'avalanche',
    startDate: new Date('2026-01-01T00:00:00'),
  });

  // Primary (2jt / 1jt) finishes at month 2. During months 1 & 2 deferred must not be paid early.
  assert.equal(summary.monthlySeries[1].totalBalance, 4_000_000);
  assert.equal(summary.monthlySeries[2].totalBalance, 3_000_000);
  // Order: primary first, then deferred
  assert.equal(summary.debtFreeOrder[0].debtId, 'p1');
  assert.equal(summary.debtFreeOrder[1].debtId, 'def1');
  assert.ok(summary.debtFreeOrder[1].monthIndex > summary.debtFreeOrder[0].monthIndex);
});

test('buildDebtReminders assigns calm ditunda urgency while primary debt is active', () => {
  const primary = makeDebt({ id: 'p1', dueDay: 2, paymentPriority: 'utama' });
  const deferred = makeDebt({ id: 'def1', dueDay: 1, paymentPriority: 'ditunda' });
  const today = new Date('2026-05-10T00:00:00');

  const withPrimary = buildDebtReminders([primary, deferred], [], '2026-05', 7, today);
  const defWithPrimary = withPrimary.find((r) => r.debt.id === 'def1');
  assert.equal(defWithPrimary?.urgency, 'ditunda');

  const onlyDeferred = buildDebtReminders(
    [{ ...primary, status: 'lunas', principalRemaining: 0 }, deferred],
    [],
    '2026-05',
    7,
    today,
  );
  const defAlone = onlyDeferred.find((r) => r.debt.id === 'def1');
  assert.equal(defAlone?.urgency, 'terlambat');
});

test('paymentPlanReport escapes HTML XSS payloads and neutralizes CSV formulas', () => {
  const maliciousDebt = makeDebt({
    id: 'x1',
    name: '=SUM(A1:A5)<script>alert(1)</script>',
    deferredReason: '"><img src=x onerror=alert(2)>',
    paymentPriority: 'ditunda',
  });
  const report = buildPaymentPlanReportData({
    debts: [maliciousDebt],
    settings: { ...baseSettings, displayName: '<b>Budi</b>' },
    selectedDebtId: 'all',
    includeProfile: true,
    customNote: '<script>evil()</script>',
    generatedDate: new Date('2026-05-01T00:00:00'),
  });

  const html = buildPaymentPlanHtmlDocument(report);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(!html.includes('<img src=x onerror=alert(2)>'));
  assert.ok(!html.includes('<b>Budi</b>'));
  assert.ok(!html.includes('<script>evil()</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

  const csv = buildPaymentPlanCsv(report);
  assert.ok(csv.includes('"Bulan Ke"'));
  assert.ok(!csv.includes('"=SUM'));
});

test('paymentPlanReport hides applicant identity when includeProfile is false', () => {
  const report = buildPaymentPlanReportData({
    debts: [makeDebt({ id: 'd1' })],
    settings: baseSettings,
    selectedDebtId: 'd1',
    includeProfile: false,
    generatedDate: new Date('2026-05-01T00:00:00'),
  });
  assert.equal(report.applicantName, 'Pemohon');
  assert.equal(report.applicantMeta, '');
  assert.equal(report.scopeLabel, 'Pinjaman Utama');
});

test('paymentPlanReport neutralizes leading-whitespace formula payloads in CSV', () => {
  const report = buildPaymentPlanReportData({
    debts: [makeDebt({ id: 'w1', name: '  =HYPERLINK("https://example.com","x")' })],
    settings: baseSettings,
    selectedDebtId: 'all',
    generatedDate: new Date('2026-05-01T00:00:00'),
  });
  const csv = buildPaymentPlanCsv(report);
  assert.ok(!csv.includes('"  =HYPERLINK'));
});

test('pinLock uses PBKDF2 and enforces escalating cooldown after repeated failures', async () => {
  const {
    generateSaltHex,
    getPinLockoutRemainingSeconds,
    hashPinWithSalt,
    recordFailedPinAttempt,
  } = await import('./pinLock');
  type Cfg = import('./pinLock').StoredPinConfig;

  const salt = generateSaltHex();
  const h1 = await hashPinWithSalt('1234', salt);
  const h2 = await hashPinWithSalt('1234', salt);
  const h3 = await hashPinWithSalt('9999', salt);
  assert.equal(h1.length, 64);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);

  let cfg: Cfg = {
    enabled: true,
    saltHex: salt,
    hashHex: h1,
    algo: 'pbkdf2',
    idleMinutes: 10,
    failedAttempts: 0,
    lockedUntil: 0,
  };
  const t0 = 1_700_000_000_000;
  for (let i = 0; i < 4; i++) {
    cfg = recordFailedPinAttempt(cfg, t0);
    assert.equal(getPinLockoutRemainingSeconds(cfg, t0), 0);
  }
  cfg = recordFailedPinAttempt(cfg, t0); // 5th attempt -> 30s cooldown
  assert.equal(getPinLockoutRemainingSeconds(cfg, t0), 30);

  for (let i = 0; i < 3; i++) {
    cfg = recordFailedPinAttempt(cfg, t0); // 8th attempt -> 60s cooldown
  }
  assert.equal(getPinLockoutRemainingSeconds(cfg, t0), 60);
});
