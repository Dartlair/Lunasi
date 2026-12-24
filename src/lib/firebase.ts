import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  CURRENT_SCHEMA_VERSION,
  DebtItem,
  PaymentRecord,
  TransactionRecord,
  UserSettings,
  VALIDATION_LIMITS,
  WalletItem,
} from '../types';
import { migrateDebt, migrateUserSettings } from '../utils/schemaMigration';
import type { NormalizedBackup } from '../utils/exportImport';

const app = initializeApp(firebaseConfig);

let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    firebaseConfig.firestoreDatabaseId,
  );
} catch {
  // Fallback when IndexedDB persistent cache is unavailable (e.g., restricted browsing mode)
  firestoreInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

export const db = firestoreInstance;
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
}

/**
 * Logs operation errors without emitting sensitive user identifiers (email/UID) to browser logs.
 */
export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const message = error instanceof Error ? error.message : String(error);
  const safePath = path ? path.replace(/^users\/[^/]+/, 'users/[redacted]') : null;
  const errInfo: FirestoreErrorInfo = {
    error: message,
    operationType,
    path: safePath,
  };
  console.error('Firestore Error:', errInfo);
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore sedang dalam mode offline; menggunakan cache lokal.');
    }
  }
}

function clampNumber(val: number, min: number, max: number, integer = false): number {
  const safe = Number.isFinite(val) ? val : min;
  const clamped = Math.min(max, Math.max(min, safe));
  return integer ? Math.round(clamped) : Math.round(clamped * 100) / 100;
}

function sanitizeText(val: string, maxLength: number): string {
  return String(val ?? '').trim().slice(0, maxLength);
}

function sanitizeOptionalDate(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(trimmed) ? trimmed : '';
}

export function generateSafeId(prefix: string): string {
  let rand = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(8);
    crypto.getRandomValues(buf);
    rand = Array.from(buf, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12);
  } else {
    rand = Math.random().toString(36).slice(2, 10);
  }
  const ts = Date.now().toString(36);
  const raw = `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
  return raw.slice(0, VALIDATION_LIMITS.maxIdLength);
}

export async function fetchUserSettings(uid: string): Promise<UserSettings | null> {
  const path = `users/${uid}/profile/settings`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'profile', 'settings'));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<UserSettings> & Record<string, unknown>;
    return migrateUserSettings(data, uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserSettings(
  uid: string,
  settings: Omit<UserSettings, 'ownerId' | 'createdAt' | 'updatedAt'>,
  isExisting: boolean,
): Promise<void> {
  const path = `users/${uid}/profile/settings`;
  const lead = (VALIDATION_LIMITS.allowedLeadDays as readonly number[]).includes(
    settings.reminderLeadDays,
  )
    ? settings.reminderLeadDays
    : 7;
  const safeTime = VALIDATION_LIMITS.timePattern.test(settings.dailyReminderTime)
    ? settings.dailyReminderTime
    : '20:00';

  const basePayload = {
    monthlySalary: clampNumber(settings.monthlySalary, 0, VALIDATION_LIMITS.maxSalaryField),
    additionalIncome: clampNumber(settings.additionalIncome, 0, VALIDATION_LIMITS.maxSalaryField),
    additionalIncomeDay: clampNumber(settings.additionalIncomeDay ?? settings.paydayDay ?? 25, 1, 31, true),
    livingExpenses: clampNumber(settings.livingExpenses, 0, VALIDATION_LIMITS.maxSalaryField),
    emergencySavings: clampNumber(settings.emergencySavings, 0, VALIDATION_LIMITS.maxSalaryField),
    extraMonthlyBudget: clampNumber(settings.extraMonthlyBudget, 0, VALIDATION_LIMITS.maxSalaryField),
    strategy: settings.strategy === 'snowball' ? 'snowball' : 'avalanche',
    reminderLeadDays: lead,
    remindersEnabled: Boolean(settings.remindersEnabled),
    browserNotifyEnabled: Boolean(settings.browserNotifyEnabled),
    paydayDay: clampNumber(settings.paydayDay, 1, 31, true),
    dailyReminderEnabled: Boolean(settings.dailyReminderEnabled),
    dailyReminderTime: safeTime,
    dailyBudgetTarget: clampNumber(settings.dailyBudgetTarget, 0, 1_000_000_000),
    emergencyFundGoal: clampNumber(settings.emergencyFundGoal ?? 0, 0, VALIDATION_LIMITS.maxPrincipal),
    emergencyFundCurrent: clampNumber(settings.emergencyFundCurrent ?? 0, 0, VALIDATION_LIMITS.maxPrincipal),
    displayName: sanitizeText(settings.displayName ?? '', 60),
    age: clampNumber(settings.age ?? 0, 0, 120, true),
    occupationStatus: settings.occupationStatus ?? 'karyawan',
    maritalStatus: settings.maritalStatus ?? 'lajang',
    primaryGoal: settings.primaryGoal ?? 'bebas_hutang_cepat',
    onboardingCompleted: Boolean(settings.onboardingCompleted),
    schemaVersion: CURRENT_SCHEMA_VERSION,
  };

  try {
    const ref = doc(db, 'users', uid, 'profile', 'settings');
    if (isExisting) {
      await updateDoc(ref, {
        ...basePayload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...basePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isExisting ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function fetchUserDebts(uid: string): Promise<DebtItem[]> {
  const path = `users/${uid}/debts`;
  try {
    const q = query(
      collection(db, 'users', uid, 'debts'),
      where('ownerId', '==', uid),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      migrateDebt({ ...(d.data() as Record<string, unknown>), id: d.id }, uid),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertDebt(
  uid: string,
  debt: Omit<DebtItem, 'ownerId' | 'createdAt' | 'updatedAt'>,
  isEdit: boolean,
): Promise<void> {
  const safeId = debt.id && VALIDATION_LIMITS.idPattern.test(debt.id) ? debt.id : generateSafeId('debt');
  const path = `users/${uid}/debts/${safeId}`;
  const remaining = clampNumber(debt.principalRemaining, 0, VALIDATION_LIMITS.maxPrincipal);
  const original = Math.max(
    remaining,
    clampNumber(debt.principalOriginal, 1, VALIDATION_LIMITS.maxPrincipal),
  );
  const payload = {
    name: sanitizeText(debt.name, VALIDATION_LIMITS.maxDebtNameLength) || 'Hutang',
    category: debt.category,
    principalOriginal: original,
    principalRemaining: remaining,
    monthlyPayment: clampNumber(debt.monthlyPayment, 1, VALIDATION_LIMITS.maxMonthlyPayment),
    annualInterestRate: clampNumber(debt.annualInterestRate, 0, VALIDATION_LIMITS.maxInterestRate),
    interestType: debt.interestType === 'flat' ? 'flat' : 'efektif',
    adminFeeMonthly: clampNumber(debt.adminFeeMonthly ?? 0, 0, 50_000_000),
    tenorMonths: clampNumber(debt.tenorMonths ?? 0, 0, 600, true),
    tenorStartDate: sanitizeOptionalDate(debt.tenorStartDate),
    tenorEndDate: sanitizeOptionalDate(debt.tenorEndDate),
    dueDay: clampNumber(debt.dueDay, VALIDATION_LIMITS.minDueDay, VALIDATION_LIMITS.maxDueDay, true),
    notes: sanitizeText(debt.notes, VALIDATION_LIMITS.maxDebtNotesLength),
    status: remaining <= 0 ? 'lunas' : debt.status,
    paymentPriority: debt.paymentPriority === 'ditunda' ? 'ditunda' : 'utama',
    deferredReason: sanitizeText(debt.deferredReason ?? '', 200),
  };

  try {
    const ref = doc(db, 'users', uid, 'debts', safeId);
    if (isEdit) {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isEdit ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function removeDebt(uid: string, debtId: string): Promise<void> {
  const path = `users/${uid}/debts/${debtId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'debts', debtId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserPayments(uid: string): Promise<PaymentRecord[]> {
  const path = `users/${uid}/payments`;
  try {
    const q = query(
      collection(db, 'users', uid, 'payments'),
      where('ownerId', '==', uid),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<PaymentRecord, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Atomically records a debt payment and optionally deducts from the chosen wallet
 * inside a Firestore transaction to prevent concurrent overwrite across devices.
 */
export async function recordDebtPayment(
  uid: string,
  payment: Omit<PaymentRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  options?: { skipDebtDeduction?: boolean },
): Promise<{ payment: PaymentRecord; updatedDebtRemaining: number; linkedTx?: TransactionRecord; updatedWalletBalance?: number }> {
  const paymentId = generateSafeId('pay');
  const linkedTxId = payment.walletId ? generateSafeId('tx') : '';
  const path = `users/${uid}/payments/${paymentId}`;
  const amountPaid = clampNumber(payment.amountPaid, 1, VALIDATION_LIMITS.maxPrincipal);
  const extraAmount = clampNumber(payment.extraAmount, 0, VALIDATION_LIMITS.maxPrincipal);
  const totalOut = amountPaid + extraAmount;
  const skipDebtDeduction = Boolean(options?.skipDebtDeduction);

  try {
    const result = await runTransaction(db, async (tx) => {
      const debtRef = doc(db, 'users', uid, 'debts', payment.debtId);
      const debtSnap = await tx.get(debtRef);
      if (!debtSnap.exists()) {
        throw new Error('Data hutang tidak ditemukan.');
      }
      const debtData = debtSnap.data() as DebtItem;
      const currentRemaining = clampNumber(
        debtData.principalRemaining ?? 0,
        0,
        VALIDATION_LIMITS.maxPrincipal,
      );
      const newRemaining = skipDebtDeduction
        ? currentRemaining
        : clampNumber(
            currentRemaining - totalOut,
            0,
            VALIDATION_LIMITS.maxPrincipal,
          );

      let walletName = '';
      let updatedWalletBalance: number | undefined;
      if (payment.walletId) {
        const walletRef = doc(db, 'users', uid, 'wallets', payment.walletId);
        const walletSnap = await tx.get(walletRef);
        if (!walletSnap.exists()) {
          throw new Error('Dompet sumber dana tidak ditemukan.');
        }
        const walletData = walletSnap.data() as WalletItem;
        walletName = walletData.name || 'Dompet';
        updatedWalletBalance = clampNumber(
          (walletData.balance ?? 0) - totalOut,
          0,
          VALIDATION_LIMITS.maxPrincipal,
        );
        tx.update(walletRef, {
          balance: updatedWalletBalance,
          updatedAt: serverTimestamp(),
        });
      }

      const paymentPayload: Omit<PaymentRecord, 'id'> = {
        ownerId: uid,
        debtId: payment.debtId,
        debtName: sanitizeText(payment.debtName, VALIDATION_LIMITS.maxDebtNameLength) || 'Hutang',
        periodKey: payment.periodKey,
        amountPaid,
        extraAmount,
        paidDate: payment.paidDate,
        note: sanitizeText(payment.note, VALIDATION_LIMITS.maxPaymentNoteLength),
        walletId: payment.walletId ?? '',
        linkedTxId,
      };

      tx.set(doc(db, 'users', uid, 'payments', paymentId), {
        ...paymentPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (!skipDebtDeduction) {
        tx.update(debtRef, {
          principalRemaining: newRemaining,
          status: newRemaining <= 0 ? 'lunas' : 'aktif',
          updatedAt: serverTimestamp(),
        });
      }

      let linkedTx: TransactionRecord | undefined;
      if (payment.walletId && linkedTxId) {
        const txPayload = {
          ownerId: uid,
          type: 'pengeluaran' as const,
          amount: clampNumber(totalOut, 1, VALIDATION_LIMITS.maxPrincipal),
          category: 'Cicilan',
          walletId: payment.walletId,
          walletName: sanitizeText(walletName, VALIDATION_LIMITS.maxWalletNameLength) || 'Dompet',
          targetWalletId: '',
          description: sanitizeText(
            `Bayar ${paymentPayload.debtName}${extraAmount > 0 ? ' (+ekstra)' : ''}`,
            VALIDATION_LIMITS.maxTxDescriptionLength,
          ),
          rawInput: '',
          txDate: payment.paidDate,
        };
        tx.set(doc(db, 'users', uid, 'transactions', linkedTxId), {
          ...txPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        linkedTx = { ...txPayload, id: linkedTxId };
      }

      return {
        payment: { ...paymentPayload, id: paymentId },
        updatedDebtRemaining: newRemaining,
        linkedTx,
        updatedWalletBalance,
      };
    });

    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removePaymentAndRestoreDebt(
  uid: string,
  payment: PaymentRecord,
): Promise<{ restoredDebtBalance: number; restoredWalletBalance?: number }> {
  const path = `users/${uid}/payments/${payment.id}`;

  try {
    return await runTransaction(db, async (tx) => {
      const paymentRef = doc(db, 'users', uid, 'payments', payment.id);
      const paymentSnap = await tx.get(paymentRef);
      if (!paymentSnap.exists()) {
        const debtSnapOnly = await tx.get(doc(db, 'users', uid, 'debts', payment.debtId));
        return {
          restoredDebtBalance: debtSnapOnly.exists()
            ? (debtSnapOnly.data() as DebtItem).principalRemaining ?? 0
            : 0,
        };
      }
      const existingPay = paymentSnap.data() as PaymentRecord;
      const totalOut = (existingPay.amountPaid ?? 0) + (existingPay.extraAmount ?? 0);
      const targetDebtId = existingPay.debtId || payment.debtId;
      const targetWalletId = existingPay.walletId ?? '';
      const targetLinkedTxId = existingPay.linkedTxId ?? '';

      const debtRef = doc(db, 'users', uid, 'debts', targetDebtId);
      const debtSnap = await tx.get(debtRef);
      const currentDebtBal = debtSnap.exists()
        ? (debtSnap.data() as DebtItem).principalRemaining ?? 0
        : 0;
      const originalDebtBal = debtSnap.exists()
        ? (debtSnap.data() as DebtItem).principalOriginal ?? currentDebtBal + totalOut
        : currentDebtBal + totalOut;

      const walletRef = targetWalletId
        ? doc(db, 'users', uid, 'wallets', targetWalletId)
        : null;
      const walletSnap = walletRef ? await tx.get(walletRef) : null;

      const wasNoDeduct =
        typeof existingPay.note === 'string' && existingPay.note.includes('[Tanpa potong sisa]');

      const restoredDebtBalance = wasNoDeduct
        ? clampNumber(currentDebtBal, 0, VALIDATION_LIMITS.maxPrincipal)
        : clampNumber(
            Math.min(originalDebtBal, currentDebtBal + totalOut),
            0,
            VALIDATION_LIMITS.maxPrincipal,
          );

      tx.delete(paymentRef);
      if (debtSnap.exists() && !wasNoDeduct) {
        tx.update(debtRef, {
          principalRemaining: restoredDebtBalance,
          status: restoredDebtBalance <= 0 ? 'lunas' : 'aktif',
          updatedAt: serverTimestamp(),
        });
      }

      let restoredWalletBalance: number | undefined;
      if (walletRef && walletSnap?.exists()) {
        restoredWalletBalance = clampNumber(
          ((walletSnap.data() as WalletItem).balance ?? 0) + totalOut,
          0,
          VALIDATION_LIMITS.maxPrincipal,
        );
        tx.update(walletRef, {
          balance: restoredWalletBalance,
          updatedAt: serverTimestamp(),
        });
      }

      if (targetLinkedTxId) {
        tx.delete(doc(db, 'users', uid, 'transactions', targetLinkedTxId));
      }

      return { restoredDebtBalance, restoredWalletBalance };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// === Wallets ===
export async function fetchUserWallets(uid: string): Promise<WalletItem[]> {
  const path = `users/${uid}/wallets`;
  try {
    const q = query(
      collection(db, 'users', uid, 'wallets'),
      where('ownerId', '==', uid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<WalletItem, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertWallet(
  uid: string,
  wallet: Omit<WalletItem, 'ownerId' | 'createdAt' | 'updatedAt'>,
  isEdit: boolean,
): Promise<WalletItem> {
  const safeId =
    wallet.id && VALIDATION_LIMITS.idPattern.test(wallet.id)
      ? wallet.id
      : generateSafeId('wal');
  const path = `users/${uid}/wallets/${safeId}`;
  const payload = {
    name: sanitizeText(wallet.name, VALIDATION_LIMITS.maxWalletNameLength) || 'Dompet',
    type: wallet.type,
    balance: clampNumber(wallet.balance, 0, VALIDATION_LIMITS.maxPrincipal),
    accountHint: sanitizeText(wallet.accountHint, VALIDATION_LIMITS.maxWalletHintLength),
    isDefault: Boolean(wallet.isDefault),
    annualYieldRate: clampNumber(wallet.annualYieldRate ?? 0, 0, 50),
    interestTaxRate: clampNumber(wallet.interestTaxRate ?? 20, 0, 50),
    lastInterestDate: sanitizeOptionalDate(wallet.lastInterestDate),
  };

  try {
    const ref = doc(db, 'users', uid, 'wallets', safeId);
    if (isEdit) {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return { ...payload, id: safeId, ownerId: uid };
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function removeWallet(uid: string, walletId: string): Promise<void> {
  const path = `users/${uid}/wallets/${walletId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'wallets', walletId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// === Transactions (Atomic runTransaction) ===
export async function fetchUserTransactions(uid: string): Promise<TransactionRecord[]> {
  const path = `users/${uid}/transactions`;
  try {
    const q = query(
      collection(db, 'users', uid, 'transactions'),
      where('ownerId', '==', uid),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<TransactionRecord, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createTransactionWithWalletSync(
  uid: string,
  input: Omit<TransactionRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  options?: { markInterestDate?: string },
): Promise<{
  transaction: TransactionRecord;
  sourceNewBalance: number;
  targetNewBalance?: number;
}> {
  const txId = generateSafeId('tx');
  const path = `users/${uid}/transactions/${txId}`;
  const amount = clampNumber(input.amount, 1, VALIDATION_LIMITS.maxPrincipal);
  const payload = {
    ownerId: uid,
    type: input.type,
    amount,
    category: sanitizeText(input.category, VALIDATION_LIMITS.maxTxCategoryLength) || 'Lainnya',
    walletId: input.walletId,
    walletName: sanitizeText(input.walletName, VALIDATION_LIMITS.maxWalletNameLength) || 'Dompet',
    targetWalletId: sanitizeText(input.targetWalletId, VALIDATION_LIMITS.maxIdLength),
    description: sanitizeText(input.description, VALIDATION_LIMITS.maxTxDescriptionLength) || 'Transaksi',
    rawInput: sanitizeText(input.rawInput, VALIDATION_LIMITS.maxTxRawInputLength),
    txDate: input.txDate,
  };

  try {
    return await runTransaction(db, async (tx) => {
      const srcRef = doc(db, 'users', uid, 'wallets', payload.walletId);
      const srcSnap = await tx.get(srcRef);
      if (!srcSnap.exists()) {
        throw new Error('Dompet sumber tidak ditemukan.');
      }
      const srcBal = (srcSnap.data() as WalletItem).balance ?? 0;

      let targetRef = null;
      let targetSnap = null;
      if (payload.type === 'transfer') {
        if (!payload.targetWalletId || payload.targetWalletId === payload.walletId) {
          throw new Error('Pilih dompet tujuan yang berbeda untuk transfer.');
        }
        targetRef = doc(db, 'users', uid, 'wallets', payload.targetWalletId);
        targetSnap = await tx.get(targetRef);
        if (!targetSnap.exists()) {
          throw new Error('Dompet tujuan tidak ditemukan.');
        }
      }

      const sourceNewBalance = clampNumber(
        payload.type === 'pemasukan' ? srcBal + amount : srcBal - amount,
        0,
        VALIDATION_LIMITS.maxPrincipal,
      );

      tx.set(doc(db, 'users', uid, 'transactions', txId), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const safeMarkInterestDate = sanitizeOptionalDate(options?.markInterestDate);
      if (safeMarkInterestDate && payload.type === 'pemasukan') {
        tx.update(srcRef, {
          balance: sourceNewBalance,
          lastInterestDate: safeMarkInterestDate,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(srcRef, {
          balance: sourceNewBalance,
          updatedAt: serverTimestamp(),
        });
      }

      let targetNewBalance: number | undefined;
      if (targetRef && targetSnap?.exists()) {
        const dstBal = (targetSnap.data() as WalletItem).balance ?? 0;
        targetNewBalance = clampNumber(dstBal + amount, 0, VALIDATION_LIMITS.maxPrincipal);
        tx.update(targetRef, {
          balance: targetNewBalance,
          updatedAt: serverTimestamp(),
        });
      }

      return {
        transaction: { ...payload, id: txId },
        sourceNewBalance,
        targetNewBalance,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateTransactionWithWalletSync(
  uid: string,
  oldTx: TransactionRecord,
  patch: {
    amount: number;
    category: string;
    description: string;
    txDate: string;
  },
): Promise<{
  updatedTx: TransactionRecord;
  sourceNewBalance?: number;
  targetNewBalance?: number;
}> {
  const path = `users/${uid}/transactions/${oldTx.id}`;
  const newAmount = clampNumber(patch.amount, 1, VALIDATION_LIMITS.maxPrincipal);
  const safeCategory = sanitizeText(patch.category, VALIDATION_LIMITS.maxTxCategoryLength) || 'Lainnya';
  const safeDesc = sanitizeText(patch.description, VALIDATION_LIMITS.maxTxDescriptionLength) || 'Transaksi';
  const safeDate = VALIDATION_LIMITS.datePattern.test(patch.txDate) ? patch.txDate : oldTx.txDate;

  try {
    return await runTransaction(db, async (tx) => {
      const txRef = doc(db, 'users', uid, 'transactions', oldTx.id);
      const txSnap = await tx.get(txRef);
      if (!txSnap.exists()) {
        throw new Error('Transaksi tidak ditemukan.');
      }
      const existingTx = txSnap.data() as TransactionRecord;
      const delta = newAmount - (existingTx.amount ?? 0);

      const srcRef = doc(db, 'users', uid, 'wallets', existingTx.walletId);
      const srcSnap = await tx.get(srcRef);

      const targetRef =
        existingTx.type === 'transfer' && existingTx.targetWalletId
          ? doc(db, 'users', uid, 'wallets', existingTx.targetWalletId)
          : null;
      const targetSnap = targetRef ? await tx.get(targetRef) : null;

      tx.update(txRef, {
        amount: newAmount,
        category: safeCategory,
        description: safeDesc,
        txDate: safeDate,
        updatedAt: serverTimestamp(),
      });

      let sourceNewBalance: number | undefined;
      if (srcSnap.exists() && delta !== 0) {
        const curSrc = (srcSnap.data() as WalletItem).balance ?? 0;
        sourceNewBalance = clampNumber(
          existingTx.type === 'pemasukan' ? curSrc + delta : curSrc - delta,
          0,
          VALIDATION_LIMITS.maxPrincipal,
        );
        tx.update(srcRef, {
          balance: sourceNewBalance,
          updatedAt: serverTimestamp(),
        });
      }

      let targetNewBalance: number | undefined;
      if (targetRef && targetSnap?.exists() && delta !== 0) {
        const curDst = (targetSnap.data() as WalletItem).balance ?? 0;
        targetNewBalance = clampNumber(curDst + delta, 0, VALIDATION_LIMITS.maxPrincipal);
        tx.update(targetRef, {
          balance: targetNewBalance,
          updatedAt: serverTimestamp(),
        });
      }

      return {
        updatedTx: {
          ...oldTx,
          amount: newAmount,
          category: safeCategory,
          description: safeDesc,
          txDate: safeDate,
        },
        sourceNewBalance,
        targetNewBalance,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeTransactionWithWalletRestore(
  uid: string,
  txRecord: TransactionRecord,
): Promise<{ sourceRestoredBalance?: number; targetRestoredBalance?: number }> {
  const path = `users/${uid}/transactions/${txRecord.id}`;
  try {
    return await runTransaction(db, async (tx) => {
      const txRef = doc(db, 'users', uid, 'transactions', txRecord.id);
      const txSnap = await tx.get(txRef);
      if (!txSnap.exists()) {
        return {};
      }
      const existingTx = txSnap.data() as TransactionRecord;
      const amount = existingTx.amount ?? 0;

      const srcRef = doc(db, 'users', uid, 'wallets', existingTx.walletId);
      const srcSnap = await tx.get(srcRef);

      const targetRef =
        existingTx.type === 'transfer' && existingTx.targetWalletId
          ? doc(db, 'users', uid, 'wallets', existingTx.targetWalletId)
          : null;
      const targetSnap = targetRef ? await tx.get(targetRef) : null;

      tx.delete(txRef);

      let sourceRestoredBalance: number | undefined;
      if (srcSnap.exists()) {
        const curSrc = (srcSnap.data() as WalletItem).balance ?? 0;
        sourceRestoredBalance = clampNumber(
          existingTx.type === 'pemasukan' ? curSrc - amount : curSrc + amount,
          0,
          VALIDATION_LIMITS.maxPrincipal,
        );
        tx.update(srcRef, {
          balance: sourceRestoredBalance,
          updatedAt: serverTimestamp(),
        });
      }

      let targetRestoredBalance: number | undefined;
      if (targetRef && targetSnap?.exists()) {
        const curDst = (targetSnap.data() as WalletItem).balance ?? 0;
        targetRestoredBalance = clampNumber(curDst - amount, 0, VALIDATION_LIMITS.maxPrincipal);
        tx.update(targetRef, {
          balance: targetRestoredBalance,
          updatedAt: serverTimestamp(),
        });
      }

      return { sourceRestoredBalance, targetRestoredBalance };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function seedSampleDataForUser(
  uid: string,
  sampleDebts: Omit<DebtItem, 'ownerId' | 'createdAt' | 'updatedAt'>[],
  sampleWallets: Omit<WalletItem, 'ownerId' | 'createdAt' | 'updatedAt'>[],
  sampleSettings: Omit<UserSettings, 'ownerId' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const path = `users/${uid}/debts`;
  try {
    const batch = writeBatch(db);
    for (const d of sampleDebts.slice(0, 5)) {
      const id = generateSafeId('debt');
      batch.set(doc(db, 'users', uid, 'debts', id), {
        ownerId: uid,
        name: sanitizeText(d.name, VALIDATION_LIMITS.maxDebtNameLength),
        category: d.category,
        principalOriginal: clampNumber(d.principalOriginal, 1, VALIDATION_LIMITS.maxPrincipal),
        principalRemaining: clampNumber(d.principalRemaining, 0, VALIDATION_LIMITS.maxPrincipal),
        monthlyPayment: clampNumber(d.monthlyPayment, 1, VALIDATION_LIMITS.maxMonthlyPayment),
        annualInterestRate: clampNumber(d.annualInterestRate, 0, VALIDATION_LIMITS.maxInterestRate),
        interestType: d.interestType === 'flat' ? 'flat' : 'efektif',
        adminFeeMonthly: clampNumber(d.adminFeeMonthly ?? 0, 0, 50_000_000),
        tenorMonths: clampNumber(d.tenorMonths ?? 0, 0, 600, true),
        tenorStartDate: sanitizeOptionalDate(d.tenorStartDate),
        tenorEndDate: sanitizeOptionalDate(d.tenorEndDate),
        dueDay: clampNumber(d.dueDay, 1, 31, true),
        notes: sanitizeText(d.notes, VALIDATION_LIMITS.maxDebtNotesLength),
        status: d.principalRemaining <= 0 ? 'lunas' : d.status,
        paymentPriority: d.paymentPriority === 'ditunda' ? 'ditunda' : 'utama',
        deferredReason: sanitizeText(d.deferredReason ?? '', 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const w of sampleWallets.slice(0, 5)) {
      const id = generateSafeId('wal');
      batch.set(doc(db, 'users', uid, 'wallets', id), {
        ownerId: uid,
        name: sanitizeText(w.name, VALIDATION_LIMITS.maxWalletNameLength),
        type: w.type,
        balance: clampNumber(w.balance, 0, VALIDATION_LIMITS.maxPrincipal),
        accountHint: sanitizeText(w.accountHint, VALIDATION_LIMITS.maxWalletHintLength),
        isDefault: Boolean(w.isDefault),
        annualYieldRate: clampNumber(w.annualYieldRate ?? 0, 0, 50),
        interestTaxRate: clampNumber(w.interestTaxRate ?? 20, 0, 50),
        lastInterestDate: sanitizeOptionalDate(w.lastInterestDate),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'users', uid, 'profile', 'settings'), {
      ownerId: uid,
      ...sampleSettings,
      emergencyFundGoal: sampleSettings.emergencyFundGoal ?? 25_000_000,
      emergencyFundCurrent: sampleSettings.emergencyFundCurrent ?? 8_000_000,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function importUserBackup(
  uid: string,
  backup: NormalizedBackup,
  settingsExist: boolean,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    // 1. Write wallets & debts first so exists() checks on transactions/payments succeed
    const baseBatch = writeBatch(db);
    for (const w of backup.wallets.slice(0, 50)) {
      baseBatch.set(doc(db, 'users', uid, 'wallets', w.id), {
        ownerId: uid,
        name: w.name,
        type: w.type,
        balance: w.balance,
        accountHint: w.accountHint,
        isDefault: w.isDefault,
        annualYieldRate: clampNumber(w.annualYieldRate ?? 0, 0, 50),
        interestTaxRate: clampNumber(w.interestTaxRate ?? 20, 0, 50),
        lastInterestDate: sanitizeOptionalDate(w.lastInterestDate),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const d of backup.debts.slice(0, 100)) {
      baseBatch.set(doc(db, 'users', uid, 'debts', d.id), {
        ownerId: uid,
        name: d.name,
        category: d.category,
        principalOriginal: d.principalOriginal,
        principalRemaining: d.principalRemaining,
        monthlyPayment: d.monthlyPayment,
        annualInterestRate: d.annualInterestRate,
        interestType: d.interestType ?? 'efektif',
        adminFeeMonthly: d.adminFeeMonthly ?? 0,
        tenorMonths: d.tenorMonths ?? 0,
        tenorStartDate: sanitizeOptionalDate(d.tenorStartDate),
        tenorEndDate: sanitizeOptionalDate(d.tenorEndDate),
        dueDay: d.dueDay,
        notes: d.notes,
        status: d.status,
        paymentPriority: d.paymentPriority === 'ditunda' ? 'ditunda' : 'utama',
        deferredReason: sanitizeText(d.deferredReason ?? '', 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    if (backup.settings) {
      const ref = doc(db, 'users', uid, 'profile', 'settings');
      if (settingsExist) {
        baseBatch.update(ref, {
          ...backup.settings,
          updatedAt: serverTimestamp(),
        });
      } else {
        baseBatch.set(ref, {
          ownerId: uid,
          ...backup.settings,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    await baseBatch.commit();

    // 2. Write transactions & payments after parent docs exist
    if (backup.transactions.length > 0 || backup.payments.length > 0) {
      const childBatch = writeBatch(db);
      for (const t of backup.transactions.slice(0, 150)) {
        childBatch.set(doc(db, 'users', uid, 'transactions', t.id), {
          ownerId: uid,
          type: t.type,
          amount: t.amount,
          category: t.category,
          walletId: t.walletId,
          walletName: t.walletName,
          targetWalletId: t.targetWalletId,
          description: t.description,
          rawInput: t.rawInput,
          txDate: t.txDate,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const p of backup.payments.slice(0, 150)) {
        childBatch.set(doc(db, 'users', uid, 'payments', p.id), {
          ownerId: uid,
          debtId: p.debtId,
          debtName: p.debtName,
          periodKey: p.periodKey,
          amountPaid: p.amountPaid,
          extraAmount: p.extraAmount,
          paidDate: p.paidDate,
          note: p.note,
          walletId: p.walletId ?? '',
          linkedTxId: p.linkedTxId ?? '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await childBatch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Deletes every document owned by the signed-in user across all subcollections.
 */
export async function deleteAllUserData(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    const subcollections = ['transactions', 'payments', 'debts', 'wallets'] as const;
    for (const sub of subcollections) {
      let rounds = 0;
      while (rounds < 20) {
        rounds += 1;
        const q = query(
          collection(db, 'users', uid, sub),
          where('ownerId', '==', uid),
          limit(400),
        );
        const snap = await getDocs(q);
        if (snap.empty) break;
        const batch = writeBatch(db);
        snap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
        await batch.commit();
        if (snap.size < 400) break;
      }
    }
    const settingsRef = doc(db, 'users', uid, 'profile', 'settings');
    const settingsSnap = await getDoc(settingsRef);
    if (settingsSnap.exists()) {
      await deleteDoc(settingsRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Atomically saves the full onboarding wizard profile, settings, initial wallets, and debts.
 */
export async function completeOnboardingSetup(
  uid: string,
  payload: {
    settings: Omit<UserSettings, 'ownerId' | 'createdAt' | 'updatedAt'>;
    wallets: Omit<WalletItem, 'ownerId' | 'createdAt' | 'updatedAt'>[];
    debts: Omit<DebtItem, 'ownerId' | 'createdAt' | 'updatedAt'>[];
    settingsExist: boolean;
    replaceCollections: boolean;
  },
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const batch = writeBatch(db);
    const settingsRef = doc(db, 'users', uid, 'profile', 'settings');
    const lead = (VALIDATION_LIMITS.allowedLeadDays as readonly number[]).includes(
      payload.settings.reminderLeadDays,
    )
      ? payload.settings.reminderLeadDays
      : 7;
    const safeTime = VALIDATION_LIMITS.timePattern.test(payload.settings.dailyReminderTime)
      ? payload.settings.dailyReminderTime
      : '20:00';

    const settingsData = {
      monthlySalary: clampNumber(payload.settings.monthlySalary, 0, VALIDATION_LIMITS.maxSalaryField),
      additionalIncome: clampNumber(payload.settings.additionalIncome, 0, VALIDATION_LIMITS.maxSalaryField),
      additionalIncomeDay: clampNumber(payload.settings.additionalIncomeDay ?? payload.settings.paydayDay ?? 25, 1, 31, true),
      livingExpenses: clampNumber(payload.settings.livingExpenses, 0, VALIDATION_LIMITS.maxSalaryField),
      emergencySavings: clampNumber(payload.settings.emergencySavings, 0, VALIDATION_LIMITS.maxSalaryField),
      extraMonthlyBudget: clampNumber(payload.settings.extraMonthlyBudget, 0, VALIDATION_LIMITS.maxSalaryField),
      strategy: payload.settings.strategy === 'snowball' ? 'snowball' : 'avalanche',
      reminderLeadDays: lead,
      remindersEnabled: Boolean(payload.settings.remindersEnabled),
      browserNotifyEnabled: Boolean(payload.settings.browserNotifyEnabled),
      paydayDay: clampNumber(payload.settings.paydayDay, 1, 31, true),
      dailyReminderEnabled: Boolean(payload.settings.dailyReminderEnabled),
      dailyReminderTime: safeTime,
      dailyBudgetTarget: clampNumber(payload.settings.dailyBudgetTarget, 0, 1_000_000_000),
      emergencyFundGoal: clampNumber(payload.settings.emergencyFundGoal ?? 0, 0, VALIDATION_LIMITS.maxPrincipal),
      emergencyFundCurrent: clampNumber(payload.settings.emergencyFundCurrent ?? 0, 0, VALIDATION_LIMITS.maxPrincipal),
      displayName: sanitizeText(payload.settings.displayName ?? '', 60),
      age: clampNumber(payload.settings.age ?? 0, 0, 120, true),
      occupationStatus: payload.settings.occupationStatus ?? 'karyawan',
      maritalStatus: payload.settings.maritalStatus ?? 'lajang',
      primaryGoal: payload.settings.primaryGoal ?? 'bebas_hutang_cepat',
      onboardingCompleted: true,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    };

    if (payload.settingsExist) {
      batch.update(settingsRef, { ...settingsData, updatedAt: serverTimestamp() });
    } else {
      batch.set(settingsRef, {
        ownerId: uid,
        ...settingsData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (payload.replaceCollections) {
      for (const w of payload.wallets.slice(0, 50)) {
        const wid = w.id && VALIDATION_LIMITS.idPattern.test(w.id) ? w.id : generateSafeId('wal');
        batch.set(doc(db, 'users', uid, 'wallets', wid), {
          ownerId: uid,
          name: sanitizeText(w.name, VALIDATION_LIMITS.maxWalletNameLength) || 'Dompet',
          type: w.type,
          balance: clampNumber(w.balance, 0, VALIDATION_LIMITS.maxPrincipal),
          accountHint: sanitizeText(w.accountHint, VALIDATION_LIMITS.maxWalletHintLength),
          isDefault: Boolean(w.isDefault),
          annualYieldRate: clampNumber(w.annualYieldRate ?? 0, 0, 50),
          interestTaxRate: clampNumber(w.interestTaxRate ?? 20, 0, 50),
          lastInterestDate: sanitizeOptionalDate(w.lastInterestDate),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const d of payload.debts.slice(0, 100)) {
        const did = d.id && VALIDATION_LIMITS.idPattern.test(d.id) ? d.id : generateSafeId('debt');
        const rem = clampNumber(d.principalRemaining, 0, VALIDATION_LIMITS.maxPrincipal);
        const orig = Math.max(rem, clampNumber(d.principalOriginal, 1, VALIDATION_LIMITS.maxPrincipal));
        batch.set(doc(db, 'users', uid, 'debts', did), {
          ownerId: uid,
          name: sanitizeText(d.name, VALIDATION_LIMITS.maxDebtNameLength) || 'Hutang',
          category: d.category,
          principalOriginal: orig,
          principalRemaining: rem,
          monthlyPayment: clampNumber(d.monthlyPayment, 1, VALIDATION_LIMITS.maxMonthlyPayment),
          annualInterestRate: clampNumber(d.annualInterestRate, 0, VALIDATION_LIMITS.maxInterestRate),
          interestType: d.interestType === 'flat' ? 'flat' : 'efektif',
          adminFeeMonthly: clampNumber(d.adminFeeMonthly ?? 0, 0, 50_000_000),
          tenorMonths: clampNumber(d.tenorMonths ?? 0, 0, 600, true),
          tenorStartDate: sanitizeOptionalDate(d.tenorStartDate),
          tenorEndDate: sanitizeOptionalDate(d.tenorEndDate),
          dueDay: clampNumber(d.dueDay, 1, 31, true),
          notes: sanitizeText(d.notes, VALIDATION_LIMITS.maxDebtNotesLength),
          status: rem <= 0 ? 'lunas' : d.status,
          paymentPriority: d.paymentPriority === 'ditunda' ? 'ditunda' : 'utama',
          deferredReason: sanitizeText(d.deferredReason ?? '', 200),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
