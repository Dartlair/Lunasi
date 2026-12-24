import { DebtItem } from '../types';

/**
 * Real-world early / extra payment behavior of Indonesian lending providers.
 * - `flexible`: Accepts any extra nominal amount above the monthly installment.
 * - `monthly_or_full`: SeaBank Pinjam — max 1 scheduled installment per month,
 *   no double/partial extra installments; only full remaining-balance payoff is allowed.
 * - `multi_month`: SPinjam — allows paying multiple monthly installments in advance
 *   in multiples of the monthly installment (or full payoff).
 */
export type EarlyPaymentRule = 'flexible' | 'monthly_or_full' | 'multi_month';

export interface PaymentRuleMeta {
  id: EarlyPaymentRule;
  label: string;
  shortLabel: string;
  description: string;
  strategyTip: string;
}

export const PAYMENT_RULE_OPTIONS: PaymentRuleMeta[] = [
  {
    id: 'flexible',
    label: 'Fleksibel (Nominal Bebas)',
    shortLabel: 'Fleksibel',
    description: 'Bisa bayar ekstra dengan nominal bebas untuk mengurangi pokok pinjaman.',
    strategyTip: 'Cocok untuk KTA, KPR, kartu kredit, atau pinjaman yang menerima cicilan ekstra parsial.',
  },
  {
    id: 'monthly_or_full',
    label: '1× / Bulan atau Lunas Total',
    shortLabel: '1× / Lunas Total',
    description: 'Tidak bisa bayar dobel atau parsial — hanya 1× cicilan per bulan atau pelunasan total sekaligus.',
    strategyTip: 'Kumpulkan dana ekstra di tabungan terpisah (mis. tabungan bunga harian) sampai cukup untuk pelunasan total 1× bayar.',
  },
  {
    id: 'multi_month',
    label: 'Bayar Beberapa Bulan Sekaligus',
    shortLabel: 'Multi-Bulan',
    description: 'Bisa membayar 2×, 3×, atau lebih cicilan sekaligus dalam kelipatan tagihan bulanan.',
    strategyTip: 'Ideal sebagai target utama rotasi bayar di depan saat ada sisa gaji atau bonus bulanan.',
  },
];

export const PAYMENT_RULE_MAP: Record<EarlyPaymentRule, PaymentRuleMeta> = {
  flexible: PAYMENT_RULE_OPTIONS[0],
  monthly_or_full: PAYMENT_RULE_OPTIONS[1],
  multi_month: PAYMENT_RULE_OPTIONS[2],
};

/**
 * Automatically detects the provider's early-payment rule from the debt name/notes.
 */
export function detectEarlyPaymentRule(
  debt: Pick<DebtItem, 'name' | 'notes'>,
): EarlyPaymentRule {
  const name = debt.name ?? '';
  if (/\bsea\s*bank\b/i.test(name)) {
    return 'monthly_or_full';
  }
  if (/\bspinjam\b|\bshopee\s*pinjam\b/i.test(name)) {
    return 'multi_month';
  }
  return 'flexible';
}

export function resolveEarlyPaymentRule(
  debt: Pick<DebtItem, 'id' | 'name' | 'notes'>,
  overrides?: Record<string, EarlyPaymentRule>,
): EarlyPaymentRule {
  const override = overrides?.[debt.id];
  if (override === 'flexible' || override === 'monthly_or_full' || override === 'multi_month') {
    return override;
  }
  return detectEarlyPaymentRule(debt);
}
