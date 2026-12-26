import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Bell,
  Calculator,
  LayoutDashboard,
  Lightbulb,
  LogIn,
  Menu,
  Moon,
  Plus,
  ReceiptText,
  ShieldCheck,
  Sun,
  UserCircle2,
  Wallet,
  X,
} from 'lucide-react';
import {
  AppTab,
  CURRENT_SCHEMA_VERSION,
  DebtItem,
  PaymentRecord,
  TransactionRecord,
  UserSettings,
  WalletItem,
} from './types';
import {
  DEFAULT_SETTINGS,
  buildSampleDebts,
  buildSamplePayments,
  buildSampleTransactions,
  buildSampleWallets,
} from './data/sampleData';
import {
  auth,
  completeOnboardingSetup,
  createTransactionWithWalletSync,
  deleteAllUserData,
  fetchUserDebts,
  fetchUserPayments,
  fetchUserSettings,
  fetchUserTransactions,
  fetchUserWallets,
  generateSafeId,
  googleProvider,
  importUserBackup,
  recordDebtPayment,
  removeDebt,
  removePaymentAndRestoreDebt,
  removeTransactionWithWalletRestore,
  removeWallet,
  saveUserSettings,
  seedSampleDataForUser,
  testConnection,
  updateTransactionWithWalletSync,
  upsertDebt,
  upsertWallet,
} from './lib/firebase';
import {
  buildDebtReminders,
  calculateTenorEndDate,
  comparePayoffStrategies,
  generateFinancialTips,
  getTodayDateStr,
  toPeriodKey,
} from './utils/debtMath';
import {
  buildAntiSqueezePlan,
  buildDebtMilestones,
  calculateDailyAndMonthlySpending,
  calculateHealthyDailyBudget,
} from './utils/planningMath';
import type { NormalizedBackup } from './utils/exportImport';
import type { PlannedSourceDraw } from './utils/survivalLoanPlanner';
import { clearPinLock, loadPinConfig, type StoredPinConfig } from './utils/pinLock';
import { useBackdropClose } from './hooks/useBackdropClose';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OverviewView } from './components/OverviewView';
import { WalletChatView } from './components/WalletChatView';
import { DebtsView } from './components/DebtsView';
import { RemindersView } from './components/RemindersView';
import { SimulationView } from './components/SimulationView';
import { StrategyView } from './components/StrategyView';
import { TipsView } from './components/TipsView';
import { isNoDeductPaymentNote } from './utils/prepaidMath';
import { DebtFormModal } from './components/DebtFormModal';
import { PaymentModal } from './components/PaymentModal';
import { PrepaidAdjustModal } from './components/PrepaidAdjustModal';
import { PaymentPlanReportModal } from './components/PaymentPlanReportModal';
import { AuthModal } from './components/AuthModal';
import { HomeView } from './components/HomeView';
import { LoginView } from './components/LoginView';
import { PinLockScreen } from './components/PinLockScreen';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingResultPayload, OnboardingWizard } from './components/OnboardingWizard';

const NAV_ITEMS: { id: AppTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'ringkasan', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'dompet', label: 'Dompet', icon: Wallet },
  { id: 'hutang', label: 'Hutang', icon: ReceiptText },
  { id: 'simulasi', label: 'Simulasi', icon: Calculator },
  { id: 'strategi', label: 'Strategi', icon: ShieldCheck },
  { id: 'pengingat', label: 'Pengingat', icon: Bell },
  { id: 'tips', label: 'Tips', icon: Lightbulb },
];

const VIEW_TITLES: Record<AppTab, string> = {
  ringkasan: 'Ringkasan Hutang',
  dompet: 'Dompet & Catat Chat',
  hutang: 'Rincian Hutang Bulanan',
  simulasi: 'Simulasi, Budget & Milestones',
  strategi: 'Strategi Anti-Terjepit',
  pengingat: 'Pengingat Harian & Bulanan',
  tips: 'Tips Pelunasan Cepat',
};

const MOBILE_VIEW_TITLES: Record<AppTab, string> = {
  ringkasan: 'Ringkasan',
  dompet: 'Dompet',
  hutang: 'Hutang',
  simulasi: 'Simulasi',
  strategi: 'Strategi',
  pengingat: 'Pengingat',
  tips: 'Tips',
};

interface ToastState {
  message: string;
  undoLabel?: string;
  onUndo?: () => Promise<void> | void;
}

function LunasiApp() {
  const [activeTab, setActiveTab] = useState<AppTab>('ringkasan');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [publicView, setPublicView] = useState<'home' | 'login'>(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#login') {
      return 'login';
    }
    return 'home';
  });
  const [enteredDemo, setEnteredDemo] = useState(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return window.location.hash === '#setup' || params.get('autostart') === '1';
  });
  const [showOnboarding, setShowOnboarding] = useState(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#setup') {
      return true;
    }
    return false;
  });
  const [loadingData, setLoadingData] = useState(false);
  const [settingsExistInDb, setSettingsExistInDb] = useState(false);

  const [debts, setDebts] = useState<DebtItem[]>(() => buildSampleDebts());
  const [payments, setPayments] = useState<PaymentRecord[]>(() => buildSamplePayments());
  const [wallets, setWallets] = useState<WalletItem[]>(() => buildSampleWallets());
  const [transactions, setTransactions] = useState<TransactionRecord[]>(() => buildSampleTransactions());
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);

  const [selectedPeriodKey, setSelectedPeriodKey] = useState(() => toPeriodKey(new Date()));
  const currentPeriodKey = useMemo(() => toPeriodKey(new Date()), []);
  const todayDateStr = useMemo(() => getTodayDateStr(new Date()), []);

  const [debtModalOpen, setDebtModalOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<DebtItem | null>(null);
  const [payingDebt, setPayingDebt] = useState<DebtItem | null>(null);
  const [prepaidDebt, setPrepaidDebt] = useState<DebtItem | null>(null);
  const [deletingDebt, setDeletingDebt] = useState<DebtItem | null>(null);
  const deleteDebtBackdrop = useBackdropClose(() => setDeletingDebt(null));
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
      return 'dark';
    }
    return 'light';
  });

  // Local PIN lock state
  const [pinConfig, setPinConfig] = useState<StoredPinConfig | null>(() =>
    typeof window !== 'undefined' ? loadPinConfig() : null,
  );
  const [isLocked, setIsLocked] = useState<boolean>(() =>
    typeof window !== 'undefined' ? Boolean(loadPinConfig()) : false,
  );

  useEffect(() => {
    if (!pinConfig || isLocked) return;
    let timerId = 0;
    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => setIsLocked(true), pinConfig.idleMinutes * 60_000);
    };
    resetTimer();
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [pinConfig, isLocked]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('lunasi-theme', theme);
    } catch {
      // ignore storage quota errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const settingsSaveTimerRef = useRef<number | null>(null);
  const pendingSettingsRef = useRef<UserSettings | null>(null);

  const showToast = useCallback(
    (
      msg: string,
      undo?: { label?: string; onUndo: () => Promise<void> | void },
    ) => {
      setToast({
        message: msg,
        undoLabel: undo ? undo.label ?? 'Urungkan' : undefined,
        onUndo: undo?.onUndo,
      });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), toast.onUndo ? 5500 : 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Global Escape key handler to close top-most modal or mobile drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (reportModalOpen) {
        setReportModalOpen(false);
      } else if (deletingDebt) {
        setDeletingDebt(null);
      } else if (prepaidDebt) {
        setPrepaidDebt(null);
      } else if (payingDebt) {
        setPayingDebt(null);
      } else if (debtModalOpen) {
        setDebtModalOpen(false);
        setEditingDebt(null);
      } else if (authModalOpen) {
        setAuthModalOpen(false);
      } else if (mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reportModalOpen, deletingDebt, prepaidDebt, payingDebt, debtModalOpen, authModalOpen, mobileMenuOpen]);

  const reloadUserData = useCallback(async (uid: string) => {
    const [loadedSettings, loadedDebts, loadedPayments, loadedWallets, loadedTxs] =
      await Promise.all([
        fetchUserSettings(uid),
        fetchUserDebts(uid),
        fetchUserPayments(uid),
        fetchUserWallets(uid),
        fetchUserTransactions(uid),
      ]);
    if (loadedSettings) {
      setSettings(loadedSettings);
      setSettingsExistInDb(true);
      if (!loadedSettings.onboardingCompleted) {
        setShowOnboarding(true);
      }
    } else {
      setSettings({ ...DEFAULT_SETTINGS, ownerId: uid, extraMonthlyBudget: 0, onboardingCompleted: false });
      setSettingsExistInDb(false);
      setShowOnboarding(true);
    }
    setDebts(loadedDebts);
    setPayments(loadedPayments);
    setWallets(loadedWallets);
    setTransactions(loadedTxs);
  }, []);

  // Startup connection check & Auth subscription
  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (nextUser) {
        setLoadingData(true);
        try {
          await reloadUserData(nextUser.uid);
        } catch (err) {
          console.error('Failed loading user data:', err);
          showToast('Gagal memuat data tersimpan dari server.');
        } finally {
          setLoadingData(false);
        }
      } else {
        setDebts(buildSampleDebts());
        setPayments(buildSamplePayments());
        setWallets(buildSampleWallets());
        setTransactions(buildSampleTransactions());
        setSettings(DEFAULT_SETTINGS);
        setSettingsExistInDb(false);
      }
    });
    return unsub;
  }, [showToast, reloadUserData]);

  // Derived analytics
  const reminders = useMemo(
    () =>
      buildDebtReminders(
        debts,
        payments,
        currentPeriodKey,
        settings.reminderLeadDays,
      ),
    [debts, payments, currentPeriodKey, settings.reminderLeadDays],
  );

  const urgentCount = useMemo(
    () =>
      reminders.filter(
        (r) =>
          r.urgency === 'terlambat' ||
          r.urgency === 'hari_ini' ||
          r.urgency === 'segera',
      ).length,
    [reminders],
  );

  const todayTxCount = useMemo(
    () => transactions.filter((t) => t.txDate === todayDateStr).length,
    [transactions, todayDateStr],
  );

  const comparison = useMemo(
    () =>
      comparePayoffStrategies(
        debts,
        settings.extraMonthlyBudget,
        settings.strategy,
      ),
    [debts, settings.extraMonthlyBudget, settings.strategy],
  );

  const dailyBudget = useMemo(
    () => calculateHealthyDailyBudget(debts, settings),
    [debts, settings],
  );

  const spending = useMemo(
    () =>
      calculateDailyAndMonthlySpending(
        transactions,
        todayDateStr,
        currentPeriodKey,
        dailyBudget.recommendedDailyBudget || settings.dailyBudgetTarget,
      ),
    [
      transactions,
      todayDateStr,
      currentPeriodKey,
      dailyBudget.recommendedDailyBudget,
      settings.dailyBudgetTarget,
    ],
  );

  const milestones = useMemo(
    () => buildDebtMilestones(debts, comparison),
    [debts, comparison],
  );

  const antiSqueezePlan = useMemo(
    () => buildAntiSqueezePlan(debts, wallets, reminders, settings),
    [debts, wallets, reminders, settings],
  );

  const tips = useMemo(
    () => generateFinancialTips(debts, settings, comparison),
    [debts, settings, comparison],
  );

  // Auth Handlers
  const goToPublicView = useCallback((view: 'home' | 'login') => {
    setEnteredDemo(false);
    setPublicView(view);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', view === 'login' ? '#login' : '#beranda');
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const handleEnterDemo = useCallback(() => {
    setEnteredDemo(true);
    setActiveTab('ringkasan');
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '#pratinjau');
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const handleSignInFromPage = async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      await signInWithPopup(auth, googleProvider);
      setEnteredDemo(false);
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', window.location.pathname);
      }
      showToast('Berhasil masuk dengan akun Google.');
      return { ok: true };
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return { ok: false, error: 'Jendela login Google ditutup sebelum selesai.' };
      }
      if (code === 'auth/popup-blocked') {
        return {
          ok: false,
          error: 'Browser memblokir popup login Google. Izinkan popup lalu coba kembali.',
        };
      }
      return { ok: false, error: 'Login Google gagal dibuka. Silakan coba lagi.' };
    }
  };

  const handleSignIn = async () => {
    const res = await handleSignInFromPage();
    if (!res.ok && res.error) {
      showToast(res.error);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      setEnteredDemo(false);
      setPublicView('home');
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', '#beranda');
      }
      showToast('Anda sudah keluar dari akun.');
    } catch {
      showToast('Gagal keluar dari akun.');
    }
  };

  const handleResetPinAndSignOut = async () => {
    clearPinLock();
    setPinConfig(null);
    setIsLocked(false);
    if (user) {
      await handleSignOut();
    } else {
      goToPublicView('home');
    }
  };

  // Settings handler (debounced Firestore save)
  const handleUpdateSettings = (patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next: UserSettings = { ...prev, ...patch };
      pendingSettingsRef.current = next;

      if (user) {
        if (settingsSaveTimerRef.current) {
          window.clearTimeout(settingsSaveTimerRef.current);
        }
        settingsSaveTimerRef.current = window.setTimeout(async () => {
          const snapshot = pendingSettingsRef.current;
          if (!snapshot) return;
          try {
            await saveUserSettings(
              user.uid,
              {
                monthlySalary: snapshot.monthlySalary,
                additionalIncome: snapshot.additionalIncome,
                additionalIncomeDay: snapshot.additionalIncomeDay ?? snapshot.paydayDay,
                livingExpenses: snapshot.livingExpenses,
                emergencySavings: snapshot.emergencySavings,
                extraMonthlyBudget: snapshot.extraMonthlyBudget,
                strategy: snapshot.strategy,
                reminderLeadDays: snapshot.reminderLeadDays,
                remindersEnabled: snapshot.remindersEnabled,
                browserNotifyEnabled: snapshot.browserNotifyEnabled,
                paydayDay: snapshot.paydayDay,
                dailyReminderEnabled: snapshot.dailyReminderEnabled,
                dailyReminderTime: snapshot.dailyReminderTime,
                dailyBudgetTarget: snapshot.dailyBudgetTarget,
                emergencyFundGoal: snapshot.emergencyFundGoal ?? 0,
                emergencyFundCurrent: snapshot.emergencyFundCurrent ?? 0,
                displayName: snapshot.displayName ?? '',
                age: snapshot.age ?? 0,
                occupationStatus: snapshot.occupationStatus ?? 'karyawan',
                maritalStatus: snapshot.maritalStatus ?? 'lajang',
                primaryGoal: snapshot.primaryGoal ?? 'bebas_hutang_cepat',
                onboardingCompleted: snapshot.onboardingCompleted ?? false,
                schemaVersion: snapshot.schemaVersion ?? CURRENT_SCHEMA_VERSION,
              },
              settingsExistInDb,
            );
            setSettingsExistInDb(true);
          } catch (err) {
            console.error('Failed saving settings:', err);
          }
        }, 1100);
      }
      return next;
    });
  };

  // Debt handlers
  const handleSaveDebt = async (
    payload: Omit<DebtItem, 'ownerId' | 'createdAt' | 'updatedAt'>,
    isEdit: boolean,
  ) => {
    const id = isEdit && payload.id ? payload.id : generateSafeId('debt');
    const finalDebt: DebtItem = {
      ...payload,
      id,
      ownerId: user?.uid ?? 'local-preview',
    };

    if (user) {
      await upsertDebt(user.uid, finalDebt, isEdit);
      const refreshed = await fetchUserDebts(user.uid);
      setDebts(refreshed);
    } else {
      setDebts((prev) =>
        isEdit ? prev.map((d) => (d.id === id ? finalDebt : d)) : [...prev, finalDebt],
      );
    }
    showToast(isEdit ? 'Rincian hutang diperbarui.' : 'Hutang baru ditambahkan.');
  };

  const handleSavePrepaidAdjust = async (
    updated: Omit<DebtItem, 'ownerId' | 'createdAt' | 'updatedAt'>,
    summaryMessage: string,
  ) => {
    const finalDebt: DebtItem = {
      ...updated,
      ownerId: user?.uid ?? 'local-preview',
    };

    if (user) {
      await upsertDebt(user.uid, finalDebt, true);
      const refreshed = await fetchUserDebts(user.uid);
      setDebts(refreshed);
    } else {
      setDebts((prev) => prev.map((d) => (d.id === finalDebt.id ? finalDebt : d)));
    }
    showToast(summaryMessage);
  };

  const handleConfirmDeleteDebt = async () => {
    if (!deletingDebt) return;
    const target = deletingDebt;
    setDeletingDebt(null);
    if (user) {
      try {
        await removeDebt(user.uid, target.id);
        setDebts((prev) => prev.filter((d) => d.id !== target.id));
        setPayments((prev) => prev.filter((p) => p.debtId !== target.id));
      } catch {
        showToast('Gagal menghapus hutang.');
        return;
      }
    } else {
      setDebts((prev) => prev.filter((d) => d.id !== target.id));
      setPayments((prev) => prev.filter((p) => p.debtId !== target.id));
    }
    showToast(`"${target.name}" berhasil dihapus.`, {
      label: 'Urungkan',
      onUndo: () => handleSaveDebt(target, false),
    });
  };

  const handleConfirmPayment = async (payload: {
    debt: DebtItem;
    periodKey: string;
    amountPaid: number;
    extraAmount: number;
    paidDate: string;
    note: string;
    walletId?: string;
    skipDebtDeduction?: boolean;
    sinkingFundAmount?: number;
    sinkingFundTargetWalletId?: string;
  }) => {
    const totalPaid = payload.amountPaid + payload.extraAmount;
    const skipDebtDeduction = Boolean(payload.skipDebtDeduction);
    const walletId = skipDebtDeduction ? '' : payload.walletId ?? '';
    const sinkingFundAmount =
      !skipDebtDeduction && walletId && (payload.sinkingFundAmount ?? 0) > 0
        ? Math.round(payload.sinkingFundAmount!)
        : 0;

    let createdPayment: PaymentRecord | null = null;

    if (user) {
      const res = await recordDebtPayment(
        user.uid,
        {
          debtId: payload.debt.id,
          debtName: payload.debt.name,
          periodKey: payload.periodKey,
          amountPaid: payload.amountPaid,
          extraAmount: payload.extraAmount,
          paidDate: payload.paidDate,
          note: payload.note,
          walletId,
          linkedTxId: '',
        },
        { skipDebtDeduction },
      );
      createdPayment = res.payment;
      setPayments((prev) => [...prev, res.payment]);
      if (!skipDebtDeduction) {
        setDebts((prev) =>
          prev.map((d) =>
            d.id === payload.debt.id
              ? {
                  ...d,
                  principalRemaining: res.updatedDebtRemaining,
                  status: res.updatedDebtRemaining <= 0 ? 'lunas' : 'aktif',
                }
              : d,
          ),
        );
      }
      if (res.linkedTx && typeof res.updatedWalletBalance === 'number') {
        setTransactions((prev) => [res.linkedTx!, ...prev]);
        setWallets((prev) =>
          prev.map((w) =>
            w.id === walletId ? { ...w, balance: res.updatedWalletBalance! } : w,
          ),
        );
      }

      if (sinkingFundAmount > 0 && walletId) {
        let targetId = payload.sinkingFundTargetWalletId || '';
        let targetName = wallets.find((w) => w.id === targetId)?.name || 'Dana Tampung SeaBank';
        const sourceWallet = wallets.find((w) => w.id === walletId);
        if (targetId === '__auto_create__' || !targetId) {
          const createdWallet: WalletItem = {
            id: generateSafeId('wal'),
            ownerId: user.uid,
            name: 'Dana Tampung SeaBank',
            type: 'bank',
            balance: 0,
            accountHint: 'Kantong Tampung Pelunasan Total',
            isDefault: false,
            annualYieldRate: 0,
            interestTaxRate: 20,
            lastInterestDate: '',
          };
          await upsertWallet(user.uid, createdWallet, false);
          setWallets((prev) => [...prev, createdWallet]);
          targetId = createdWallet.id;
          targetName = createdWallet.name;
        }
        const txRes = await createTransactionWithWalletSync(user.uid, {
          type: 'transfer',
          amount: sinkingFundAmount,
          category: 'Transfer',
          walletId,
          walletName: sourceWallet?.name || 'Dompet',
          targetWalletId: targetId,
          description: `Sisihkan ke ${targetName} (${payload.debt.name})`,
          rawInput: 'Dana tampung pelunasan',
          txDate: payload.paidDate,
        });
        setTransactions((prev) => [txRes.transaction, ...prev]);
        setWallets((prev) =>
          prev.map((w) => {
            if (w.id === walletId) return { ...w, balance: txRes.sourceNewBalance };
            if (w.id === targetId && typeof txRes.targetNewBalance === 'number') {
              return { ...w, balance: txRes.targetNewBalance };
            }
            return w;
          }),
        );
      }
    } else {
      const newRemaining = skipDebtDeduction
        ? payload.debt.principalRemaining
        : Math.max(0, payload.debt.principalRemaining - totalPaid);
      const linkedTxId = walletId ? generateSafeId('tx') : '';
      const chosenWallet = wallets.find((w) => w.id === walletId);
      const newPay: PaymentRecord = {
        id: generateSafeId('pay'),
        ownerId: 'local-preview',
        debtId: payload.debt.id,
        debtName: payload.debt.name,
        periodKey: payload.periodKey,
        amountPaid: payload.amountPaid,
        extraAmount: payload.extraAmount,
        paidDate: payload.paidDate,
        note: payload.note,
        walletId,
        linkedTxId,
      };
      createdPayment = newPay;
      setPayments((prev) => [...prev, newPay]);
      if (!skipDebtDeduction) {
        setDebts((prev) =>
          prev.map((d) =>
            d.id === payload.debt.id
              ? { ...d, principalRemaining: newRemaining, status: newRemaining <= 0 ? 'lunas' : 'aktif' }
              : d,
          ),
        );
      }

      const nextWallets = wallets.map((w) => ({ ...w }));
      const extraTxs: TransactionRecord[] = [];
      if (chosenWallet && linkedTxId) {
        extraTxs.push({
          id: linkedTxId,
          ownerId: 'local-preview',
          type: 'pengeluaran',
          amount: totalPaid,
          category: 'Cicilan',
          walletId: chosenWallet.id,
          walletName: chosenWallet.name,
          targetWalletId: '',
          description: `Bayar ${payload.debt.name}${payload.extraAmount > 0 ? ' (+ekstra)' : ''}`,
          rawInput: '',
          txDate: payload.paidDate,
        });
        const idx = nextWallets.findIndex((w) => w.id === chosenWallet.id);
        if (idx >= 0) {
          nextWallets[idx].balance = Math.max(0, nextWallets[idx].balance - totalPaid);
        }
      }

      if (sinkingFundAmount > 0 && chosenWallet) {
        let targetId = payload.sinkingFundTargetWalletId || '';
        let targetWalletObj = nextWallets.find((w) => w.id === targetId);
        if (!targetWalletObj || targetId === '__auto_create__') {
          targetWalletObj = {
            id: generateSafeId('wal'),
            ownerId: 'local-preview',
            name: 'Dana Tampung SeaBank',
            type: 'bank',
            balance: 0,
            accountHint: 'Kantong Tampung Pelunasan Total',
            isDefault: false,
            annualYieldRate: 0,
            interestTaxRate: 20,
            lastInterestDate: '',
          };
          nextWallets.push(targetWalletObj);
        }
        const srcIdx = nextWallets.findIndex((w) => w.id === chosenWallet.id);
        const dstIdx = nextWallets.findIndex((w) => w.id === targetWalletObj!.id);
        if (srcIdx >= 0) {
          nextWallets[srcIdx].balance = Math.max(0, nextWallets[srcIdx].balance - sinkingFundAmount);
        }
        if (dstIdx >= 0) {
          nextWallets[dstIdx].balance += sinkingFundAmount;
        }
        extraTxs.unshift({
          id: generateSafeId('tx'),
          ownerId: 'local-preview',
          type: 'transfer',
          amount: sinkingFundAmount,
          category: 'Transfer',
          walletId: chosenWallet.id,
          walletName: chosenWallet.name,
          targetWalletId: targetWalletObj.id,
          description: `Sisihkan ke ${targetWalletObj.name} (${payload.debt.name})`,
          rawInput: 'Dana tampung pelunasan',
          txDate: payload.paidDate,
        });
      }

      if (extraTxs.length > 0) {
        setTransactions((prev) => [...extraTxs, ...prev]);
        setWallets(nextWallets);
      }
    }

    showToast(
      skipDebtDeduction
        ? `Pembayaran "${payload.debt.name}" ditandai tanpa memotong sisa hutang.`
        : sinkingFundAmount > 0
        ? `Pembayaran "${payload.debt.name}" & dana tampung dicatat.`
        : walletId
        ? `Pembayaran "${payload.debt.name}" dicatat & saldo dompet diperbarui.`
        : `Pembayaran "${payload.debt.name}" dicatat.`,
      createdPayment
        ? {
            label: 'Urungkan',
            onUndo: () => handleUndoPayment(createdPayment!),
          }
        : undefined,
    );
  };

  const handleUndoPayment = async (payment: PaymentRecord) => {
    const targetDebt = debts.find((d) => d.id === payment.debtId);
    if (!targetDebt) return;
    const totalOut = payment.amountPaid + payment.extraAmount;

    if (user) {
      try {
        const res = await removePaymentAndRestoreDebt(user.uid, payment);
        setPayments((prev) => prev.filter((p) => p.id !== payment.id));
        setDebts((prev) =>
          prev.map((d) =>
            d.id === payment.debtId
              ? {
                  ...d,
                  principalRemaining: res.restoredDebtBalance,
                  status: res.restoredDebtBalance <= 0 ? 'lunas' : 'aktif',
                }
              : d,
          ),
        );
        if (payment.walletId && typeof res.restoredWalletBalance === 'number') {
          setWallets((prev) =>
            prev.map((w) =>
              w.id === payment.walletId ? { ...w, balance: res.restoredWalletBalance! } : w,
            ),
          );
        }
        if (payment.linkedTxId) {
          setTransactions((prev) => prev.filter((t) => t.id !== payment.linkedTxId));
        }
      } catch {
        showToast('Gagal membatalkan catatan pembayaran.');
        return;
      }
    } else {
      const wasNoDeduct = isNoDeductPaymentNote(payment.note);
      const restored = wasNoDeduct
        ? targetDebt.principalRemaining
        : Math.min(
            Math.max(targetDebt.principalOriginal, targetDebt.principalRemaining + totalOut),
            targetDebt.principalRemaining + totalOut,
          );
      setPayments((prev) => prev.filter((p) => p.id !== payment.id));
      if (!wasNoDeduct) {
        setDebts((prev) =>
          prev.map((d) =>
            d.id === payment.debtId
              ? { ...d, principalRemaining: restored, status: restored <= 0 ? 'lunas' : 'aktif' }
              : d,
          ),
        );
      }
      if (payment.walletId) {
        setWallets((prev) =>
          prev.map((w) =>
            w.id === payment.walletId ? { ...w, balance: w.balance + totalOut } : w,
          ),
        );
      }
      if (payment.linkedTxId) {
        setTransactions((prev) => prev.filter((t) => t.id !== payment.linkedTxId));
      }
    }
    showToast(`Pembayaran "${payment.debtName}" dibatalkan.`);
  };

  // Wallet & Transaction Handlers
  const handleSaveWallet = async (
    payload: Omit<WalletItem, 'ownerId' | 'createdAt' | 'updatedAt'>,
    isEdit: boolean,
  ) => {
    const id = isEdit && payload.id ? payload.id : generateSafeId('wal');
    const saved: WalletItem = { ...payload, id, ownerId: user?.uid ?? 'local-preview' };

    if (user) {
      await upsertWallet(user.uid, saved, isEdit);
      const refreshed = await fetchUserWallets(user.uid);
      setWallets(refreshed);
    } else {
      setWallets((prev) => {
        const cleaned = saved.isDefault ? prev.map((w) => ({ ...w, isDefault: false })) : prev;
        return isEdit
          ? cleaned.map((w) => (w.id === id ? saved : w))
          : [...cleaned, saved];
      });
    }
    showToast(isEdit ? 'Dompet diperbarui.' : 'Dompet baru ditambahkan.');
  };

  const handleDeleteWallet = async (wallet: WalletItem) => {
    if (user) {
      try {
        await removeWallet(user.uid, wallet.id);
      } catch {
        showToast('Gagal menghapus dompet.');
        return;
      }
    }
    setWallets((prev) => prev.filter((w) => w.id !== wallet.id));
    showToast(`Dompet "${wallet.name}" dihapus.`);
  };

  const handleAddTransaction = async (
    tx: Omit<TransactionRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    options?: { markInterestDate?: string },
  ) => {
    const sourceWallet = wallets.find((w) => w.id === tx.walletId);
    if (!sourceWallet) return;

    const targetWallet =
      tx.type === 'transfer' && tx.targetWalletId
        ? wallets.find((w) => w.id === tx.targetWalletId)
        : undefined;
    const interestDate = options?.markInterestDate;

    if (user) {
      const res = await createTransactionWithWalletSync(user.uid, tx, options);
      setTransactions((prev) => [res.transaction, ...prev]);
      setWallets((prev) =>
        prev.map((w) => {
          if (w.id === sourceWallet.id) {
            return {
              ...w,
              balance: res.sourceNewBalance,
              ...(interestDate ? { lastInterestDate: interestDate } : {}),
            };
          }
          if (targetWallet && w.id === targetWallet.id && typeof res.targetNewBalance === 'number') {
            return { ...w, balance: res.targetNewBalance };
          }
          return w;
        }),
      );
    } else {
      const sourceNewBalance =
        tx.type === 'pemasukan'
          ? sourceWallet.balance + tx.amount
          : Math.max(0, sourceWallet.balance - tx.amount);
      const targetNewBalance =
        targetWallet && tx.type === 'transfer'
          ? targetWallet.balance + tx.amount
          : undefined;
      const created: TransactionRecord = {
        ...tx,
        id: generateSafeId('tx'),
        ownerId: 'local-preview',
      };
      setTransactions((prev) => [created, ...prev]);
      setWallets((prev) =>
        prev.map((w) => {
          if (w.id === sourceWallet.id) {
            return {
              ...w,
              balance: sourceNewBalance,
              ...(interestDate ? { lastInterestDate: interestDate } : {}),
            };
          }
          if (targetWallet && w.id === targetWallet.id && typeof targetNewBalance === 'number') {
            return { ...w, balance: targetNewBalance };
          }
          return w;
        }),
      );
    }

    showToast(
      interestDate
        ? `Bunga harian ${sourceWallet.name} dicatat & saldo diperbarui.`
        : tx.type === 'pemasukan'
        ? `Pemasukan "${tx.description}" ditambahkan.`
        : tx.type === 'transfer'
        ? 'Transfer dicatat.'
        : `Pengeluaran "${tx.description}" ditambahkan.`,
    );
  };

  const handleAddTransactionsBatch = async (
    txs: Omit<TransactionRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[],
    successLabel?: string,
  ) => {
    if (txs.length === 0) return;
    if (user) {
      const created: TransactionRecord[] = [];
      const latestBalance = new Map<string, number>();
      for (const tx of txs) {
        const res = await createTransactionWithWalletSync(user.uid, tx);
        created.unshift(res.transaction);
        latestBalance.set(tx.walletId, res.sourceNewBalance);
        if (tx.type === 'transfer' && tx.targetWalletId && typeof res.targetNewBalance === 'number') {
          latestBalance.set(tx.targetWalletId, res.targetNewBalance);
        }
      }
      setTransactions((prev) => [...created, ...prev]);
      setWallets((prev) =>
        prev.map((w) =>
          latestBalance.has(w.id) ? { ...w, balance: latestBalance.get(w.id)! } : w,
        ),
      );
    } else {
      const balanceMap = new Map(wallets.map((w) => [w.id, w.balance]));
      const created: TransactionRecord[] = [];
      for (const tx of txs) {
        const srcBal = balanceMap.get(tx.walletId);
        if (srcBal === undefined) continue;
        const nextSrc =
          tx.type === 'pemasukan'
            ? srcBal + tx.amount
            : Math.max(0, srcBal - tx.amount);
        balanceMap.set(tx.walletId, nextSrc);
        if (tx.type === 'transfer' && tx.targetWalletId) {
          const dstBal = balanceMap.get(tx.targetWalletId);
          if (dstBal !== undefined) {
            balanceMap.set(tx.targetWalletId, dstBal + tx.amount);
          }
        }
        created.unshift({
          ...tx,
          id: generateSafeId('tx'),
          ownerId: 'local-preview',
        });
      }
      setTransactions((prev) => [...created, ...prev]);
      setWallets((prev) =>
        prev.map((w) => (balanceMap.has(w.id) ? { ...w, balance: balanceMap.get(w.id)! } : w)),
      );
    }
    showToast(successLabel ?? `${txs.length} transaksi berhasil dicatat.`);
  };

  const handleApplySurvivalDraws = async (payload: {
    draws: PlannedSourceDraw[];
    walletId: string;
  }) => {
    const targetWallet = wallets.find((w) => w.id === payload.walletId) ?? wallets[0];
    if (!targetWallet || payload.draws.length === 0) return;

    const dueDay = Math.min(28, Math.max(1, Number(todayDateStr.slice(8, 10)) || 25));
    const totalNet = payload.draws.reduce((s, d) => s + d.netCashDisbursed, 0);

    for (const d of payload.draws) {
      await handleSaveDebt(
        {
          id: '',
          name: `${d.sourceName} (Bertahan)`,
          category: 'pinjaman',
          principalOriginal: d.principalDrawn,
          principalRemaining: d.principalDrawn,
          monthlyPayment: d.monthlyInstallment,
          annualInterestRate: Number((d.monthlyRatePct * 12).toFixed(2)),
          interestType: 'flat',
          adminFeeMonthly: 0,
          tenorMonths: d.tenorMonths,
          tenorStartDate: todayDateStr,
          tenorEndDate: calculateTenorEndDate(todayDateStr, d.tenorMonths),
          dueDay,
          notes: `Penarikan terencana untuk bertahan hidup · cair ${d.netCashDisbursed}`,
          status: 'aktif',
          paymentPriority: 'utama',
          deferredReason: '',
        },
        false,
      );
    }

    await handleAddTransaction({
      type: 'pemasukan',
      amount: totalNet,
      category: 'Pinjaman Bertahan',
      walletId: targetWallet.id,
      walletName: targetWallet.name,
      targetWalletId: '',
      description: `Pencairan ${payload.draws.map((d) => d.sourceName).join(' + ')}`,
      rawInput: 'Rencana bertahan hidup',
      txDate: todayDateStr,
    });

    showToast(
      `${payload.draws.length} pinjaman masuk Daftar Hutang & dana cair masuk ke ${targetWallet.name}.`,
    );
  };

  const handlePayWeeklyBatch = async (batchDebts: DebtItem[], walletId: string) => {
    if (batchDebts.length === 0) return;
    for (const d of batchDebts) {
      await handleConfirmPayment({
        debt: d,
        periodKey: currentPeriodKey,
        amountPaid: Math.min(d.principalRemaining, d.monthlyPayment),
        extraAmount: 0,
        paidDate: todayDateStr,
        note: 'Pelunasan cepat tagihan minggu ini',
        walletId: walletId || undefined,
      });
    }
    showToast(`${batchDebts.length} tagihan minggu ini berhasil dicatat lunas.`);
  };

  const handleEditTransaction = async (
    oldTx: TransactionRecord,
    patch: { amount: number; category: string; description: string; txDate: string },
  ) => {
    const delta = patch.amount - oldTx.amount;
    if (user) {
      const res = await updateTransactionWithWalletSync(user.uid, oldTx, patch);
      setTransactions((prev) =>
        prev.map((t) => (t.id === oldTx.id ? res.updatedTx : t)),
      );
      setWallets((prev) =>
        prev.map((w) => {
          if (w.id === oldTx.walletId && typeof res.sourceNewBalance === 'number') {
            return { ...w, balance: res.sourceNewBalance };
          }
          if (
            oldTx.type === 'transfer' &&
            oldTx.targetWalletId &&
            w.id === oldTx.targetWalletId &&
            typeof res.targetNewBalance === 'number'
          ) {
            return { ...w, balance: res.targetNewBalance };
          }
          return w;
        }),
      );
    } else {
      const updatedTx: TransactionRecord = { ...oldTx, ...patch };
      setTransactions((prev) =>
        prev.map((t) => (t.id === oldTx.id ? updatedTx : t)),
      );
      if (delta !== 0) {
        setWallets((prev) =>
          prev.map((w) => {
            if (w.id === oldTx.walletId) {
              return {
                ...w,
                balance: Math.max(
                  0,
                  oldTx.type === 'pemasukan' ? w.balance + delta : w.balance - delta,
                ),
              };
            }
            if (oldTx.type === 'transfer' && w.id === oldTx.targetWalletId) {
              return { ...w, balance: Math.max(0, w.balance + delta) };
            }
            return w;
          }),
        );
      }
    }
    showToast(`Transaksi "${patch.description}" diperbarui.`);
  };

  const handleDeleteTransaction = async (tx: TransactionRecord) => {
    const sourceWallet = wallets.find((w) => w.id === tx.walletId);
    const targetWallet =
      tx.type === 'transfer' && tx.targetWalletId
        ? wallets.find((w) => w.id === tx.targetWalletId)
        : undefined;

    if (user) {
      try {
        const res = await removeTransactionWithWalletRestore(user.uid, tx);
        setTransactions((prev) => prev.filter((t) => t.id !== tx.id));
        setWallets((prev) =>
          prev.map((w) => {
            if (sourceWallet && w.id === sourceWallet.id && typeof res.sourceRestoredBalance === 'number') {
              return { ...w, balance: res.sourceRestoredBalance };
            }
            if (targetWallet && w.id === targetWallet.id && typeof res.targetRestoredBalance === 'number') {
              return { ...w, balance: res.targetRestoredBalance };
            }
            return w;
          }),
        );
      } catch {
        showToast('Gagal menghapus transaksi.');
        return;
      }
    } else {
      const sourceRestored = sourceWallet
        ? tx.type === 'pemasukan'
          ? Math.max(0, sourceWallet.balance - tx.amount)
          : sourceWallet.balance + tx.amount
        : undefined;
      const targetRestored = targetWallet
        ? Math.max(0, targetWallet.balance - tx.amount)
        : undefined;
      setTransactions((prev) => prev.filter((t) => t.id !== tx.id));
      setWallets((prev) =>
        prev.map((w) => {
          if (sourceWallet && w.id === sourceWallet.id && typeof sourceRestored === 'number') {
            return { ...w, balance: sourceRestored };
          }
          if (targetWallet && w.id === targetWallet.id && typeof targetRestored === 'number') {
            return { ...w, balance: targetRestored };
          }
          return w;
        }),
      );
    }
    showToast(`Transaksi "${tx.description}" dihapus & saldo dikembalikan.`, {
      label: 'Urungkan',
      onUndo: () =>
        handleAddTransaction({
          type: tx.type,
          amount: tx.amount,
          category: tx.category,
          walletId: tx.walletId,
          walletName: tx.walletName,
          targetWalletId: tx.targetWalletId,
          description: tx.description,
          rawInput: tx.rawInput,
          txDate: tx.txDate,
        }),
    });
  };

  const handleImportBackup = async (backup: NormalizedBackup) => {
    if (user) {
      await importUserBackup(user.uid, backup, settingsExistInDb);
      await reloadUserData(user.uid);
    } else {
      if (backup.settings) {
        setSettings((prev) => ({ ...prev, ...backup.settings }));
      }
      if (backup.wallets.length > 0) {
        setWallets(backup.wallets.map((w) => ({ ...w, ownerId: 'local-preview' })));
      }
      if (backup.debts.length > 0) {
        setDebts(backup.debts.map((d) => ({ ...d, ownerId: 'local-preview' })));
      }
      if (backup.transactions.length > 0) {
        setTransactions(backup.transactions.map((t) => ({ ...t, ownerId: 'local-preview' })));
      }
      if (backup.payments.length > 0) {
        setPayments(backup.payments.map((p) => ({ ...p, ownerId: 'local-preview' })));
      }
    }
    showToast('Data cadangan JSON berhasil dipulihkan.');
  };

  const handleDeleteAllData = async () => {
    if (!user) return;
    await deleteAllUserData(user.uid);
    clearPinLock();
    setPinConfig(null);
    setIsLocked(false);
    setSettingsExistInDb(false);
    await handleSignOut();
    showToast('Seluruh data akun berhasil dihapus permanen.');
  };

  const handleCompleteOnboarding = async (payload: OnboardingResultPayload) => {
    if (user) {
      await completeOnboardingSetup(user.uid, {
        settings: payload.settings,
        wallets: payload.wallets,
        debts: payload.debts,
        settingsExist: settingsExistInDb,
        replaceCollections: payload.replaceCollections,
      });
      await reloadUserData(user.uid);
    } else {
      setSettings({ ...payload.settings, ownerId: 'local-preview' });
      setWallets(payload.wallets.map((w) => ({ ...w, ownerId: 'local-preview' })));
      setDebts(payload.debts.map((d) => ({ ...d, ownerId: 'local-preview' })));
      setPayments([]);
      setTransactions([]);
    }
    setShowOnboarding(false);
    setActiveTab('ringkasan');
    if (typeof window !== 'undefined' && window.location.hash === '#setup') {
      window.history.replaceState(null, '', '#pratinjau');
    }
    showToast(
      payload.settings.displayName
        ? `Selamat datang, ${payload.settings.displayName}! Pengaturan awal selesai.`
        : 'Pengaturan awal berhasil disimpan.',
    );
  };

  const handleLoadSampleAndSkipOnboarding = async () => {
    if (user) {
      await handleLoadSampleData();
    } else {
      setDebts(buildSampleDebts());
      setPayments(buildSamplePayments());
      setWallets(buildSampleWallets());
      setTransactions(buildSampleTransactions());
      setSettings(DEFAULT_SETTINGS);
    }
    setShowOnboarding(false);
    setActiveTab('ringkasan');
  };

  const handleLoadSampleData = async () => {
    if (!user) return;
    setLoadingData(true);
    try {
      await seedSampleDataForUser(
        user.uid,
        buildSampleDebts(user.uid),
        buildSampleWallets(user.uid),
        {
          monthlySalary: DEFAULT_SETTINGS.monthlySalary,
          additionalIncome: DEFAULT_SETTINGS.additionalIncome,
          additionalIncomeDay: DEFAULT_SETTINGS.additionalIncomeDay ?? 10,
          livingExpenses: DEFAULT_SETTINGS.livingExpenses,
          emergencySavings: DEFAULT_SETTINGS.emergencySavings,
          extraMonthlyBudget: DEFAULT_SETTINGS.extraMonthlyBudget,
          strategy: DEFAULT_SETTINGS.strategy,
          reminderLeadDays: DEFAULT_SETTINGS.reminderLeadDays,
          remindersEnabled: DEFAULT_SETTINGS.remindersEnabled,
          browserNotifyEnabled: false,
          paydayDay: DEFAULT_SETTINGS.paydayDay,
          dailyReminderEnabled: DEFAULT_SETTINGS.dailyReminderEnabled,
          dailyReminderTime: DEFAULT_SETTINGS.dailyReminderTime,
          dailyBudgetTarget: DEFAULT_SETTINGS.dailyBudgetTarget,
          emergencyFundGoal: DEFAULT_SETTINGS.emergencyFundGoal ?? 25_200_000,
          emergencyFundCurrent: DEFAULT_SETTINGS.emergencyFundCurrent ?? 8_450_000,
          displayName: user.displayName?.split(' ')[0] || DEFAULT_SETTINGS.displayName,
          age: DEFAULT_SETTINGS.age,
          occupationStatus: DEFAULT_SETTINGS.occupationStatus,
          maritalStatus: DEFAULT_SETTINGS.maritalStatus,
          primaryGoal: DEFAULT_SETTINGS.primaryGoal,
          onboardingCompleted: true,
          schemaVersion: CURRENT_SCHEMA_VERSION,
        },
      );
      await reloadUserData(user.uid);
      showToast('Contoh data hutang & dompet berhasil dimuat.');
    } catch {
      showToast('Gagal memuat contoh data.');
    } finally {
      setLoadingData(false);
    }
  };

  const handleNavigate = (tab: AppTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F8F7] text-[#111C18] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="text-2xl font-bold tracking-tight text-[#0F5132]">Lunasi</p>
          <p className="text-xs text-[#73847C]">Memeriksa sesi akun...</p>
        </div>
      </div>
    );
  }

  if (pinConfig && isLocked && (user || enteredDemo)) {
    return (
      <PinLockScreen
        config={pinConfig}
        onUnlock={() => setIsLocked(false)}
        onResetAndSignOut={handleResetPinAndSignOut}
      />
    );
  }

  if (!user && !enteredDemo) {
    if (publicView === 'login') {
      return (
        <>
          <LoginView
            isDark={theme === 'dark'}
            onToggleTheme={toggleTheme}
            onBackHome={() => goToPublicView('home')}
            onSignIn={handleSignInFromPage}
            onEnterDemo={handleEnterDemo}
          />
          <OfflineIndicator />
        </>
      );
    }
    return (
      <>
        <HomeView
          isDark={theme === 'dark'}
          onToggleTheme={toggleTheme}
          onGoToLogin={() => goToPublicView('login')}
          onEnterDemo={handleEnterDemo}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (showOnboarding && !loadingData) {
    return (
      <>
        <OnboardingWizard
          initialSettings={settings}
          initialWallets={wallets}
          initialDebts={debts}
          suggestedName={user?.displayName ?? ''}
          isDark={theme === 'dark'}
          isRerun={Boolean(settings.onboardingCompleted)}
          onToggleTheme={toggleTheme}
          onComplete={handleCompleteOnboarding}
          onCancel={
            settings.onboardingCompleted ? () => setShowOnboarding(false) : undefined
          }
          onLoadSampleAndSkip={
            !settings.onboardingCompleted ? handleLoadSampleAndSkipOnboarding : undefined
          }
        />
        <OfflineIndicator />
      </>
    );
  }

  const deletingDebtPaymentCount = deletingDebt
    ? payments.filter((p) => p.debtId === deletingDebt.id).length
    : 0;

  return (
    <div className="min-h-screen flex bg-[#F6F8F7] text-[#111C18] print:block print:bg-white">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 bg-white border-r border-[#E0E6E3] print:hidden">
        <div className="h-16 px-6 flex items-center border-b border-[#EEF2F0]">
          <button
            type="button"
            onClick={() => handleNavigate('ringkasan')}
            className="text-xl font-bold tracking-tight text-[#0F5132] whitespace-nowrap"
          >
            Lunasi
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Menu utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#E6F2EC] text-[#0F5132]'
                    : 'text-[#52635B] hover:bg-[#F6F8F7] hover:text-[#111C18]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {item.id === 'pengingat' && urgentCount > 0 && settings.remindersEnabled && (
                  <span className="text-xs font-mono tabular-nums font-semibold text-[#92400E]">
                    {urgentCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#EEF2F0] space-y-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => (user ? setAuthModalOpen(true) : goToPublicView('login'))}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg transition-colors whitespace-nowrap"
          >
            {user ? (
              <>
                <UserCircle2 className="w-4 h-4 text-[#0F5132] shrink-0" />
                <span className="truncate">{user.displayName || 'Akun Saya'}</span>
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4 shrink-0" />
                <span>Masuk dengan Google</span>
              </>
            )}
          </button>
          {!user && (
            <div className="flex items-center justify-between gap-2 px-1">
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="py-1 text-[11px] font-medium text-[#52635B] hover:text-[#111C18] transition-colors"
              >
                Data & PIN
              </button>
              <button
                type="button"
                onClick={() => goToPublicView('home')}
                className="py-1 text-[11px] font-medium text-[#73847C] hover:text-[#111C18] transition-colors"
              >
                Beranda
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/30" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-64 max-w-[82vw] bg-white h-full flex flex-col border-r border-[#E0E6E3]">
            <div className="h-14 px-5 flex items-center justify-between border-b border-[#EEF2F0]">
              <span className="text-lg font-bold tracking-tight text-[#0F5132]">Lunasi</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
                className="p-2 text-[#52635B] rounded-lg hover:bg-[#EEF2F0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Menu seluler">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg ${
                      active ? 'bg-[#E6F2EC] text-[#0F5132]' : 'text-[#52635B]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {item.id === 'pengingat' && urgentCount > 0 && (
                      <span className="text-xs font-mono font-semibold text-[#92400E]">
                        {urgentCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#EEF2F0] space-y-2">
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAuthModalOpen(true);
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-[#111C18] bg-[#EEF2F0] rounded-lg"
              >
                {user ? (
                  <>
                    <UserCircle2 className="w-4 h-4 text-[#0F5132]" />
                    <span className="truncate">{user.displayName || 'Akun Saya'}</span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" />
                    <span>Akun, Data & PIN</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0 print:pl-0 print:hidden">
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-[#E0E6E3] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 text-[#52635B] hover:text-[#111C18] rounded-lg hover:bg-[#EEF2F0]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-lg font-semibold text-[#111C18] truncate">
              <span className="sm:hidden">{MOBILE_VIEW_TITLES[activeTab]}</span>
              <span className="hidden sm:inline">{VIEW_TITLES[activeTab]}</span>
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
              title={theme === 'dark' ? 'Mode terang' : 'Mode gelap'}
              className="p-2 text-[#52635B] hover:text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              aria-label="Tambah Hutang"
              onClick={() => {
                setEditingDebt(null);
                setDebtModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah<span className="hidden sm:inline"> Hutang</span></span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {loadingData ? (
            <div className="space-y-4">
              <div className="h-44 bg-white border border-[#E0E6E3] rounded-xl animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-24 bg-white border border-[#E0E6E3] rounded-xl animate-pulse" />
                ))}
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'ringkasan' && (
                <OverviewView
                  debts={debts}
                  wallets={wallets}
                  todayTxCount={todayTxCount}
                  dailyBudget={dailyBudget}
                  spending={spending}
                  milestones={milestones}
                  settings={settings}
                  currentPeriodKey={currentPeriodKey}
                  reminders={reminders}
                  comparison={comparison}
                  isPreviewMode={!user}
                  isSignedIn={Boolean(user)}
                  isDark={theme === 'dark'}
                  onNavigate={handleNavigate}
                  onAddDebt={() => {
                    setEditingDebt(null);
                    setDebtModalOpen(true);
                  }}
                  onPayDebt={(d) => {
                    setSelectedPeriodKey(currentPeriodKey);
                    setPayingDebt(d);
                  }}
                  onLoadSampleData={handleLoadSampleData}
                />
              )}

              {activeTab === 'dompet' && (
                <WalletChatView
                  wallets={wallets}
                  transactions={transactions}
                  spending={spending}
                  persistenceKey={user?.uid ?? 'local-preview'}
                  isDark={theme === 'dark'}
                  onSaveWallet={handleSaveWallet}
                  onDeleteWallet={handleDeleteWallet}
                  onAddTransaction={handleAddTransaction}
                  onAddTransactionsBatch={handleAddTransactionsBatch}
                  onEditTransaction={handleEditTransaction}
                  onDeleteTransaction={handleDeleteTransaction}
                />
              )}

              {activeTab === 'hutang' && (
                <DebtsView
                  debts={debts}
                  payments={payments}
                  selectedPeriodKey={selectedPeriodKey}
                  currentPeriodKey={currentPeriodKey}
                  onChangePeriod={setSelectedPeriodKey}
                  onAddDebt={() => {
                    setEditingDebt(null);
                    setDebtModalOpen(true);
                  }}
                  onEditDebt={(d) => {
                    setEditingDebt(d);
                    setDebtModalOpen(true);
                  }}
                  onDeleteDebt={(d) => setDeletingDebt(d)}
                  onPayDebt={(d) => setPayingDebt(d)}
                  onAdjustPrepaid={(d) => setPrepaidDebt(d)}
                  onUndoPayment={handleUndoPayment}
                  onOpenReport={() => setReportModalOpen(true)}
                />
              )}

              {activeTab === 'simulasi' && (
                <SimulationView
                  debts={debts}
                  wallets={wallets}
                  settings={settings}
                  currentPeriodKey={currentPeriodKey}
                  persistenceKey={user?.uid ?? 'local-preview'}
                  isDark={theme === 'dark'}
                  onUpdateSettings={handleUpdateSettings}
                  onOpenReport={() => setReportModalOpen(true)}
                  onApplySurvivalDraws={handleApplySurvivalDraws}
                />
              )}

              {activeTab === 'strategi' && (
                <StrategyView
                  plan={antiSqueezePlan}
                  settings={settings}
                  onUpdateSettings={handleUpdateSettings}
                  onNavigate={handleNavigate}
                />
              )}

              {activeTab === 'pengingat' && (
                <RemindersView
                  reminders={reminders}
                  wallets={wallets}
                  todayTxCount={todayTxCount}
                  settings={settings}
                  currentPeriodKey={currentPeriodKey}
                  onUpdateSettings={handleUpdateSettings}
                  onPayDebt={(d) => {
                    setSelectedPeriodKey(currentPeriodKey);
                    setPayingDebt(d);
                  }}
                  onPayWeeklyBatch={handlePayWeeklyBatch}
                  onNavigate={handleNavigate}
                />
              )}

              {activeTab === 'tips' && (
                <TipsView tips={tips} onNavigate={handleNavigate} />
              )}
            </>
          )}
        </main>
      </div>

      {/* Add/Edit Debt Modal */}
      <DebtFormModal
        open={debtModalOpen}
        editingDebt={editingDebt}
        onClose={() => {
          setDebtModalOpen(false);
          setEditingDebt(null);
        }}
        onSave={handleSaveDebt}
      />

      {/* Record Monthly Payment Modal */}
      <PaymentModal
        open={Boolean(payingDebt)}
        debt={payingDebt}
        wallets={wallets}
        periodKey={selectedPeriodKey}
        onClose={() => setPayingDebt(null)}
        onConfirm={handleConfirmPayment}
      />

      {/* Prepaid / Advance Payment & Remaining Tenor Modal */}
      <PrepaidAdjustModal
        open={Boolean(prepaidDebt)}
        debt={prepaidDebt}
        onClose={() => setPrepaidDebt(null)}
        onSave={handleSavePrepaidAdjust}
      />

      {/* Creditor Payment Plan Report Preview & Export Modal */}
      <PaymentPlanReportModal
        open={reportModalOpen}
        debts={debts}
        settings={settings}
        onClose={() => setReportModalOpen(false)}
      />

      {/* Account, Backup, CSV, PIN & Privacy Modal */}
      <AuthModal
        open={authModalOpen}
        user={user}
        debts={debts}
        payments={payments}
        wallets={wallets}
        transactions={transactions}
        settings={settings}
        pinConfig={pinConfig}
        onClose={() => setAuthModalOpen(false)}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onLoadSampleData={handleLoadSampleData}
        onImportBackup={handleImportBackup}
        onDeleteAllData={handleDeleteAllData}
        onPinConfigChange={(cfg) => {
          setPinConfig(cfg);
          if (!cfg) setIsLocked(false);
        }}
        onLockNow={() => {
          if (pinConfig) setIsLocked(true);
        }}
        onOpenOnboarding={() => {
          setAuthModalOpen(false);
          setShowOnboarding(true);
        }}
      />

      {/* Delete Debt Confirmation Dialog */}
      {deletingDebt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
          {...deleteDebtBackdrop}
        >
          <div className="w-full max-w-sm bg-white border border-[#E0E6E3] rounded-xl p-6 space-y-4">
            <h2 id="delete-modal-title" className="text-base font-semibold text-[#111C18]">
              Hapus catatan hutang?
            </h2>
            <p className="text-sm text-[#52635B] leading-relaxed">
              Hutang <strong>{deletingDebt.name}</strong> akan dihapus dari daftar aktif Anda.
            </p>
            {deletingDebtPaymentCount > 0 && (
              <div className="px-3.5 py-2.5 text-xs text-[#92400E] bg-[#FEF3C7] rounded-lg">
                Hutang ini memiliki <strong>{deletingDebtPaymentCount} riwayat pembayaran</strong> yang tercatat.
              </div>
            )}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingDebt(null)}
                className="px-4 py-2 text-sm font-medium text-[#52635B] hover:bg-[#EEF2F0] rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteDebt}
                className="px-4 py-2 text-sm font-medium text-white bg-[#991B1B] hover:bg-[#7F1D1D] rounded-lg"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi cepat seluler"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-sm border-t border-[#E0E6E3] grid grid-cols-5 h-16 px-1 print:hidden"
      >
        {(
          [
            { id: 'ringkasan', label: 'Beranda', icon: LayoutDashboard },
            { id: 'dompet', label: 'Dompet', icon: Wallet },
            { id: 'hutang', label: 'Hutang', icon: ReceiptText },
            { id: 'simulasi', label: 'Simulasi', icon: Calculator },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                active ? 'text-[#0F5132]' : 'text-[#73847C]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Buka menu lainnya"
          className="relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[#73847C] transition-colors"
        >
          <Menu className="w-5 h-5" />
          <span>Lainnya</span>
          {urgentCount > 0 && settings.remindersEnabled && (
            <span className="absolute top-1.5 right-[22%] min-w-[16px] h-4 px-1 rounded-full bg-[#B45309] text-white text-[10px] font-mono leading-4 text-center">
              {urgentCount}
            </span>
          )}
        </button>
      </nav>

      {/* Offline Status Pill */}
      <OfflineIndicator />

      {/* Toast with optional Undo */}
      {toast && (
        <div
          role="status"
          data-testid="app-toast"
          className="fixed bottom-20 lg:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 flex items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-white bg-[#111C18] rounded-xl shadow-lg print:hidden"
        >
          <span>{toast.message}</span>
          <div className="flex items-center gap-2 shrink-0">
            {toast.onUndo && (
              <button
                type="button"
                data-testid="toast-undo-btn"
                onClick={async () => {
                  const fn = toast.onUndo;
                  setToast(null);
                  if (fn) await fn();
                }}
                className="px-2.5 py-1 text-xs font-semibold text-[#111C18] bg-[#6ED9A6] hover:bg-[#95E3BD] rounded-md transition-colors whitespace-nowrap"
              >
                {toast.undoLabel || 'Urungkan'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Tutup notifikasi"
              className="p-0.5 text-white/70 hover:text-white rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LunasiApp />
    </ErrorBoundary>
  );
}
