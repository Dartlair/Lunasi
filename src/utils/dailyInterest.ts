import { TransactionRecord, WalletItem } from '../types';
import { getTodayDateStr, isValidDateStr } from './debtMath';

export interface BankYieldPreset {
  id: string;
  label: string;
  annualYieldRate: number;
  defaultTaxRate: number;
  hint: string;
}

export const BANK_YIELD_PRESETS: BankYieldPreset[] = [
  {
    id: 'seabank',
    label: 'SeaBank',
    annualYieldRate: 3.5,
    defaultTaxRate: 20,
    hint: 'Bunga cair harian (umumnya ~3,5% p.a., dapat disesuaikan promo/tier).',
  },
  {
    id: 'jago',
    label: 'Bank Jago',
    annualYieldRate: 3.75,
    defaultTaxRate: 20,
    hint: 'Kantong Nabung / Bayar bunga kompetitif.',
  },
  {
    id: 'blu',
    label: 'blu / Krom',
    annualYieldRate: 4.0,
    defaultTaxRate: 20,
    hint: 'Tabungan digital berbunga tinggi.',
  },
  {
    id: 'superbank',
    label: 'Superbank',
    annualYieldRate: 6.0,
    defaultTaxRate: 20,
    hint: 'Tabungan celengan / promo bunga harian.',
  },
];

export const SAVINGS_TAX_THRESHOLD_IDR = 7_500_000;
export const INTEREST_CATEGORY_LABEL = 'Bunga Harian';

export interface DailyInterestBreakdown {
  balance: number;
  annualYieldRate: number;
  taxRate: number;
  days: number;
  taxApplied: boolean;
  grossDaily: number;
  taxDaily: number;
  netDaily: number;
  grossForDays: number;
  taxForDays: number;
  netForDays: number;
  monthlyEstimateNet: number;
  yearlyEstimateNet: number;
}

export function calculateDailyInterestBreakdown(
  balance: number,
  annualYieldRate: number,
  taxRate = 20,
  days = 1,
  applyTaxThreshold = true,
): DailyInterestBreakdown {
  const safeBalance = Number.isFinite(balance) ? Math.max(0, balance) : 0;
  const safeYield = Number.isFinite(annualYieldRate) ? Math.min(50, Math.max(0, annualYieldRate)) : 0;
  const safeTaxRate = Number.isFinite(taxRate) ? Math.min(50, Math.max(0, taxRate)) : 0;
  const safeDays = Number.isFinite(days) ? Math.min(366, Math.max(1, Math.round(days))) : 1;

  const grossDailyExact = (safeBalance * (safeYield / 100)) / 365;
  const taxApplied = safeTaxRate > 0 && (!applyTaxThreshold || safeBalance > SAVINGS_TAX_THRESHOLD_IDR);
  const taxDailyExact = taxApplied ? grossDailyExact * (safeTaxRate / 100) : 0;
  const netDailyExact = Math.max(0, grossDailyExact - taxDailyExact);

  const grossForDaysExact = grossDailyExact * safeDays;
  const taxForDaysExact = taxDailyExact * safeDays;
  const netForDaysExact = Math.max(0, grossForDaysExact - taxForDaysExact);

  return {
    balance: safeBalance,
    annualYieldRate: safeYield,
    taxRate: safeTaxRate,
    days: safeDays,
    taxApplied,
    grossDaily: Math.round(grossDailyExact),
    taxDaily: Math.round(taxDailyExact),
    netDaily: Math.round(netDailyExact),
    grossForDays: Math.round(grossForDaysExact),
    taxForDays: Math.round(taxForDaysExact),
    netForDays: Math.round(netForDaysExact),
    monthlyEstimateNet: Math.round(netDailyExact * 30),
    yearlyEstimateNet: Math.round(netDailyExact * 365),
  };
}

export function getDaysBetweenDates(
  fromDateStr: string | undefined,
  toDateStr: string,
): number {
  if (!fromDateStr || !isValidDateStr(fromDateStr) || !isValidDateStr(toDateStr)) return 1;
  const [fy, fm, fd] = fromDateStr.split('-').map(Number);
  const [ty, tm, td] = toDateStr.split('-').map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  const diff = Math.round((toMs - fromMs) / (1000 * 60 * 60 * 24));
  if (diff <= 0) return 0;
  return Math.min(366, diff);
}

export function isInterestTransaction(tx: TransactionRecord): boolean {
  if (tx.type !== 'pemasukan') return false;
  const cat = (tx.category || '').toLowerCase();
  const desc = (tx.description || '').toLowerCase();
  return cat.includes('bunga') || desc.includes('bunga harian') || desc.includes('bunga tabungan');
}

export interface InterestIncomeSummary {
  todayTotal: number;
  monthTotal: number;
  allTimeTotal: number;
  monthCount: number;
  lastRecordedDate: string;
}

export function summarizeInterestIncome(
  transactions: TransactionRecord[],
  currentPeriodKey: string,
  todayDateStr = getTodayDateStr(),
  walletId?: string,
): InterestIncomeSummary {
  let todayTotal = 0;
  let monthTotal = 0;
  let allTimeTotal = 0;
  let monthCount = 0;
  let lastRecordedDate = '';

  for (const tx of transactions) {
    if (!isInterestTransaction(tx)) continue;
    if (walletId && tx.walletId !== walletId) continue;

    allTimeTotal += tx.amount;
    if (tx.txDate === todayDateStr) {
      todayTotal += tx.amount;
    }
    if (tx.txDate.startsWith(currentPeriodKey)) {
      monthTotal += tx.amount;
      monthCount += 1;
    }
    if (tx.txDate > lastRecordedDate) {
      lastRecordedDate = tx.txDate;
    }
  }

  return {
    todayTotal: Math.round(todayTotal),
    monthTotal: Math.round(monthTotal),
    allTimeTotal: Math.round(allTimeTotal),
    monthCount,
    lastRecordedDate,
  };
}

export function isLikelyDigitalSavingsWallet(wallet: WalletItem): boolean {
  if ((wallet.annualYieldRate ?? 0) > 0) return true;
  if (wallet.type !== 'bank') return false;
  return /\b(seabank|sea bank|jago|blu|krom|superbank|neobank|bnc|allo|line bank|jenius|digibank)\b/i.test(
    wallet.name,
  );
}

export function pickPrimaryYieldWallet(wallets: WalletItem[]): WalletItem | undefined {
  return (
    wallets.find((w) => (w.annualYieldRate ?? 0) > 0 && /seabank|sea bank/i.test(w.name)) ??
    wallets.find((w) => (w.annualYieldRate ?? 0) > 0) ??
    wallets.find((w) => /seabank|sea bank/i.test(w.name)) ??
    wallets.find((w) => isLikelyDigitalSavingsWallet(w)) ??
    wallets.find((w) => w.type === 'bank') ??
    wallets[0]
  );
}
