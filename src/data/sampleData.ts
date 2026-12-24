import { DebtItem, PaymentRecord, TransactionRecord, UserSettings, WalletItem } from '../types';

export const DEFAULT_SETTINGS: UserSettings = {
  ownerId: 'local-preview',
  monthlySalary: 14500000,
  additionalIncome: 1500000,
  additionalIncomeDay: 10,
  livingExpenses: 4200000,
  emergencySavings: 1200000,
  extraMonthlyBudget: 1500000,
  strategy: 'avalanche',
  reminderLeadDays: 7,
  remindersEnabled: true,
  browserNotifyEnabled: false,
  paydayDay: 25,
  dailyReminderEnabled: true,
  dailyReminderTime: '20:00',
  dailyBudgetTarget: 120000,
  emergencyFundGoal: 25200000,
  emergencyFundCurrent: 8450000,
  displayName: 'Budi',
  age: 29,
  occupationStatus: 'karyawan',
  maritalStatus: 'menikah',
  primaryGoal: 'bebas_hutang_cepat',
  onboardingCompleted: true,
  schemaVersion: 2,
};

export function buildSampleWallets(ownerId = 'local-preview'): WalletItem[] {
  return [
    {
      id: 'sample_bank_bca',
      ownerId,
      name: 'BCA Utama',
      type: 'bank',
      balance: 8450000,
      accountHint: 'Rekening gaji',
      isDefault: true,
    },
    {
      id: 'sample_bank_seabank',
      ownerId,
      name: 'SeaBank',
      type: 'bank',
      balance: 12000000,
      accountHint: 'Tabungan bunga harian',
      isDefault: false,
      annualYieldRate: 3.5,
      interestTaxRate: 20,
      lastInterestDate: (() => {
        const dt = new Date();
        dt.setDate(dt.getDate() - 1);
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      })(),
    },
    {
      id: 'sample_ewallet_gopay',
      ownerId,
      name: 'GoPay',
      type: 'ewallet',
      balance: 1125000,
      accountHint: 'QRIS & harian',
      isDefault: false,
    },
    {
      id: 'sample_cash_dompet',
      ownerId,
      name: 'Dompet Tunai',
      type: 'cash',
      balance: 650000,
      accountHint: 'Uang pegangan',
      isDefault: false,
    },
  ];
}

export function buildSampleTransactions(
  ownerId = 'local-preview',
  referenceDate = new Date(),
): TransactionRecord[] {
  const y = referenceDate.getFullYear();
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const d = String(referenceDate.getDate()).padStart(2, '0');
  const today = `${y}-${m}-${d}`;
  const yesterdayDate = new Date(referenceDate);
  yesterdayDate.setDate(referenceDate.getDate() - 1);
  const yesterday = `${yesterdayDate.getFullYear()}-${String(yesterdayDate.getMonth() + 1).padStart(2, '0')}-${String(yesterdayDate.getDate()).padStart(2, '0')}`;

  return [
    {
      id: 'sample_tx_lunch',
      ownerId,
      type: 'pengeluaran',
      amount: 45000,
      category: 'Makanan',
      walletId: 'sample_ewallet_gopay',
      walletName: 'GoPay',
      targetWalletId: '',
      description: 'Makan siang nasi padang',
      rawInput: 'makan siang nasi padang 45rb pake gopay',
      txDate: today,
    },
    {
      id: 'sample_tx_coffee',
      ownerId,
      type: 'pengeluaran',
      amount: 22000,
      category: 'Makanan',
      walletId: 'sample_cash_dompet',
      walletName: 'Dompet Tunai',
      targetWalletId: '',
      description: 'Kopi susu pagi',
      rawInput: 'beli kopi susu 22ribu cash',
      txDate: yesterday,
    },
    {
      id: 'sample_tx_interest_seabank',
      ownerId,
      type: 'pemasukan',
      amount: 921,
      category: 'Bunga Harian',
      walletId: 'sample_bank_seabank',
      walletName: 'SeaBank',
      targetWalletId: '',
      description: 'Bunga harian SeaBank (3.5% p.a. · bersih pajak)',
      rawInput: 'bunga harian seabank 921',
      txDate: yesterday,
    },
    {
      id: 'sample_tx_freelance',
      ownerId,
      type: 'pemasukan',
      amount: 1500000,
      category: 'Bonus / Sampingan',
      walletId: 'sample_bank_bca',
      walletName: 'BCA Utama',
      targetWalletId: '',
      description: 'Pendapatan freelance desain',
      rawInput: 'dapat freelance desain 1,5 juta masuk bca',
      txDate: yesterday,
    },
  ];
}

export function buildSampleDebts(ownerId = 'local-preview'): DebtItem[] {
  return [
    {
      id: 'sample_cc_bca',
      ownerId,
      name: 'Kartu Kredit Utama',
      category: 'kartu_kredit',
      principalOriginal: 18000000,
      principalRemaining: 11400000,
      monthlyPayment: 1150000,
      annualInterestRate: 21,
      dueDay: 24,
      notes: 'Hentikan pemakaian baru agar saldo cepat turun.',
      status: 'aktif',
    },
    {
      id: 'sample_paylater',
      ownerId,
      name: 'PayLater Belanja',
      category: 'paylater',
      principalOriginal: 6500000,
      principalRemaining: 3200000,
      monthlyPayment: 650000,
      annualInterestRate: 28,
      dueDay: 20,
      notes: 'Prioritas tinggi karena bunga efektif besar.',
      status: 'aktif',
    },
    {
      id: 'sample_motor',
      ownerId,
      name: 'Cicilan Motor Matic',
      category: 'kendaraan',
      principalOriginal: 24000000,
      principalRemaining: 10800000,
      monthlyPayment: 950000,
      annualInterestRate: 11.5,
      tenorMonths: 24,
      tenorStartDate: '2025-12-28',
      tenorEndDate: '2027-12-28',
      dueDay: 28,
      notes: 'Sisa sekitar 12 bulan cicilan.',
      status: 'aktif',
    },
    {
      id: 'sample_koperasi',
      ownerId,
      name: 'Pinjaman Koperasi Kantor',
      category: 'pinjaman',
      principalOriginal: 30000000,
      principalRemaining: 16500000,
      monthlyPayment: 1300000,
      annualInterestRate: 9,
      tenorMonths: 24,
      tenorStartDate: '2025-11-05',
      tenorEndDate: '2027-11-05',
      dueDay: 5,
      notes: 'Potong gaji otomatis setiap awal bulan.',
      status: 'aktif',
    },
    {
      id: 'sample_kpr',
      ownerId,
      name: 'KPR Rumah Tinggal',
      category: 'kpr',
      principalOriginal: 185000000,
      principalRemaining: 142000000,
      monthlyPayment: 2350000,
      annualInterestRate: 7.5,
      dueDay: 10,
      notes: 'Tenor panjang dengan bunga floating rendah.',
      status: 'aktif',
    },
  ];
}

export function buildSamplePayments(
  ownerId = 'local-preview',
  referenceDate = new Date(),
): PaymentRecord[] {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const periodKey = `${year}-${month}`;
  const paidDate = `${year}-${month}-05`;

  return [
    {
      id: 'sample_pay_koperasi',
      ownerId,
      debtId: 'sample_koperasi',
      debtName: 'Pinjaman Koperasi Kantor',
      periodKey,
      amountPaid: 1300000,
      extraAmount: 0,
      paidDate,
      note: 'Autodebet gaji bulan ini',
    },
    {
      id: 'sample_pay_kpr',
      ownerId,
      debtId: 'sample_kpr',
      debtName: 'KPR Rumah Tinggal',
      periodKey,
      amountPaid: 2350000,
      extraAmount: 0,
      paidDate: `${year}-${month}-10`,
      note: 'Transfer virtual account bank',
    },
  ];
}
