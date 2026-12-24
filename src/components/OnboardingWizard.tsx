import { FormEvent, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  Flag,
  Moon,
  Plus,
  ReceiptText,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  UserRound,
  Wallet,
} from 'lucide-react';
import {
  CURRENT_SCHEMA_VERSION,
  DEBT_CATEGORY_LABELS,
  DebtCategory,
  DebtItem,
  DebtPaymentPriority,
  GOAL_LABELS,
  InterestType,
  MARITAL_LABELS,
  MaritalStatus,
  OCCUPATION_LABELS,
  OccupationStatus,
  PayoffStrategy,
  PrimaryFinancialGoal,
  ReminderLeadDays,
  UserSettings,
  WalletItem,
  WalletType,
} from '../types';
import {
  calculateTenorEndDate,
  calculateTenorMonthsBetween,
  comparePayoffStrategies,
  formatDurationID,
  formatIDR,
  formatIDRCompact,
  getTenorRangeLabel,
  isValidDateStr,
  parseDecimalRateInput,
  parseNumericInput,
  toAnnualInterestRate,
  toMonthlyInterestRate,
} from '../utils/debtMath';
import { calculateHealthyDailyBudget } from '../utils/planningMath';
import {
  calculateRecommendedEmergencyGoal,
  getAgeStageInsight,
  getRecommendedEmergencyFundMonths,
  getRecommendedStrategyForGoal,
  validateProfileStep,
} from '../utils/onboarding';
import { generateSafeId } from '../lib/firebase';
import { AutoCalcApplyPayload, LoanAutoCalcPanel } from './LoanAutoCalcPanel';
import { LOAN_PROVIDERS } from '../utils/loanCalculator';

export interface OnboardingResultPayload {
  settings: Omit<UserSettings, 'ownerId' | 'createdAt' | 'updatedAt'>;
  wallets: Omit<WalletItem, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  debts: Omit<DebtItem, 'ownerId' | 'createdAt' | 'updatedAt'>[];
  replaceCollections: boolean;
}

interface OnboardingWizardProps {
  initialSettings: UserSettings;
  initialWallets: WalletItem[];
  initialDebts: DebtItem[];
  suggestedName?: string;
  isDark: boolean;
  isRerun?: boolean;
  onToggleTheme: () => void;
  onComplete: (payload: OnboardingResultPayload) => Promise<void>;
  onCancel?: () => void;
  onLoadSampleAndSkip?: () => Promise<void>;
}

const TOTAL_FORM_STEPS = 6; // Steps 1..6; 0 = Welcome, 7 = Finish Summary

const STEP_META = [
  { label: 'Mulai', icon: ShieldCheck },
  { label: 'Profil', icon: UserRound },
  { label: 'Tujuan', icon: Flag },
  { label: 'Arus Kas', icon: Banknote },
  { label: 'Dompet', icon: Wallet },
  { label: 'Hutang', icon: ReceiptText },
  { label: 'Strategi', icon: Bell },
  { label: 'Selesai', icon: CheckCircle2 },
] as const;

const GOAL_OPTIONS: { id: PrimaryFinancialGoal; title: string; desc: string }[] = [
  {
    id: 'bebas_hutang_cepat',
    title: 'Bebas hutang secepat mungkin',
    desc: 'Fokus menghemat bunga dan memotong waktu lunas dengan metode Avalanche.',
  },
  {
    id: 'cicilan_ringan',
    title: 'Buat cicilan bulanan terasa ringan',
    desc: 'Tutup saldo terkecil lebih dulu (Snowball) agar beban tagihan cepat berkurang.',
  },
  {
    id: 'dana_darurat',
    title: 'Seimbangkan lunas & dana darurat',
    desc: 'Bangun bantalan kas aman sambil tetap mencicil hutang secara teratur.',
  },
  {
    id: 'atur_arus_kas',
    title: 'Rapikan arus kas & pengeluaran harian',
    desc: 'Pantau dompet dan pengeluaran harian lewat chat agar akhir bulan tidak terjepit.',
  },
];

export function OnboardingWizard({
  initialSettings,
  initialWallets,
  initialDebts,
  suggestedName = '',
  isDark,
  isRerun = false,
  onToggleTheme,
  onComplete,
  onCancel,
  onLoadSampleAndSkip,
}: OnboardingWizardProps) {
  const [step, setStep] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  // Step 1: Profile
  const [displayName, setDisplayName] = useState(
    initialSettings.displayName || suggestedName.split(' ')[0] || '',
  );
  const [ageInput, setAgeInput] = useState(
    initialSettings.age && initialSettings.age > 0 ? String(initialSettings.age) : '',
  );
  const [occupationStatus, setOccupationStatus] = useState<OccupationStatus>(
    initialSettings.occupationStatus ?? 'karyawan',
  );
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatus>(
    initialSettings.maritalStatus ?? 'lajang',
  );

  // Step 2: Goal
  const [primaryGoal, setPrimaryGoal] = useState<PrimaryFinancialGoal>(
    initialSettings.primaryGoal ?? 'bebas_hutang_cepat',
  );

  // Step 3: Cashflow & Emergency Fund
  const [salaryInput, setSalaryInput] = useState(
    initialSettings.monthlySalary > 0 ? String(Math.round(initialSettings.monthlySalary)) : '',
  );
  const [addIncomeInput, setAddIncomeInput] = useState(
    initialSettings.additionalIncome > 0 ? String(Math.round(initialSettings.additionalIncome)) : '0',
  );
  const [addIncomeDay, setAddIncomeDay] = useState(
    initialSettings.additionalIncomeDay ?? initialSettings.paydayDay ?? 25,
  );
  const [paydayDay, setPaydayDay] = useState(initialSettings.paydayDay || 25);
  const [livingInput, setLivingInput] = useState(
    initialSettings.livingExpenses > 0 ? String(Math.round(initialSettings.livingExpenses)) : '',
  );
  const [efMonthlyInput, setEfMonthlyInput] = useState(
    initialSettings.emergencySavings > 0 ? String(Math.round(initialSettings.emergencySavings)) : '0',
  );
  const [efCurrentInput, setEfCurrentInput] = useState(
    (initialSettings.emergencyFundCurrent ?? 0) > 0
      ? String(Math.round(initialSettings.emergencyFundCurrent ?? 0))
      : '0',
  );

  // Step 4: Wallets
  const [wallets, setWallets] = useState<Omit<WalletItem, 'ownerId' | 'createdAt' | 'updatedAt'>[]>(() => {
    if (initialWallets.length > 0) {
      return initialWallets.map((w) => ({
        id: w.id,
        name: w.name,
        type: w.type,
        balance: w.balance,
        accountHint: w.accountHint,
        isDefault: w.isDefault,
      }));
    }
    return [
      { id: generateSafeId('wal'), name: 'BCA Utama', type: 'bank', balance: 0, accountHint: 'Rekening gaji', isDefault: true },
      { id: generateSafeId('wal'), name: 'GoPay', type: 'ewallet', balance: 0, accountHint: 'QRIS & harian', isDefault: false },
      { id: generateSafeId('wal'), name: 'Dompet Tunai', type: 'cash', balance: 0, accountHint: 'Uang pegangan', isDefault: false },
    ];
  });
  const [newWalletName, setNewWalletName] = useState('');
  const [newWalletType, setNewWalletType] = useState<WalletType>('bank');
  const [newWalletBalance, setNewWalletBalance] = useState('');

  // Step 5: Debts
  const [debts, setDebts] = useState<Omit<DebtItem, 'ownerId' | 'createdAt' | 'updatedAt'>[]>(() =>
    initialDebts.map((d) => ({
      id: d.id,
      name: d.name,
      category: d.category,
      principalOriginal: d.principalOriginal,
      principalRemaining: d.principalRemaining,
      monthlyPayment: d.monthlyPayment,
      annualInterestRate: d.annualInterestRate,
      interestType: d.interestType ?? 'efektif',
      adminFeeMonthly: d.adminFeeMonthly ?? 0,
      tenorMonths: d.tenorMonths ?? 0,
      tenorStartDate: d.tenorStartDate ?? '',
      tenorEndDate: d.tenorEndDate ?? '',
      dueDay: d.dueDay,
      notes: d.notes,
      status: d.status,
      paymentPriority: d.paymentPriority ?? 'utama',
      deferredReason: d.deferredReason ?? '',
    })),
  );
  const [debtName, setDebtName] = useState('');
  const [debtCategory, setDebtCategory] = useState<DebtCategory>('pinjaman');
  const [debtOriginal, setDebtOriginal] = useState('');
  const [debtRemaining, setDebtRemaining] = useState('');
  const [debtMonthlyPay, setDebtMonthlyPay] = useState('');
  const [debtRateUnit, setDebtRateUnit] = useState<'tahunan' | 'bulanan'>('tahunan');
  const [debtRateInput, setDebtRateInput] = useState('0');
  const [debtInterestType, setDebtInterestType] = useState<InterestType>('efektif');
  const [debtAdminFee, setDebtAdminFee] = useState('0');
  const [debtTenorMonths, setDebtTenorMonths] = useState('');
  const [debtTenorStart, setDebtTenorStart] = useState('');
  const [debtTenorEnd, setDebtTenorEnd] = useState('');
  const [debtDueDay, setDebtDueDay] = useState('25');
  const [debtPriority, setDebtPriority] = useState<DebtPaymentPriority>('utama');

  // Step 6: Strategy & Reminders
  const [strategy, setStrategy] = useState<PayoffStrategy>(
    initialSettings.strategy ?? getRecommendedStrategyForGoal(primaryGoal),
  );
  const [extraBudgetInput, setExtraBudgetInput] = useState(
    initialSettings.extraMonthlyBudget > 0 ? String(Math.round(initialSettings.extraMonthlyBudget)) : '0',
  );
  const [reminderLeadDays, setReminderLeadDays] = useState<ReminderLeadDays>(
    initialSettings.reminderLeadDays ?? 7,
  );
  const [dailyReminderEnabled, setDailyReminderEnabled] = useState(
    initialSettings.dailyReminderEnabled ?? true,
  );
  const [dailyReminderTime, setDailyReminderTime] = useState(
    initialSettings.dailyReminderTime || '20:00',
  );

  // Derived numbers
  const ageNum = parseInt(ageInput, 10) || 0;
  const monthlySalary = parseNumericInput(salaryInput);
  const additionalIncome = parseNumericInput(addIncomeInput);
  const livingExpenses = parseNumericInput(livingInput);
  const emergencySavings = parseNumericInput(efMonthlyInput);
  const emergencyFundCurrent = parseNumericInput(efCurrentInput);
  const emergencyFundGoal = useMemo(
    () => calculateRecommendedEmergencyGoal(livingExpenses, maritalStatus),
    [livingExpenses, maritalStatus],
  );
  const extraMonthlyBudget = parseNumericInput(extraBudgetInput);

  const previewSettings: UserSettings = useMemo(
    () => ({
      ownerId: 'setup-preview',
      monthlySalary,
      additionalIncome,
      additionalIncomeDay: Math.min(31, Math.max(1, addIncomeDay)),
      livingExpenses,
      emergencySavings,
      extraMonthlyBudget,
      strategy,
      reminderLeadDays,
      remindersEnabled: true,
      browserNotifyEnabled: false,
      paydayDay: Math.min(31, Math.max(1, paydayDay)),
      dailyReminderEnabled,
      dailyReminderTime,
      dailyBudgetTarget: initialSettings.dailyBudgetTarget || 100_000,
      emergencyFundGoal,
      emergencyFundCurrent,
      displayName: displayName.trim(),
      age: ageNum,
      occupationStatus,
      maritalStatus,
      primaryGoal,
      onboardingCompleted: true,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    }),
    [
      monthlySalary,
      additionalIncome,
      addIncomeDay,
      livingExpenses,
      emergencySavings,
      extraMonthlyBudget,
      strategy,
      reminderLeadDays,
      paydayDay,
      dailyReminderEnabled,
      dailyReminderTime,
      initialSettings.dailyBudgetTarget,
      emergencyFundGoal,
      emergencyFundCurrent,
      displayName,
      ageNum,
      occupationStatus,
      maritalStatus,
      primaryGoal,
    ],
  );

  const debtItemsForCalc: DebtItem[] = useMemo(
    () => debts.map((d) => ({ ...d, ownerId: 'setup-preview' })),
    [debts],
  );

  const dailyBudgetPlan = useMemo(
    () => calculateHealthyDailyBudget(debtItemsForCalc, previewSettings),
    [debtItemsForCalc, previewSettings],
  );

  const payoffComparison = useMemo(
    () => comparePayoffStrategies(debtItemsForCalc, extraMonthlyBudget, strategy),
    [debtItemsForCalc, extraMonthlyBudget, strategy],
  );

  const totalDebtRemaining = debts.reduce((s, d) => s + d.principalRemaining, 0);
  const totalMinPayment = debts.reduce((s, d) => s + d.monthlyPayment, 0);
  const totalLiquidWallets = wallets.reduce((s, w) => s + w.balance, 0);
  const availableSurplus =
    monthlySalary + additionalIncome - livingExpenses - emergencySavings - totalMinPayment;
  const maxExtraSlider = Math.max(2_000_000, Math.ceil(Math.max(0, availableSurplus) / 500_000) * 500_000);

  const handleSelectGoal = (goal: PrimaryFinancialGoal) => {
    setPrimaryGoal(goal);
    setStrategy(getRecommendedStrategyForGoal(goal));
  };

  const handleAddWallet = (e: FormEvent) => {
    e.preventDefault();
    if (!newWalletName.trim()) return;
    setWallets((prev) => [
      ...prev,
      {
        id: generateSafeId('wal'),
        name: newWalletName.trim().slice(0, 60),
        type: newWalletType,
        balance: parseNumericInput(newWalletBalance),
        accountHint: '',
        isDefault: prev.length === 0,
      },
    ]);
    setNewWalletName('');
    setNewWalletBalance('');
  };

  const handleApplyDebtCalc = (payload: AutoCalcApplyPayload) => {
    const {
      result,
      suggestedNamePrefix,
      category: nextCat,
      interestType: nextType,
      monthlyRatePct,
      tenorMonths: nextTenor,
    } = payload;
    if (!result.valid) return;

    setDebtCategory(nextCat);
    setDebtOriginal(String(result.principalOriginal));
    setDebtRemaining(String(result.principalRemaining));
    setDebtMonthlyPay(String(result.monthlyPayment));
    setDebtRateUnit('bulanan');
    setDebtRateInput(String(Math.round(monthlyRatePct * 100) / 100).replace('.', ','));
    setDebtInterestType(nextType);
    setDebtAdminFee(String(result.monthlyServiceFeeRp));
    if (nextTenor > 0) {
      setDebtTenorMonths(String(nextTenor));
      setDebtTenorStart((curStart) => {
        if (curStart) {
          const end = calculateTenorEndDate(curStart, nextTenor);
          if (end) setDebtTenorEnd(end);
        }
        return curStart;
      });
    }
    if (suggestedNamePrefix) {
      const knownPrefixes = LOAN_PROVIDERS.map((p) => p.defaultNamePrefix).filter(Boolean);
      setDebtName((prev) => {
        const trimmed = prev.trim();
        if (!trimmed || knownPrefixes.includes(trimmed)) {
          return suggestedNamePrefix;
        }
        return prev;
      });
    }
    setErrorMsg('');
  };

  const handleAddDebt = (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const name = debtName.trim();
    const rem = parseNumericInput(debtRemaining);
    const orig = Math.max(rem, parseNumericInput(debtOriginal) || rem);
    const pay = parseNumericInput(debtMonthlyPay);
    const rateRaw = parseDecimalRateInput(debtRateInput);
    const due = Math.min(31, Math.max(1, parseInt(debtDueDay, 10) || 25));

    if (!name) {
      setErrorMsg('Isi nama hutang terlebih dahulu.');
      return;
    }
    if (rem <= 0) {
      setErrorMsg('Isi sisa pokok hutang lebih dari Rp 0.');
      return;
    }
    if (pay <= 0) {
      setErrorMsg('Isi cicilan per bulan lebih dari Rp 0.');
      return;
    }
    if (Number.isNaN(rateRaw) || rateRaw < 0) {
      setErrorMsg('Format bunga tidak valid.');
      return;
    }
    const cleanStart = debtTenorStart.trim();
    const cleanEnd = debtTenorEnd.trim();
    if (cleanStart && !isValidDateStr(cleanStart)) {
      setErrorMsg('Tanggal mulai tenor tidak valid.');
      return;
    }
    if (cleanEnd && !isValidDateStr(cleanEnd)) {
      setErrorMsg('Tanggal selesai tenor tidak valid.');
      return;
    }
    if (cleanStart && cleanEnd && cleanEnd < cleanStart) {
      setErrorMsg('Tanggal selesai tenor tidak boleh lebih awal dari tanggal mulai tenor.');
      return;
    }

    const parsedTenor = Math.min(600, Math.max(0, Math.round(parseNumericInput(debtTenorMonths))));
    const finalTenor =
      parsedTenor > 0
        ? parsedTenor
        : cleanStart && cleanEnd
        ? calculateTenorMonthsBetween(cleanStart, cleanEnd)
        : 0;

    const annualRate = Math.min(200, toAnnualInterestRate(rateRaw, debtRateUnit));

    setDebts((prev) => [
      ...prev,
      {
        id: generateSafeId('debt'),
        name: name.slice(0, 80),
        category: debtCategory,
        principalOriginal: orig,
        principalRemaining: rem,
        monthlyPayment: pay,
        annualInterestRate: annualRate,
        interestType: debtInterestType,
        adminFeeMonthly: parseNumericInput(debtAdminFee),
        tenorMonths: finalTenor,
        tenorStartDate: cleanStart,
        tenorEndDate: cleanEnd,
        dueDay: due,
        notes: '',
        status: 'aktif',
        paymentPriority: debtPriority,
        deferredReason: '',
      },
    ]);
    setDebtName('');
    setDebtOriginal('');
    setDebtRemaining('');
    setDebtMonthlyPay('');
    setDebtRateInput('0');
    setDebtAdminFee('0');
    setDebtTenorMonths('');
    setDebtTenorStart('');
    setDebtTenorEnd('');
    setDebtPriority('utama');
  };

  const handleNext = () => {
    setErrorMsg('');
    if (step === 1) {
      const check = validateProfileStep({
        displayName,
        age: ageNum,
        occupationStatus,
        maritalStatus,
      });
      if (check.valid === false) {
        setErrorMsg(check.error ?? 'Periksa kembali data profil Anda.');
        return;
      }
    }
    if (step === 3 && monthlySalary + additionalIncome <= 0) {
      setErrorMsg('Masukkan minimal gaji atau pendapatan tambahan bulanan (atau klik Lewati).');
      return;
    }
    if (step === 4 && wallets.length === 0) {
      setErrorMsg('Tambahkan minimal satu dompet agar pencatatan transaksi berjalan lancar.');
      return;
    }
    setStep((prev) => Math.min(7, prev + 1));
  };

  const handleBack = () => {
    setErrorMsg('');
    setStep((prev) => Math.max(0, prev - 1));
  };

  const handleFinish = async () => {
    if (saving) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const safeDailyTarget =
        dailyBudgetPlan.recommendedDailyBudget > 0
          ? dailyBudgetPlan.recommendedDailyBudget
          : initialSettings.dailyBudgetTarget || 100_000;

      const normalizedWallets = wallets.map((w, idx) => ({
        ...w,
        name: w.name.trim() || `Dompet ${idx + 1}`,
        isDefault: wallets.some((it) => it.isDefault) ? w.isDefault : idx === 0,
      }));

      await onComplete({
        settings: {
          monthlySalary,
          additionalIncome,
          additionalIncomeDay: Math.min(31, Math.max(1, addIncomeDay)),
          livingExpenses,
          emergencySavings,
          extraMonthlyBudget,
          strategy,
          reminderLeadDays,
          remindersEnabled: true,
          browserNotifyEnabled: false,
          paydayDay: Math.min(31, Math.max(1, paydayDay)),
          dailyReminderEnabled,
          dailyReminderTime,
          dailyBudgetTarget: safeDailyTarget,
          emergencyFundGoal,
          emergencyFundCurrent,
          displayName: displayName.trim(),
          age: Math.min(100, Math.max(0, ageNum)),
          occupationStatus,
          maritalStatus,
          primaryGoal,
          onboardingCompleted: true,
          schemaVersion: CURRENT_SCHEMA_VERSION,
        },
        wallets: normalizedWallets,
        debts,
        replaceCollections: true,
      });
    } catch {
      setErrorMsg('Gagal menyimpan hasil pengaturan awal. Silakan coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const WalletIcon = ({ type }: { type: WalletType }) => {
    if (type === 'bank') return <Building2 className="w-4 h-4 text-[#0F5132]" />;
    if (type === 'ewallet') return <Smartphone className="w-4 h-4 text-[#0F5132]" />;
    return <Banknote className="w-4 h-4 text-[#0F5132]" />;
  };

  const progressRatio = step === 0 ? 0 : step >= 7 ? 100 : Math.round((step / TOTAL_FORM_STEPS) * 100);

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#111C18] flex flex-col">
      {/* Clean Setup Header */}
      <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur-sm border-b border-[#E0E6E3] px-4 sm:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
            <rect width="24" height="24" rx="7" fill={isDark ? '#16794B' : '#0F5132'} />
            <path
              d="M7 15.5L10.5 12L13 14.5L17.5 9"
              stroke="#FFFFFF"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="text-lg font-bold tracking-tight text-[#0F5132]">Lunasi</span>
          <span className="hidden sm:inline text-xs text-[#73847C] border-l border-[#E0E6E3] pl-2.5">
            {isRerun ? 'Perbarui Profil & Setup' : 'Pengaturan Awal'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            className="p-2 text-[#52635B] hover:text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg transition-colors"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-3 py-1.5 text-xs font-medium text-[#52635B] hover:text-[#111C18] hover:bg-[#EEF2F0] rounded-lg"
            >
              Tutup
            </button>
          )}
        </div>
      </header>

      {/* Progress Bar Strip */}
      {step > 0 && step < 7 && (
        <div className="bg-white border-b border-[#EEF2F0] px-4 sm:px-8 py-3">
          <div className="max-w-2xl mx-auto space-y-2">
            <div className="flex items-center justify-between text-xs text-[#52635B]">
              <span className="font-medium text-[#111C18]">
                Langkah {step} dari {TOTAL_FORM_STEPS} · {STEP_META[step].label}
              </span>
              <span className="font-mono tabular-nums">{progressRatio}%</span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {Array.from({ length: TOTAL_FORM_STEPS }, (_, idx) => (
                <div
                  key={idx}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    idx + 1 <= step ? 'bg-[#0F5132]' : 'bg-[#E0E6E3]'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Centered Setup Stage */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-2xl bg-white border border-[#E0E6E3] rounded-2xl p-6 sm:p-10 space-y-6">
          {errorMsg && (
            <div role="alert" className="px-4 py-3 text-xs font-medium text-[#991B1B] bg-[#FEE2E2] rounded-xl">
              {errorMsg}
            </div>
          )}

          {/* STEP 0: Welcome (like turning on a new phone) */}
          {step === 0 && (
            <div className="space-y-7 text-center py-2">
              <div className="w-16 h-16 rounded-2xl bg-[#E6F2EC] text-[#0F5132] flex items-center justify-center mx-auto">
                <ShieldCheck className="w-8 h-8" />
              </div>

              <div className="space-y-2.5 max-w-lg mx-auto">
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#111C18]">
                  Halo{displayName ? `, ${displayName}` : ''}!
                </h1>
                <p className="text-sm sm:text-base text-[#52635B] leading-relaxed">
                  Mari siapkan ruang keuangan pribadi Anda seperti menyalakan perangkat baru. Hanya butuh sekitar 2 menit untuk memetakan profil, dompet, cicilan, dan strategi pelunasan yang nyaman.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-left max-w-lg mx-auto pt-1">
                {STEP_META.slice(1, 7).map((item, i) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="bg-[#F6F8F7] rounded-xl p-3 flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-lg bg-[#E6F2EC] text-[#0F5132] flex items-center justify-center shrink-0">
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[10px] font-mono text-[#73847C]">0{i + 1}</p>
                        <p className="text-xs font-semibold text-[#111C18] truncate">{item.label}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center justify-center gap-2 px-7 py-3 text-sm font-semibold text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-xl transition-colors"
                >
                  <span>Mulai Pengaturan</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                {onLoadSampleAndSkip && (
                  <button
                    type="button"
                    onClick={onLoadSampleAndSkip}
                    className="px-5 py-3 text-xs font-medium text-[#52635B] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-xl transition-colors"
                  >
                    Pakai Data Contoh Dulu
                  </button>
                )}
              </div>
            </div>
          )}

          {/* STEP 1: User Profile */}
          {step === 1 && (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#0F5132]">
                  Profil Pengguna
                </p>
                <h1 className="text-2xl font-bold tracking-tight text-[#111C18]">
                  Kenalkan diri Anda secara singkat
                </h1>
                <p className="text-sm text-[#52635B]">
                  Data ini membantu menyesuaikan rekomendasi dana darurat dan ritme pelunasan yang realistis.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="ob-name" className="block text-sm font-medium text-[#111C18] mb-1.5">
                    Nama Panggilan
                  </label>
                  <input
                    id="ob-name"
                    type="text"
                    maxLength={60}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Contoh: Budi, Rina"
                    className="w-full px-4 py-2.5 text-sm border border-[#D4DCD8] rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
                  />
                </div>
                <div>
                  <label htmlFor="ob-age" className="block text-sm font-medium text-[#111C18] mb-1.5">
                    Usia (tahun)
                  </label>
                  <input
                    id="ob-age"
                    type="number"
                    min={15}
                    max={100}
                    inputMode="numeric"
                    value={ageInput}
                    onChange={(e) => setAgeInput(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
                    placeholder="28"
                    className="w-full px-4 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
                  />
                </div>
              </div>

              <p className="text-xs text-[#0F5132] bg-[#E6F2EC] rounded-xl px-4 py-3 leading-relaxed">
                {getAgeStageInsight(ageNum)}
              </p>

              <div className="space-y-2.5">
                <p className="text-sm font-medium text-[#111C18]">Status Pekerjaan</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(Object.keys(OCCUPATION_LABELS) as OccupationStatus[]).map((occ) => (
                    <button
                      key={occ}
                      type="button"
                      onClick={() => setOccupationStatus(occ)}
                      className={`px-3 py-2.5 text-xs font-medium rounded-xl border transition-colors text-left ${
                        occupationStatus === occ
                          ? 'bg-[#E6F2EC] border-[#0F5132] text-[#0F5132]'
                          : 'bg-[#F9FBFA] border-[#E0E6E3] text-[#52635B] hover:border-[#0F5132]/40'
                      }`}
                    >
                      {OCCUPATION_LABELS[occ]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-sm font-medium text-[#111C18]">Status Keluarga</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(Object.keys(MARITAL_LABELS) as MaritalStatus[]).map((ms) => (
                    <button
                      key={ms}
                      type="button"
                      onClick={() => setMaritalStatus(ms)}
                      className={`px-3.5 py-2.5 text-xs font-medium rounded-xl border transition-colors text-left ${
                        maritalStatus === ms
                          ? 'bg-[#E6F2EC] border-[#0F5132] text-[#0F5132]'
                          : 'bg-[#F9FBFA] border-[#E0E6E3] text-[#52635B] hover:border-[#0F5132]/40'
                      }`}
                    >
                      <span>{MARITAL_LABELS[ms]}</span>
                      <span className="block text-[10px] opacity-75 mt-0.5">
                        Ideal {getRecommendedEmergencyFundMonths(ms)}× biaya pokok
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Primary Goal */}
          {step === 2 && (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#0F5132]">
                  Fokus Utama
                </p>
                <h1 className="text-2xl font-bold tracking-tight text-[#111C18]">
                  Apa prioritas keuangan terbesar Anda sekarang?
                </h1>
                <p className="text-sm text-[#52635B]">
                  Pilihan ini menentukan rekomendasi metode pelunasan awal yang paling cocok.
                </p>
              </div>

              <div className="space-y-3">
                {GOAL_OPTIONS.map((g) => {
                  const selected = primaryGoal === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => handleSelectGoal(g.id)}
                      className={`w-full text-left p-4 rounded-xl border transition-colors flex items-start justify-between gap-4 ${
                        selected
                          ? 'bg-[#E6F2EC] border-[#0F5132]'
                          : 'bg-[#F9FBFA] border-[#E0E6E3] hover:border-[#0F5132]/40'
                      }`}
                    >
                      <div>
                        <p className={`text-sm font-semibold ${selected ? 'text-[#0F5132]' : 'text-[#111C18]'}`}>
                          {g.title}
                        </p>
                        <p className="text-xs text-[#52635B] mt-1 leading-relaxed">{g.desc}</p>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                          selected
                            ? 'bg-[#0F5132] border-[#0F5132] text-white'
                            : 'border-[#C4CEC9] bg-white'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 3: Cashflow & Emergency Fund */}
          {step === 3 && (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#0F5132]">
                  Arus Kas Bulanan
                </p>
                <h1 className="text-2xl font-bold tracking-tight text-[#111C18]">
                  Atur gaji, tanggal gajian & kebutuhan pokok
                </h1>
                <p className="text-sm text-[#52635B]">
                  Angka ini dipakai untuk menghitung batas budget hidup harian yang sehat dan strategi anti-terjepit.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ob-salary" className="block text-xs font-medium text-[#111C18] mb-1.5">
                    Gaji Bersih / Bulan (Rp)
                  </label>
                  <input
                    id="ob-salary"
                    type="text"
                    inputMode="numeric"
                    value={salaryInput}
                    onChange={(e) => setSalaryInput(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="10000000"
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-xl bg-white"
                  />
                  <p className="text-[11px] text-[#73847C] font-mono mt-1">{formatIDR(monthlySalary)}</p>
                </div>

                <div>
                  <label htmlFor="ob-add-inc" className="block text-xs font-medium text-[#111C18] mb-1.5">
                    Pendapatan Tambahan (opsional)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="ob-add-inc"
                      type="text"
                      inputMode="numeric"
                      value={addIncomeInput}
                      onChange={(e) => setAddIncomeInput(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder="0"
                      className="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-xl bg-white"
                    />
                    <input
                      id="ob-add-inc-day"
                      type="number"
                      min={1}
                      max={31}
                      aria-label="Tanggal terima penghasilan tambahan"
                      title="Tanggal diterima (1–31)"
                      value={addIncomeDay}
                      onChange={(e) => setAddIncomeDay(Math.min(31, Math.max(1, Number(e.target.value) || 1)))}
                      className="w-16 px-2 py-2.5 text-sm font-mono tabular-nums text-center border border-[#D4DCD8] rounded-xl bg-white"
                    />
                  </div>
                  <p className="text-[11px] text-[#73847C] font-mono mt-1">
                    {formatIDR(additionalIncome)} · tgl {addIncomeDay}
                  </p>
                </div>

                <div>
                  <label htmlFor="ob-living" className="block text-xs font-medium text-[#111C18] mb-1.5">
                    Pengeluaran Pokok / Bulan (Rp)
                  </label>
                  <input
                    id="ob-living"
                    type="text"
                    inputMode="numeric"
                    value={livingInput}
                    onChange={(e) => setLivingInput(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="4000000"
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-xl bg-white"
                  />
                  <p className="text-[11px] text-[#73847C] font-mono mt-1">
                    {formatIDR(livingExpenses)} · Makan, kost, listrik, transport
                  </p>
                </div>

                <div>
                  <label htmlFor="ob-payday" className="block text-xs font-medium text-[#111C18] mb-1.5">
                    Tanggal Gajian (1–31)
                  </label>
                  <input
                    id="ob-payday"
                    type="number"
                    min={1}
                    max={31}
                    value={paydayDay}
                    onChange={(e) => setPaydayDay(Math.min(31, Math.max(1, Number(e.target.value) || 1)))}
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-xl bg-white"
                  />
                  <p className="text-[11px] text-[#73847C] mt-1">Untuk penjadwalan minggu aman</p>
                </div>

                <div>
                  <label htmlFor="ob-ef-monthly" className="block text-xs font-medium text-[#111C18] mb-1.5">
                    Tabungan Dana Darurat / Bln (Rp)
                  </label>
                  <input
                    id="ob-ef-monthly"
                    type="text"
                    inputMode="numeric"
                    value={efMonthlyInput}
                    onChange={(e) => setEfMonthlyInput(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="500000"
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-xl bg-white"
                  />
                </div>

                <div>
                  <label htmlFor="ob-ef-now" className="block text-xs font-medium text-[#111C18] mb-1.5">
                    Saldo Dana Darurat Saat Ini (Rp)
                  </label>
                  <input
                    id="ob-ef-now"
                    type="text"
                    inputMode="numeric"
                    value={efCurrentInput}
                    onChange={(e) => setEfCurrentInput(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="0"
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-xl bg-white"
                  />
                </div>
              </div>

              {emergencyFundGoal > 0 && (
                <div className="bg-[#F6F8F7] rounded-xl px-4 py-3 text-xs text-[#52635B] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Target dana darurat ideal ({MARITAL_LABELS[maritalStatus]} · {getRecommendedEmergencyFundMonths(maritalStatus)}× biaya pokok):
                  </span>
                  <strong className="font-mono tabular-nums text-[#0F5132]">
                    {formatIDR(emergencyFundGoal)}
                  </strong>
                </div>
              )}
            </div>
          )}

          {/* STEP 4: Wallets */}
          {step === 4 && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#0F5132]">
                    Dompet & Rekening
                  </p>
                  <h1 className="text-2xl font-bold tracking-tight text-[#111C18]">
                    Di mana saja uang Anda disimpan saat ini?
                  </h1>
                  <p className="text-sm text-[#52635B]">
                    Atur saldo awal bank, e-wallet, dan uang tunai agar input chat langsung akurat.
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-[#73847C]">Total Likuid</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-[#0F5132]">
                    {formatIDR(totalLiquidWallets)}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {wallets.map((w) => (
                  <div
                    key={w.id}
                    className="flex flex-col sm:flex-row sm:items-center gap-3 p-3.5 bg-[#F9FBFA] border border-[#E0E6E3] rounded-xl"
                  >
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
                      <WalletIcon type={w.type} />
                      <input
                        type="text"
                        aria-label={`Nama dompet ${w.name}`}
                        value={w.name}
                        onChange={(e) =>
                          setWallets((prev) =>
                            prev.map((it) => (it.id === w.id ? { ...it, name: e.target.value } : it)),
                          )
                        }
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-sm font-medium bg-white border border-[#D4DCD8] rounded-lg"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Saldo ${w.name}`}
                        value={w.balance > 0 ? String(Math.round(w.balance)) : ''}
                        placeholder="0"
                        onChange={(e) => {
                          const bal = parseNumericInput(e.target.value);
                          setWallets((prev) =>
                            prev.map((it) => (it.id === w.id ? { ...it, balance: bal } : it)),
                          );
                        }}
                        className="w-36 px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-[#D4DCD8] rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setWallets((prev) =>
                            prev.map((it) => ({ ...it, isDefault: it.id === w.id })),
                          )
                        }
                        className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg whitespace-nowrap ${
                          w.isDefault
                            ? 'bg-[#E6F2EC] text-[#0F5132]'
                            : 'bg-[#EEF2F0] text-[#52635B]'
                        }`}
                      >
                        {w.isDefault ? 'Utama' : 'Jadikan Utama'}
                      </button>
                      {wallets.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setWallets((prev) => prev.filter((it) => it.id !== w.id))
                          }
                          aria-label={`Hapus ${w.name}`}
                          className="p-1.5 text-[#73847C] hover:text-[#991B1B] rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddWallet} className="pt-3 border-t border-[#EEF2F0] grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <input
                  type="text"
                  value={newWalletName}
                  onChange={(e) => setNewWalletName(e.target.value)}
                  placeholder="Tambah dompet lain (mis. Mandiri, OVO)"
                  className="sm:col-span-5 px-3 py-2 text-xs border border-[#D4DCD8] rounded-lg bg-white"
                />
                <select
                  value={newWalletType}
                  onChange={(e) => setNewWalletType(e.target.value as WalletType)}
                  className="sm:col-span-3 px-2.5 py-2 text-xs border border-[#D4DCD8] rounded-lg bg-white"
                >
                  <option value="bank">Bank</option>
                  <option value="ewallet">E-Wallet</option>
                  <option value="cash">Cash</option>
                </select>
                <input
                  type="text"
                  inputMode="numeric"
                  value={newWalletBalance}
                  onChange={(e) => setNewWalletBalance(e.target.value.replace(/[^\d]/g, ''))}
                  placeholder="Saldo (Rp)"
                  className="sm:col-span-2 px-2.5 py-2 text-xs font-mono border border-[#D4DCD8] rounded-lg bg-white"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah
                </button>
              </form>
            </div>
          )}

          {/* STEP 5: Debts Input */}
          {step === 5 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#0F5132]">
                    Daftar Hutang & Cicilan
                  </p>
                  <h1 className="text-2xl font-bold tracking-tight text-[#111C18]">
                    Masukkan cicilan yang sedang berjalan
                  </h1>
                  <p className="text-sm text-[#52635B]">
                    Boleh tambahkan satu per satu sekarang, atau lewati jika tidak memiliki hutang.
                  </p>
                </div>
                {debts.length > 0 && (
                  <div className="text-right">
                    <p className="text-[11px] text-[#73847C]">{debts.length} hutang</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-[#111C18]">
                      {formatIDRCompact(totalDebtRemaining)}
                    </p>
                  </div>
                )}
              </div>

              <LoanAutoCalcPanel
                defaultOpen={false}
                defaultAutoApply={true}
                compact={true}
                tenorStartDate={debtTenorStart}
                onApply={handleApplyDebtCalc}
              />

              <form onSubmit={handleAddDebt} className="bg-[#F6F8F7] rounded-xl p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    id="ob-debt-name"
                    type="text"
                    value={debtName}
                    onChange={(e) => setDebtName(e.target.value)}
                    placeholder="Nama hutang (mis. SPinjam, SeaBank, Motor)"
                    className="px-3 py-2 text-sm border border-[#D4DCD8] rounded-lg bg-white"
                  />
                  <select
                    aria-label="Kategori hutang"
                    value={debtCategory}
                    onChange={(e) => setDebtCategory(e.target.value as DebtCategory)}
                    className="px-3 py-2 text-sm border border-[#D4DCD8] rounded-lg bg-white"
                  >
                    {(Object.keys(DEBT_CATEGORY_LABELS) as DebtCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {DEBT_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ob-debt-orig" className="block text-[11px] text-[#52635B] mb-1">
                      Total Awal Hutang (Rp, opsional)
                    </label>
                    <input
                      id="ob-debt-orig"
                      type="text"
                      inputMode="numeric"
                      value={debtOriginal}
                      onChange={(e) => setDebtOriginal(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder="Sama dgn sisa pokok"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-debt-rem" className="block text-[11px] text-[#52635B] mb-1">
                      Sisa Pokok (Rp)
                    </label>
                    <input
                      id="ob-debt-rem"
                      type="text"
                      inputMode="numeric"
                      value={debtRemaining}
                      onChange={(e) => setDebtRemaining(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder="5000000"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ob-debt-pay" className="block text-[11px] text-[#52635B] mb-1">
                      Cicilan / Bln (Rp)
                    </label>
                    <input
                      id="ob-debt-pay"
                      type="text"
                      inputMode="numeric"
                      value={debtMonthlyPay}
                      onChange={(e) => setDebtMonthlyPay(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder="750000"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-debt-due" className="block text-[11px] text-[#52635B] mb-1">
                      Jatuh Tempo (Tgl)
                    </label>
                    <input
                      id="ob-debt-due"
                      type="number"
                      min={1}
                      max={31}
                      value={debtDueDay}
                      onChange={(e) => setDebtDueDay(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="ob-debt-rate" className="text-[11px] text-[#52635B]">
                        Bunga (%)
                      </label>
                      <div className="flex text-[10px] rounded overflow-hidden border border-[#D4DCD8]">
                        {(['tahunan', 'bulanan'] as const).map((unit) => (
                          <button
                            key={unit}
                            type="button"
                            onClick={() => {
                              if (unit === debtRateUnit) return;
                              const v = parseDecimalRateInput(debtRateInput);
                              if (!Number.isNaN(v)) {
                                const conv =
                                  unit === 'bulanan'
                                    ? toMonthlyInterestRate(v)
                                    : toAnnualInterestRate(v, 'bulanan');
                                setDebtRateInput(String(conv));
                              }
                              setDebtRateUnit(unit);
                            }}
                            className={`px-1.5 py-0.5 ${
                              debtRateUnit === unit
                                ? 'bg-[#0F5132] text-white'
                                : 'bg-white text-[#52635B]'
                            }`}
                          >
                            {unit === 'tahunan' ? '/thn' : '/bln'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      id="ob-debt-rate"
                      type="text"
                      inputMode="decimal"
                      value={debtRateInput}
                      onChange={(e) => setDebtRateInput(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-debt-itype" className="block text-[11px] text-[#52635B] mb-1">
                      Jenis Bunga
                    </label>
                    <select
                      id="ob-debt-itype"
                      value={debtInterestType}
                      onChange={(e) => setDebtInterestType(e.target.value as InterestType)}
                      className="w-full px-3 py-2 text-sm border border-[#D4DCD8] rounded-lg bg-white"
                    >
                      <option value="efektif">Efektif (Menurun)</option>
                      <option value="flat">Flat (Tetap)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ob-debt-admin" className="block text-[11px] text-[#52635B] mb-1">
                      Admin / Bln (Rp)
                    </label>
                    <input
                      id="ob-debt-admin"
                      type="text"
                      inputMode="numeric"
                      value={debtAdminFee}
                      onChange={(e) => setDebtAdminFee(e.target.value.replace(/[^\d]/g, ''))}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="ob-debt-tenor" className="block text-[11px] text-[#52635B] mb-1">
                      Tenor (Bln, opsional)
                    </label>
                    <input
                      id="ob-debt-tenor"
                      type="text"
                      inputMode="numeric"
                      value={debtTenorMonths}
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/[^\d]/g, '');
                        setDebtTenorMonths(cleaned);
                        const m = Math.min(600, Math.max(0, Math.round(parseNumericInput(cleaned))));
                        if (debtTenorStart && m > 0) {
                          const end = calculateTenorEndDate(debtTenorStart, m);
                          if (end) setDebtTenorEnd(end);
                        }
                      }}
                      placeholder="12"
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-debt-start" className="block text-[11px] text-[#52635B] mb-1">
                      Mulai Tenor (opsional)
                    </label>
                    <input
                      id="ob-debt-start"
                      type="date"
                      value={debtTenorStart}
                      onChange={(e) => {
                        const nextStart = e.target.value;
                        setDebtTenorStart(nextStart);
                        const m = Math.min(600, Math.max(0, Math.round(parseNumericInput(debtTenorMonths))));
                        if (nextStart && m > 0) {
                          const end = calculateTenorEndDate(nextStart, m);
                          if (end) setDebtTenorEnd(end);
                        } else if (nextStart && debtTenorEnd && debtTenorEnd >= nextStart) {
                          const diffM = calculateTenorMonthsBetween(nextStart, debtTenorEnd);
                          if (diffM > 0) setDebtTenorMonths(String(diffM));
                        }
                      }}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="ob-debt-end" className="block text-[11px] text-[#52635B] mb-1">
                      Selesai Tenor (opsional)
                    </label>
                    <input
                      id="ob-debt-end"
                      type="date"
                      value={debtTenorEnd}
                      min={debtTenorStart || undefined}
                      onChange={(e) => {
                        const nextEnd = e.target.value;
                        setDebtTenorEnd(nextEnd);
                        if (debtTenorStart && nextEnd && nextEnd >= debtTenorStart) {
                          const diffM = calculateTenorMonthsBetween(debtTenorStart, nextEnd);
                          if (diffM > 0) setDebtTenorMonths(String(diffM));
                        }
                      }}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="inline-flex rounded-lg border border-[#D4DCD8] overflow-hidden text-[11px]">
                    <button
                      type="button"
                      onClick={() => setDebtPriority('utama')}
                      className={`px-3 py-1.5 font-medium transition-colors ${
                        debtPriority === 'utama'
                          ? 'bg-[#0F5132] text-white'
                          : 'bg-white text-[#52635B]'
                      }`}
                    >
                      Hutang Utama
                    </button>
                    <button
                      type="button"
                      onClick={() => setDebtPriority('ditunda')}
                      className={`px-3 py-1.5 font-medium transition-colors ${
                        debtPriority === 'ditunda'
                          ? 'bg-[#FEF3C7] text-[#9A5B13]'
                          : 'bg-white text-[#52635B]'
                      }`}
                    >
                      Bisa Ditunda
                    </button>
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambahkan Hutang
                  </button>
                </div>
              </form>

              {debts.length === 0 ? (
                <p className="text-xs text-[#73847C] text-center py-3">
                  Belum ada hutang ditambahkan. Anda tetap bisa menekan Lanjut jika ingin menambahkannya nanti.
                </p>
              ) : (
                <div className="divide-y divide-[#EEF2F0] max-h-52 overflow-y-auto border border-[#E0E6E3] rounded-xl px-4">
                  {debts.map((d) => (
                    <div key={d.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#111C18] truncate">{d.name}</p>
                        <p className="text-xs text-[#73847C]">
                          {DEBT_CATEGORY_LABELS[d.category]} · {d.annualInterestRate.toFixed(1)}% ({d.interestType === 'flat' ? 'Flat' : 'Efektif'}) · Tgl {d.dueDay}
                          {getTenorRangeLabel(d) ? ` · ${getTenorRangeLabel(d)}` : ''}
                          {d.paymentPriority === 'ditunda' ? ' · Ditunda sementara' : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-mono font-semibold tabular-nums text-[#111C18]">
                          {formatIDRCompact(d.principalRemaining)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setDebts((prev) => prev.filter((it) => it.id !== d.id))}
                          aria-label={`Hapus ${d.name}`}
                          className="p-1.5 text-[#73847C] hover:text-[#991B1B] rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* STEP 6: Strategy & Reminders */}
          {step === 6 && (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#0F5132]">
                  Strategi & Pengingat
                </p>
                <h1 className="text-2xl font-bold tracking-tight text-[#111C18]">
                  Pilih gaya pelunasan & jadwal pengingat
                </h1>
                <p className="text-sm text-[#52635B]">
                  Seluruh pengaturan ini tetap bisa diubah kapan saja dari halaman Simulasi dan Pengingat.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    ['avalanche', 'Avalanche', 'Lunasi bunga tertinggi lebih dulu untuk hemat bunga maksimal.'],
                    ['snowball', 'Snowball', 'Lunasi saldo terkecil lebih dulu agar daftar tagihan cepat berkurang.'],
                  ] as const
                ).map(([val, title, desc]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setStrategy(val)}
                    className={`text-left p-4 rounded-xl border transition-colors ${
                      strategy === val
                        ? 'bg-[#E6F2EC] border-[#0F5132]'
                        : 'bg-[#F9FBFA] border-[#E0E6E3]'
                    }`}
                  >
                    <p className={`text-sm font-semibold ${strategy === val ? 'text-[#0F5132]' : 'text-[#111C18]'}`}>
                      {title}
                      {getRecommendedStrategyForGoal(primaryGoal) === val && (
                        <span className="ml-2 text-[10px] font-medium opacity-80">· Disarankan</span>
                      )}
                    </p>
                    <p className="text-xs text-[#52635B] mt-1 leading-relaxed">{desc}</p>
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="ob-extra" className="font-medium text-[#111C18]">
                    Tambahan Ekstra Pelunasan / Bulan
                  </label>
                  <span className="font-mono font-semibold tabular-nums text-[#0F5132]">
                    {formatIDR(extraMonthlyBudget)}
                  </span>
                </div>
                <input
                  id="ob-extra"
                  type="range"
                  min={0}
                  max={maxExtraSlider}
                  step={50_000}
                  value={Math.min(extraMonthlyBudget, maxExtraSlider)}
                  onChange={(e) => setExtraBudgetInput(e.target.value)}
                  className="w-full accent-[#0F5132]"
                />
                <p className="text-[11px] text-[#73847C]">
                  Perkiraan budget hidup harian sehat Anda:{' '}
                  <strong className="font-mono text-[#111C18]">
                    {formatIDR(dailyBudgetPlan.recommendedDailyBudget)}/hari
                  </strong>
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#EEF2F0]">
                <div>
                  <label htmlFor="ob-lead" className="block text-xs font-medium text-[#111C18] mb-1.5">
                    Ingatkan Tagihan Cicilan
                  </label>
                  <select
                    id="ob-lead"
                    value={reminderLeadDays}
                    onChange={(e) => setReminderLeadDays(Number(e.target.value) as ReminderLeadDays)}
                    className="w-full px-3 py-2.5 text-sm border border-[#D4DCD8] rounded-xl bg-white"
                  >
                    <option value={1}>H-1 sebelum jatuh tempo</option>
                    <option value={3}>H-3 sebelum jatuh tempo</option>
                    <option value={7}>H-7 sebelum jatuh tempo</option>
                    <option value={14}>H-14 sebelum jatuh tempo</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="ob-daily-time" className="block text-xs font-medium text-[#111C18] mb-1.5">
                    Pengingat Catat Harian
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      aria-label="Aktifkan pengingat harian"
                      checked={dailyReminderEnabled}
                      onChange={(e) => setDailyReminderEnabled(e.target.checked)}
                      className="accent-[#0F5132] w-4 h-4 shrink-0"
                    />
                    <input
                      id="ob-daily-time"
                      type="time"
                      disabled={!dailyReminderEnabled}
                      value={dailyReminderTime}
                      onChange={(e) => setDailyReminderTime(e.target.value)}
                      className="flex-1 px-3 py-2 text-sm font-mono border border-[#D4DCD8] rounded-xl bg-white disabled:opacity-50"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 7: Finish Summary Screen ("Ready!") */}
          {step === 7 && (
            <div className="space-y-6 text-center py-2">
              <div className="w-16 h-16 rounded-full bg-[#E6F2EC] text-[#0F5132] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>

              <div className="space-y-1.5">
                <h1 className="text-3xl font-bold tracking-tight text-[#111C18]">
                  Semua sudah siap, {displayName || 'Anda'}!
                </h1>
                <p className="text-sm text-[#52635B]">
                  {ageNum > 0 ? `Usia ${ageNum} th · ` : ''}
                  {OCCUPATION_LABELS[occupationStatus]} · {GOAL_LABELS[primaryGoal]}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-left max-w-lg mx-auto">
                <div className="bg-[#F6F8F7] rounded-xl p-4">
                  <p className="text-[11px] text-[#73847C]">Total Sisa Hutang</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-[#111C18] mt-0.5">
                    {formatIDRCompact(totalDebtRemaining)}
                  </p>
                  <p className="text-[11px] text-[#52635B]">{debts.length} cicilan aktif</p>
                </div>
                <div className="bg-[#F6F8F7] rounded-xl p-4">
                  <p className="text-[11px] text-[#73847C]">Saldo Dompet Likuid</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-[#0F5132] mt-0.5">
                    {formatIDRCompact(totalLiquidWallets)}
                  </p>
                  <p className="text-[11px] text-[#52635B]">{wallets.length} akun siap pakai</p>
                </div>
                <div className="bg-[#F6F8F7] rounded-xl p-4">
                  <p className="text-[11px] text-[#73847C]">Budget Harian Sehat</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-[#0F5132] mt-0.5">
                    {formatIDR(dailyBudgetPlan.recommendedDailyBudget)}
                  </p>
                  <p className="text-[11px] text-[#52635B]">per hari</p>
                </div>
                <div className="bg-[#F6F8F7] rounded-xl p-4">
                  <p className="text-[11px] text-[#73847C]">Estimasi Bebas Hutang</p>
                  <p className="text-lg font-bold text-[#0F5132] mt-0.5">
                    {debts.length === 0 ? 'Bebas Hutang' : payoffComparison.accelerated.payoffDateLabel}
                  </p>
                  <p className="text-[11px] text-[#52635B]">
                    {debts.length === 0
                      ? 'Pertahankan kas sehat'
                      : `${formatDurationID(payoffComparison.accelerated.months)} · ${strategy === 'avalanche' ? 'Avalanche' : 'Snowball'}`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={handleFinish}
                className="inline-flex items-center justify-center gap-2 px-8 py-3.5 text-sm font-semibold text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-50 rounded-xl transition-colors"
              >
                <span>{saving ? 'Menyimpan Pengaturan...' : 'Masuk ke Dashboard Lunasi'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Footer Navigation for Steps 1..6 */}
          {step >= 1 && step <= TOTAL_FORM_STEPS && (
            <div className="pt-5 border-t border-[#EEF2F0] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleBack}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-[#52635B] hover:text-[#111C18] hover:bg-[#EEF2F0] rounded-xl transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Kembali</span>
              </button>

              <div className="flex items-center gap-2">
                {step === 5 && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setStep(6);
                    }}
                    className="px-3.5 py-2.5 text-xs font-medium text-[#52635B] hover:text-[#111C18] rounded-xl"
                  >
                    {debts.length === 0 ? 'Tidak Punya Hutang' : 'Lewati'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-1.5 px-6 py-2.5 text-sm font-semibold text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-xl transition-colors"
                >
                  <span>{step === TOTAL_FORM_STEPS ? 'Lihat Ringkasan' : 'Lanjut'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
