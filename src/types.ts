export type DebtCategory =
  | 'kpr'
  | 'kendaraan'
  | 'kartu_kredit'
  | 'paylater'
  | 'pinjaman'
  | 'lainnya';

export type DebtStatus = 'aktif' | 'lunas';

export type DebtPaymentPriority = 'utama' | 'ditunda';

export const CURRENT_SCHEMA_VERSION = 2;

export const PAYMENT_PRIORITY_LABELS: Record<DebtPaymentPriority, string> = {
  utama: 'Hutang Utama',
  ditunda: 'Ditunda Sementara',
};

export type PayoffStrategy = 'avalanche' | 'snowball';

export type InterestType = 'efektif' | 'flat';

export type ReminderLeadDays = 0 | 1 | 3 | 7 | 14;

export type WalletType = 'bank' | 'ewallet' | 'cash';

export type TransactionType = 'pemasukan' | 'pengeluaran' | 'transfer';

export type AppTab =
  | 'ringkasan'
  | 'dompet'
  | 'hutang'
  | 'simulasi'
  | 'strategi'
  | 'pengingat'
  | 'tips';

export const DEBT_CATEGORY_LABELS: Record<DebtCategory, string> = {
  kpr: 'KPR & Properti',
  kendaraan: 'Kendaraan',
  kartu_kredit: 'Kartu Kredit',
  paylater: 'PayLater',
  pinjaman: 'Pinjaman / KTA',
  lainnya: 'Lainnya',
};

export const WALLET_TYPE_LABELS: Record<WalletType, string> = {
  bank: 'Rekening Bank',
  ewallet: 'E-Wallet',
  cash: 'Uang Tunai',
};

export const TX_TYPE_LABELS: Record<TransactionType, string> = {
  pemasukan: 'Pemasukan',
  pengeluaran: 'Pengeluaran',
  transfer: 'Transfer',
};

export const STRATEGY_LABELS: Record<PayoffStrategy, string> = {
  avalanche: 'Avalanche (Bunga Tertinggi)',
  snowball: 'Snowball (Saldo Terkecil)',
};

export const INTEREST_TYPE_LABELS: Record<InterestType, string> = {
  efektif: 'Efektif (Menurun)',
  flat: 'Flat (Tetap dari Pokok Awal)',
};

export type OccupationStatus =
  | 'karyawan'
  | 'wirausaha'
  | 'freelance'
  | 'mahasiswa'
  | 'ibu_rumah_tangga'
  | 'lainnya';

export type MaritalStatus = 'lajang' | 'menikah' | 'menikah_anak';

export type PrimaryFinancialGoal =
  | 'bebas_hutang_cepat'
  | 'cicilan_ringan'
  | 'dana_darurat'
  | 'atur_arus_kas';

export const OCCUPATION_LABELS: Record<OccupationStatus, string> = {
  karyawan: 'Karyawan',
  wirausaha: 'Wirausaha',
  freelance: 'Freelancer',
  mahasiswa: 'Mahasiswa',
  ibu_rumah_tangga: 'Ibu / Ayah Rumah Tangga',
  lainnya: 'Lainnya',
};

export const MARITAL_LABELS: Record<MaritalStatus, string> = {
  lajang: 'Lajang',
  menikah: 'Menikah',
  menikah_anak: 'Menikah & Punya Anak',
};

export const GOAL_LABELS: Record<PrimaryFinancialGoal, string> = {
  bebas_hutang_cepat: 'Bebas hutang secepat mungkin',
  cicilan_ringan: 'Buat cicilan bulanan terasa ringan',
  dana_darurat: 'Seimbangkan lunas & dana darurat',
  atur_arus_kas: 'Rapikan arus kas & pengeluaran harian',
};

export const VALIDATION_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  periodPattern: /^\d{4}-\d{2}$/,
  datePattern: /^\d{4}-\d{2}-\d{2}$/,
  timePattern: /^([01]\d|2[0-3]):[0-5]\d$/,
  maxIdLength: 128,
  maxDebtNameLength: 80,
  maxDebtNotesLength: 300,
  maxPaymentNoteLength: 200,
  maxWalletNameLength: 60,
  maxWalletHintLength: 40,
  maxTxCategoryLength: 40,
  maxTxDescriptionLength: 160,
  maxTxRawInputLength: 240,
  maxPrincipal: 100_000_000_000,
  maxMonthlyPayment: 10_000_000_000,
  maxSalaryField: 10_000_000_000,
  maxInterestRate: 200,
  minDueDay: 1,
  maxDueDay: 31,
  allowedLeadDays: [0, 1, 3, 7, 14] as const,
} as const;

export interface DebtItem {
  id: string;
  ownerId: string;
  name: string;
  category: DebtCategory;
  principalOriginal: number;
  principalRemaining: number;
  monthlyPayment: number;
  annualInterestRate: number;
  interestType?: InterestType;
  adminFeeMonthly?: number;
  tenorMonths?: number;
  tenorStartDate?: string; // YYYY-MM-DD
  tenorEndDate?: string; // YYYY-MM-DD
  dueDay: number;
  notes: string;
  status: DebtStatus;
  paymentPriority?: DebtPaymentPriority;
  deferredReason?: string;
  createdAt?: string | number | null;
  updatedAt?: string | number | null;
}

export interface PaymentRecord {
  id: string;
  ownerId: string;
  debtId: string;
  debtName: string;
  periodKey: string; // YYYY-MM
  amountPaid: number;
  extraAmount: number;
  paidDate: string; // YYYY-MM-DD
  note: string;
  walletId?: string;
  linkedTxId?: string;
  createdAt?: string | number | null;
  updatedAt?: string | number | null;
}

export interface WalletItem {
  id: string;
  ownerId: string;
  name: string;
  type: WalletType;
  balance: number;
  accountHint: string;
  isDefault: boolean;
  annualYieldRate?: number; // % p.a. (mis. 3.5 untuk SeaBank)
  interestTaxRate?: number; // % pajak bunga tabungan (mis. 20)
  lastInterestDate?: string; // YYYY-MM-DD
  createdAt?: string | number | null;
  updatedAt?: string | number | null;
}

export interface TransactionRecord {
  id: string;
  ownerId: string;
  type: TransactionType;
  amount: number;
  category: string;
  walletId: string;
  walletName: string;
  targetWalletId: string;
  description: string;
  rawInput: string;
  txDate: string; // YYYY-MM-DD
  createdAt?: string | number | null;
  updatedAt?: string | number | null;
}

export interface UserSettings {
  ownerId: string;
  monthlySalary: number;
  additionalIncome: number;
  additionalIncomeDay?: number;
  livingExpenses: number;
  emergencySavings: number;
  extraMonthlyBudget: number;
  strategy: PayoffStrategy;
  reminderLeadDays: ReminderLeadDays;
  remindersEnabled: boolean;
  browserNotifyEnabled: boolean;
  paydayDay: number;
  dailyReminderEnabled: boolean;
  dailyReminderTime: string; // HH:MM
  dailyBudgetTarget: number;
  emergencyFundGoal?: number;
  emergencyFundCurrent?: number;
  displayName?: string;
  age?: number;
  occupationStatus?: OccupationStatus;
  maritalStatus?: MaritalStatus;
  primaryGoal?: PrimaryFinancialGoal;
  onboardingCompleted?: boolean;
  schemaVersion?: number;
  createdAt?: string | number | null;
  updatedAt?: string | number | null;
}

export interface SimulationPoint {
  monthIndex: number;
  periodKey: string;
  label: string;
  baselineBalance: number;
  acceleratedBalance: number;
  baselineInterestCum: number;
  acceleratedInterestCum: number;
}

export interface PayoffSummary {
  months: number;
  payoffDateLabel: string;
  payoffPeriodKey: string;
  totalInterest: number;
  totalPaid: number;
  capped: boolean;
  debtFreeOrder: { debtId: string; debtName: string; monthIndex: number; label: string }[];
  monthlySeries: {
    monthIndex: number;
    periodKey: string;
    label: string;
    totalBalance: number;
    interestPaid: number;
    principalPaid: number;
    totalPayment: number;
    cumulativeInterest: number;
  }[];
}

export interface ComparisonSimulation {
  baseline: PayoffSummary;
  accelerated: PayoffSummary;
  chartSeries: SimulationPoint[];
  monthsSaved: number;
  interestSaved: number;
  alternativeStrategySummary: PayoffSummary;
}

export type ReminderUrgency = 'terlambat' | 'hari_ini' | 'segera' | 'terjadwal' | 'dibayar_depan' | 'ditunda' | 'lunas';

export interface DebtReminder {
  debt: DebtItem;
  periodKey: string;
  dueDateStr: string; // YYYY-MM-DD
  dueDateFormatted: string;
  daysUntilDue: number;
  urgency: ReminderUrgency;
  isPaidThisMonth: boolean;
  paymentThisMonth?: PaymentRecord;
}

export type TipCategory = 'prioritas' | 'strategi' | 'arus_kas' | 'kebiasaan';

export interface FinancialTip {
  id: string;
  category: TipCategory;
  title: string;
  summary: string;
  actionLabel: string;
  targetTab?: AppTab;
  impactNote: string;
}

export interface ParsedChatTransaction {
  valid: boolean;
  type: TransactionType;
  amount: number;
  category: string;
  walletId: string;
  walletName: string;
  targetWalletId: string;
  targetWalletName: string;
  description: string;
  confidence: 'tinggi' | 'sedang' | 'rendah';
  txDate: string;
  rawInput: string;
  reason?: string;
}

export interface DailyBudgetPlan {
  totalIncome: number;
  fixedCommitments: number;
  monthlyFlexiblePool: number;
  recommendedDailyBudget: number;
  weekdayBudget: number;
  weekendBudget: number;
  remainingDaysInMonth: number;
  healthStatus: 'sehat' | 'ketat' | 'terjepit';
  allocations: {
    label: string;
    dailyAmount: number;
    monthlyAmount: number;
    percent: number;
  }[];
}

export interface MilestoneItem {
  id: string;
  kind: 'progress' | 'debt' | 'bebas';
  title: string;
  subtitle: string;
  targetDateLabel: string;
  monthsFromNow: number;
  freedMonthly?: number;
  reached: boolean;
}

export interface PaymentWeekBucket {
  weekNumber: 1 | 2 | 3 | 4;
  label: string;
  dayRange: string;
  isPaydayWeek: boolean;
  debts: DebtItem[];
  subtotal: number;
}

export interface AntiSqueezePlan {
  safetyStatus: 'aman' | 'waspada' | 'terjepit';
  totalLiquidBalance: number;
  unpaidBillsThisMonth: number;
  liquidityGap: number;
  monthlySurplusAfterDebt: number;
  safeMaxExtraPayment: number;
  minimumHealthyLivingFloor: number;
  dtiRatio: number;
  weeks: PaymentWeekBucket[];
  recommendations: {
    title: string;
    detail: string;
  }[];
}
