import {
  CURRENT_SCHEMA_VERSION,
  DebtCategory,
  DebtItem,
  DebtPaymentPriority,
  InterestType,
  MaritalStatus,
  OccupationStatus,
  PaymentRecord,
  PayoffStrategy,
  PrimaryFinancialGoal,
  ReminderLeadDays,
  TransactionRecord,
  TransactionType,
  UserSettings,
  VALIDATION_LIMITS,
  WalletItem,
  WalletType,
} from '../types';

const VALID_CATEGORIES: DebtCategory[] = [
  'kpr',
  'kendaraan',
  'kartu_kredit',
  'paylater',
  'pinjaman',
  'lainnya',
];
const VALID_WALLET_TYPES: WalletType[] = ['bank', 'ewallet', 'cash'];
const VALID_TX_TYPES: TransactionType[] = ['pemasukan', 'pengeluaran', 'transfer'];
const VALID_STRATEGIES: PayoffStrategy[] = ['avalanche', 'snowball'];
const VALID_INTEREST_TYPES: InterestType[] = ['efektif', 'flat'];
const VALID_OCCUPATIONS: OccupationStatus[] = [
  'karyawan',
  'wirausaha',
  'freelance',
  'mahasiswa',
  'ibu_rumah_tangga',
  'lainnya',
];
const VALID_MARITAL: MaritalStatus[] = ['lajang', 'menikah', 'menikah_anak'];
const VALID_GOALS: PrimaryFinancialGoal[] = [
  'bebas_hutang_cepat',
  'cicilan_ringan',
  'dana_darurat',
  'atur_arus_kas',
];

function safeNum(val: unknown, min: number, max: number, fallback = min, int = false): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.min(max, Math.max(min, n));
  return int ? Math.round(clamped) : Math.round(clamped * 100) / 100;
}

function safeStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function safeId(val: unknown, prefix: string, idx: number): string {
  if (typeof val === 'string' && val.length > 0 && val.length <= 128 && VALIDATION_LIMITS.idPattern.test(val)) {
    return val;
  }
  return `${prefix}_imp_${idx}_${Date.now().toString(36)}`;
}

export interface NormalizedBackup {
  settings?: Partial<Omit<UserSettings, 'ownerId' | 'createdAt' | 'updatedAt'>>;
  debts: Omit<DebtItem, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  wallets: Omit<WalletItem, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  transactions: Omit<TransactionRecord, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  payments: Omit<PaymentRecord, 'ownerId' | 'createdAt' | 'updatedAt'>[];
}

export function validateAndNormalizeBackup(raw: unknown): {
  ok: true;
  data: NormalizedBackup;
} | {
  ok: false;
  error: string;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Format file JSON tidak valid. Pastikan file adalah ekspor resmi Lunasi.' };
  }
  const obj = raw as Record<string, unknown>;

  const rawDebts = Array.isArray(obj.debts) ? obj.debts.slice(0, 100) : [];
  const rawWallets = Array.isArray(obj.wallets) ? obj.wallets.slice(0, 50) : [];
  const rawTxs = Array.isArray(obj.transactions) ? obj.transactions.slice(0, 200) : [];
  const rawPayments = Array.isArray(obj.payments) ? obj.payments.slice(0, 200) : [];

  if (rawDebts.length === 0 && rawWallets.length === 0 && rawTxs.length === 0 && !obj.settings) {
    return { ok: false, error: 'File JSON tidak berisi data hutang, dompet, transaksi, atau pengaturan.' };
  }

  const debts: NormalizedBackup['debts'] = [];
  rawDebts.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const d = item as Record<string, unknown>;
    const name = safeStr(d.name, VALIDATION_LIMITS.maxDebtNameLength);
    if (!name) return;
    const rem = safeNum(d.principalRemaining, 0, VALIDATION_LIMITS.maxPrincipal, 0);
    const orig = Math.max(rem, safeNum(d.principalOriginal, 1, VALIDATION_LIMITS.maxPrincipal, Math.max(1, rem)));
    const category: DebtCategory = VALID_CATEGORIES.includes(d.category as DebtCategory)
      ? (d.category as DebtCategory)
      : 'lainnya';
    const interestType: InterestType = VALID_INTEREST_TYPES.includes(d.interestType as InterestType)
      ? (d.interestType as InterestType)
      : 'efektif';
    debts.push({
      id: safeId(d.id, 'debt', idx),
      name,
      category,
      principalOriginal: orig,
      principalRemaining: rem,
      monthlyPayment: safeNum(d.monthlyPayment, 1, VALIDATION_LIMITS.maxMonthlyPayment, 100_000),
      annualInterestRate: safeNum(d.annualInterestRate, 0, VALIDATION_LIMITS.maxInterestRate, 0),
      interestType,
      adminFeeMonthly: safeNum(d.adminFeeMonthly, 0, 50_000_000, 0),
      tenorMonths: safeNum(d.tenorMonths, 0, 600, 0, true),
      tenorStartDate:
        typeof d.tenorStartDate === 'string' && VALIDATION_LIMITS.datePattern.test(d.tenorStartDate.trim())
          ? d.tenorStartDate.trim()
          : '',
      tenorEndDate:
        typeof d.tenorEndDate === 'string' && VALIDATION_LIMITS.datePattern.test(d.tenorEndDate.trim())
          ? d.tenorEndDate.trim()
          : '',
      dueDay: safeNum(d.dueDay, 1, 31, 15, true),
      notes: safeStr(d.notes, VALIDATION_LIMITS.maxDebtNotesLength),
      status: rem <= 0 || d.status === 'lunas' ? 'lunas' : 'aktif',
      paymentPriority: (d.paymentPriority === 'ditunda' ? 'ditunda' : 'utama') as DebtPaymentPriority,
      deferredReason: safeStr(d.deferredReason, 200),
    });
  });

  const wallets: NormalizedBackup['wallets'] = [];
  const walletIds = new Set<string>();
  rawWallets.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const w = item as Record<string, unknown>;
    const name = safeStr(w.name, VALIDATION_LIMITS.maxWalletNameLength);
    if (!name) return;
    const id = safeId(w.id, 'wal', idx);
    walletIds.add(id);
    const type: WalletType = VALID_WALLET_TYPES.includes(w.type as WalletType)
      ? (w.type as WalletType)
      : 'bank';
    wallets.push({
      id,
      name,
      type,
      balance: safeNum(w.balance, 0, VALIDATION_LIMITS.maxPrincipal, 0),
      accountHint: safeStr(w.accountHint, VALIDATION_LIMITS.maxWalletHintLength),
      isDefault: Boolean(w.isDefault),
      annualYieldRate: safeNum(w.annualYieldRate, 0, 50, 0),
      interestTaxRate: safeNum(w.interestTaxRate, 0, 50, 20),
      lastInterestDate:
        typeof w.lastInterestDate === 'string' && VALIDATION_LIMITS.datePattern.test(w.lastInterestDate.trim())
          ? w.lastInterestDate.trim()
          : '',
    });
  });

  const transactions: NormalizedBackup['transactions'] = [];
  rawTxs.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const t = item as Record<string, unknown>;
    const walletId = safeStr(t.walletId, 128);
    if (!walletId || (walletIds.size > 0 && !walletIds.has(walletId))) return;
    const type: TransactionType = VALID_TX_TYPES.includes(t.type as TransactionType)
      ? (t.type as TransactionType)
      : 'pengeluaran';
    const rawDate = safeStr(t.txDate, 10);
    const txDate = VALIDATION_LIMITS.datePattern.test(rawDate)
      ? rawDate
      : new Date().toISOString().slice(0, 10);
    const targetWalletId =
      type === 'transfer' ? safeStr(t.targetWalletId, 128) : '';
    if (type === 'transfer' && (!targetWalletId || (walletIds.size > 0 && !walletIds.has(targetWalletId)))) {
      return;
    }
    const description = safeStr(t.description, VALIDATION_LIMITS.maxTxDescriptionLength) || 'Transaksi impor';
    transactions.push({
      id: safeId(t.id, 'tx', idx),
      type,
      amount: safeNum(t.amount, 1, VALIDATION_LIMITS.maxPrincipal, 1),
      category: safeStr(t.category, VALIDATION_LIMITS.maxTxCategoryLength) || 'Lainnya',
      walletId,
      walletName: safeStr(t.walletName, VALIDATION_LIMITS.maxWalletNameLength) || 'Dompet',
      targetWalletId,
      description,
      rawInput: safeStr(t.rawInput, VALIDATION_LIMITS.maxTxRawInputLength),
      txDate,
    });
  });

  const debtIds = new Set(debts.map((d) => d.id));
  const payments: NormalizedBackup['payments'] = [];
  rawPayments.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const p = item as Record<string, unknown>;
    const debtId = safeStr(p.debtId, 128);
    if (!debtId || (debtIds.size > 0 && !debtIds.has(debtId))) return;
    const rawPeriod = safeStr(p.periodKey, 7);
    const periodKey = VALIDATION_LIMITS.periodPattern.test(rawPeriod)
      ? rawPeriod
      : new Date().toISOString().slice(0, 7);
    const rawPaidDate = safeStr(p.paidDate, 10);
    const paidDate = VALIDATION_LIMITS.datePattern.test(rawPaidDate)
      ? rawPaidDate
      : new Date().toISOString().slice(0, 10);
    payments.push({
      id: safeId(p.id, 'pay', idx),
      debtId,
      debtName: safeStr(p.debtName, VALIDATION_LIMITS.maxDebtNameLength) || 'Hutang',
      periodKey,
      amountPaid: safeNum(p.amountPaid, 1, VALIDATION_LIMITS.maxPrincipal, 1),
      extraAmount: safeNum(p.extraAmount, 0, VALIDATION_LIMITS.maxPrincipal, 0),
      paidDate,
      note: safeStr(p.note, VALIDATION_LIMITS.maxPaymentNoteLength),
      walletId: safeStr(p.walletId, 128),
      linkedTxId: safeStr(p.linkedTxId, 128),
    });
  });

  let settings: NormalizedBackup['settings'] | undefined;
  if (obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)) {
    const s = obj.settings as Record<string, unknown>;
    const lead = Number(s.reminderLeadDays);
    const reminderLeadDays: ReminderLeadDays = (
      [0, 1, 3, 7, 14].includes(lead) ? lead : 7
    ) as ReminderLeadDays;
    const rawTime = safeStr(s.dailyReminderTime, 5, '20:00');
    settings = {
      monthlySalary: safeNum(s.monthlySalary, 0, VALIDATION_LIMITS.maxSalaryField, 0),
      additionalIncome: safeNum(s.additionalIncome, 0, VALIDATION_LIMITS.maxSalaryField, 0),
      additionalIncomeDay: safeNum(s.additionalIncomeDay, 1, 31, safeNum(s.paydayDay, 1, 31, 25, true), true),
      livingExpenses: safeNum(s.livingExpenses, 0, VALIDATION_LIMITS.maxSalaryField, 0),
      emergencySavings: safeNum(s.emergencySavings, 0, VALIDATION_LIMITS.maxSalaryField, 0),
      extraMonthlyBudget: safeNum(s.extraMonthlyBudget, 0, VALIDATION_LIMITS.maxSalaryField, 0),
      strategy: VALID_STRATEGIES.includes(s.strategy as PayoffStrategy)
        ? (s.strategy as PayoffStrategy)
        : 'avalanche',
      reminderLeadDays,
      remindersEnabled: typeof s.remindersEnabled === 'boolean' ? s.remindersEnabled : true,
      browserNotifyEnabled: typeof s.browserNotifyEnabled === 'boolean' ? s.browserNotifyEnabled : false,
      paydayDay: safeNum(s.paydayDay, 1, 31, 25, true),
      dailyReminderEnabled: typeof s.dailyReminderEnabled === 'boolean' ? s.dailyReminderEnabled : true,
      dailyReminderTime: VALIDATION_LIMITS.timePattern.test(rawTime) ? rawTime : '20:00',
      dailyBudgetTarget: safeNum(s.dailyBudgetTarget, 0, 1_000_000_000, 0),
      emergencyFundGoal: safeNum(s.emergencyFundGoal, 0, VALIDATION_LIMITS.maxPrincipal, 0),
      emergencyFundCurrent: safeNum(s.emergencyFundCurrent, 0, VALIDATION_LIMITS.maxPrincipal, 0),
      displayName: safeStr(s.displayName, 60),
      age: safeNum(s.age, 0, 120, 0, true),
      occupationStatus: VALID_OCCUPATIONS.includes(s.occupationStatus as OccupationStatus)
        ? (s.occupationStatus as OccupationStatus)
        : 'karyawan',
      maritalStatus: VALID_MARITAL.includes(s.maritalStatus as MaritalStatus)
        ? (s.maritalStatus as MaritalStatus)
        : 'lajang',
      primaryGoal: VALID_GOALS.includes(s.primaryGoal as PrimaryFinancialGoal)
        ? (s.primaryGoal as PrimaryFinancialGoal)
        : 'bebas_hutang_cepat',
      onboardingCompleted: typeof s.onboardingCompleted === 'boolean' ? s.onboardingCompleted : false,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    };
  }

  return {
    ok: true,
    data: { settings, debts, wallets, transactions, payments },
  };
}

/** Prevents spreadsheet formula injection when exporting user-entered strings to CSV. */
function escapeCsvCell(value: string | number | undefined | null): string {
  const str = String(value ?? '');
  const formulaSafe = /^[\s]*[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

export function buildTransactionsCsv(transactions: TransactionRecord[]): string {
  const header = ['Tanggal', 'Jenis', 'Kategori', 'Dompet', 'Deskripsi', 'Nominal (Rp)'].map(escapeCsvCell).join(',');
  const rows = transactions.map((t) =>
    [t.txDate, t.type, t.category, t.walletName, t.description, Math.round(t.amount)]
      .map(escapeCsvCell)
      .join(','),
  );
  return [header, ...rows].join('\r\n');
}

export function buildDebtsCsv(debts: DebtItem[]): string {
  const header = [
    'Nama Hutang',
    'Kategori',
    'Jenis Bunga',
    'Bunga/Tahun (%)',
    'Biaya Admin/Bln (Rp)',
    'Pokok Awal (Rp)',
    'Sisa Pokok (Rp)',
    'Cicilan/Bln (Rp)',
    'Jatuh Tempo (Tgl)',
    'Tenor (Bln)',
    'Mulai Tenor',
    'Selesai Tenor',
    'Prioritas',
    'Status',
    'Catatan',
    'Alasan Tunda',
  ]
    .map(escapeCsvCell)
    .join(',');
  const rows = debts.map((d) =>
    [
      d.name,
      d.category,
      d.interestType ?? 'efektif',
      d.annualInterestRate,
      Math.round(d.adminFeeMonthly ?? 0),
      Math.round(d.principalOriginal),
      Math.round(d.principalRemaining),
      Math.round(d.monthlyPayment),
      d.dueDay,
      d.tenorMonths ?? 0,
      d.tenorStartDate ?? '',
      d.tenorEndDate ?? '',
      d.paymentPriority === 'ditunda' ? 'ditunda' : 'utama',
      d.status,
      d.notes,
      d.deferredReason ?? '',
    ]
      .map(escapeCsvCell)
      .join(','),
  );
  return [header, ...rows].join('\r\n');
}
