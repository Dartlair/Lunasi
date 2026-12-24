import { DebtCategory, InterestType } from '../types';
import { getTodayDateStr, isValidDateStr } from './debtMath';

export type LoanProviderId =
  | 'custom'
  | 'spinjam'
  | 'seabank_pinjam'
  | 'gopay_pinjam'
  | 'kredivo';

export type AutoCalcMode = 'from_principal' | 'from_installment';

export interface LoanProviderPreset {
  id: LoanProviderId;
  label: string;
  shortLabel: string;
  category: DebtCategory;
  interestType: InterestType;
  defaultNamePrefix: string;
  defaultMonthlyRatePct: number;
  defaultUpfrontFeePct: number;
  defaultMonthlyServiceFeePct: number;
  defaultServiceFeeIncludesPpn: boolean;
  defaultMonthlyAdminFeeRp: number;
  suggestedTenors: number[];
  summary: string;
  disclaimer: string;
}

export const LOAN_PROVIDERS: LoanProviderPreset[] = [
  {
    id: 'custom',
    label: 'Umum / Lainnya',
    shortLabel: 'Umum',
    category: 'pinjaman',
    interestType: 'efektif',
    defaultNamePrefix: '',
    defaultMonthlyRatePct: 1,
    defaultUpfrontFeePct: 0,
    defaultMonthlyServiceFeePct: 0,
    defaultServiceFeeIncludesPpn: false,
    defaultMonthlyAdminFeeRp: 0,
    suggestedTenors: [3, 6, 12, 24],
    summary: 'Atur bunga flat atau efektif secara bebas sesuai kontrak pinjaman.',
    disclaimer: 'Cocok untuk KTA, KPR, cicilan kendaraan, atau pinjaman pribadi.',
  },
  {
    id: 'spinjam',
    label: 'SPinjam',
    shortLabel: 'SPinjam',
    category: 'pinjaman',
    interestType: 'flat',
    defaultNamePrefix: 'SPinjam',
    defaultMonthlyRatePct: 1.95,
    defaultUpfrontFeePct: 1,
    defaultMonthlyServiceFeePct: 0,
    defaultServiceFeeIncludesPpn: false,
    defaultMonthlyAdminFeeRp: 0,
    suggestedTenors: [3, 6, 12],
    summary: 'Bunga flat per bulan dari pokok awal + biaya penanganan ~1% dipotong di awal.',
    disclaimer: 'Suku bunga & promo gratis admin berbeda tiap akun — sesuaikan dengan layar SPinjam.',
  },
  {
    id: 'seabank_pinjam',
    label: 'SeaBank Pinjam',
    shortLabel: 'SeaBank',
    category: 'pinjaman',
    interestType: 'flat',
    defaultNamePrefix: 'SeaBank Pinjam',
    defaultMonthlyRatePct: 1.5,
    defaultUpfrontFeePct: 0,
    defaultMonthlyServiceFeePct: 0,
    defaultServiceFeeIncludesPpn: false,
    defaultMonthlyAdminFeeRp: 0,
    suggestedTenors: [3, 6, 12],
    summary: 'Bunga flat bulanan (umumnya 0,8%–2%/bln) dan bebas biaya admin pencairan.',
    disclaimer: 'Sesuaikan persentase bunga dengan penawaran aktif pada aplikasi SeaBank Anda.',
  },
  {
    id: 'gopay_pinjam',
    label: 'GoPay Pinjam',
    shortLabel: 'GoPay Pinjam',
    category: 'pinjaman',
    interestType: 'flat',
    defaultNamePrefix: 'GoPay Pinjam',
    defaultMonthlyRatePct: 1.26,
    defaultUpfrontFeePct: 1,
    defaultMonthlyServiceFeePct: 1.95,
    defaultServiceFeeIncludesPpn: true,
    defaultMonthlyAdminFeeRp: 0,
    suggestedTenors: [2, 3, 6],
    summary: 'Bunga flat + biaya provisi di awal (~1%) + biaya layanan bulanan (+ PPN 11%).',
    disclaimer: 'Angka awal mengikuti tarif umum; cek RIPLAY GoPay Pinjam untuk nominal pasti.',
  },
  {
    id: 'kredivo',
    label: 'Kredivo',
    shortLabel: 'Kredivo',
    category: 'paylater',
    interestType: 'flat',
    defaultNamePrefix: 'Kredivo',
    defaultMonthlyRatePct: 1.99,
    defaultUpfrontFeePct: 6,
    defaultMonthlyServiceFeePct: 0,
    defaultServiceFeeIncludesPpn: false,
    defaultMonthlyAdminFeeRp: 0,
    suggestedTenors: [3, 6, 12],
    summary: 'Bunga flat bulanan (umumnya ~1,99%/bln) + biaya admin di muka (~6% pinjaman tunai).',
    disclaimer: 'Untuk cicilan belanja (bukan tunai), ubah biaya admin di muka ke 0% bila tidak ada.',
  },
];

export const PPN_RATE = 0.11;

export function getLoanProviderPreset(id: LoanProviderId): LoanProviderPreset {
  return LOAN_PROVIDERS.find((p) => p.id === id) ?? LOAN_PROVIDERS[0];
}

export interface LoanAutoCalcInput {
  mode: AutoCalcMode;
  principalAmount: number;
  monthlyPaymentInput: number;
  tenorMonths: number;
  monthlyInterestRatePct: number;
  interestType: InterestType;
  upfrontFeePct: number;
  monthlyServiceFeePct: number;
  serviceFeeIncludesPpn: boolean;
  monthlyAdminFeeRp: number;
  paidInstallments: number;
}

export interface LoanAutoCalcResult {
  valid: boolean;
  principalOriginal: number;
  principalRemaining: number;
  monthlyPayment: number;
  monthlyPrincipalPart: number;
  monthlyInterestPart: number;
  monthlyServiceFeeRp: number;
  upfrontFeeRp: number;
  disbursedAmount: number;
  totalInterestAndFees: number;
  totalPayable: number;
  remainingTotalTagihan: number;
  paidInstallments: number;
  remainingInstallments: number;
  annualInterestRatePct: number;
}

function clampNonNeg(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return value;
}

export function calculateLoanAutoValues(input: LoanAutoCalcInput): LoanAutoCalcResult {
  const tenor = Math.min(600, Math.max(0, Math.round(clampNonNeg(input.tenorMonths))));
  const monthlyRatePct = clampNonNeg(input.monthlyInterestRatePct);
  const r = monthlyRatePct / 100;
  const upfrontPct = Math.min(50, clampNonNeg(input.upfrontFeePct));
  const svcPct = Math.min(50, clampNonNeg(input.monthlyServiceFeePct));
  const svcMultiplier = input.serviceFeeIncludesPpn ? 1 + PPN_RATE : 1;
  const svcRate = (svcPct / 100) * svcMultiplier;
  const fixedAdminRp = Math.round(clampNonNeg(input.monthlyAdminFeeRp));
  const paidClamped =
    tenor > 0
      ? Math.min(tenor, Math.max(0, Math.round(clampNonNeg(input.paidInstallments))))
      : 0;
  const remainingInstallments = Math.max(0, tenor - paidClamped);
  const annualInterestRatePct = Math.round(monthlyRatePct * 12 * 100) / 100;

  const empty: LoanAutoCalcResult = {
    valid: false,
    principalOriginal: 0,
    principalRemaining: 0,
    monthlyPayment: 0,
    monthlyPrincipalPart: 0,
    monthlyInterestPart: 0,
    monthlyServiceFeeRp: 0,
    upfrontFeeRp: 0,
    disbursedAmount: 0,
    totalInterestAndFees: 0,
    totalPayable: 0,
    remainingTotalTagihan: 0,
    paidInstallments: paidClamped,
    remainingInstallments,
    annualInterestRatePct,
  };

  if (tenor <= 0) return empty;

  let principalOriginal = 0;

  if (input.mode === 'from_principal') {
    principalOriginal = Math.round(clampNonNeg(input.principalAmount));
    if (principalOriginal <= 0) return empty;
  } else {
    const rawPay = Math.round(clampNonNeg(input.monthlyPaymentInput));
    if (rawPay <= 0) return empty;
    const adjPayment = Math.max(0, rawPay - fixedAdminRp);
    if (adjPayment <= 0) return empty;

    if (input.interestType === 'flat') {
      const factor = 1 / tenor + r + svcRate;
      if (factor <= 0) return empty;
      principalOriginal = Math.round(adjPayment / factor);
    } else if (r <= 0) {
      const factor = 1 / tenor + svcRate;
      principalOriginal = factor > 0 ? Math.round(adjPayment / factor) : 0;
    } else {
      const powN = Math.pow(1 + r, tenor);
      const annuityFactor = (r * powN) / (powN - 1);
      principalOriginal = Math.round(adjPayment / (annuityFactor + svcRate));
    }

    if (principalOriginal <= 0) return empty;
  }

  const upfrontFeeRp = Math.round(principalOriginal * (upfrontPct / 100));
  const disbursedAmount = Math.max(0, principalOriginal - upfrontFeeRp);
  const variableServiceFeeRp = Math.round(principalOriginal * svcRate);
  const monthlyServiceFeeRp = variableServiceFeeRp + fixedAdminRp;

  let monthlyPrincipalPart = 0;
  let monthlyInterestPart = 0;
  let monthlyPayment = 0;
  let principalRemaining = 0;

  if (input.interestType === 'flat') {
    const principalExactPerMonth = principalOriginal / tenor;
    const interestExactPerMonth = principalOriginal * r;
    monthlyPrincipalPart = Math.round(principalExactPerMonth);
    monthlyInterestPart = Math.round(interestExactPerMonth);
    monthlyPayment = Math.round(principalExactPerMonth + interestExactPerMonth + monthlyServiceFeeRp);
    principalRemaining =
      remainingInstallments === 0
        ? 0
        : Math.max(0, Math.round(principalOriginal - principalExactPerMonth * paidClamped));
  } else if (r <= 0) {
    const principalExactPerMonth = principalOriginal / tenor;
    monthlyPrincipalPart = Math.round(principalExactPerMonth);
    monthlyInterestPart = 0;
    monthlyPayment = Math.round(principalExactPerMonth + monthlyServiceFeeRp);
    principalRemaining =
      remainingInstallments === 0
        ? 0
        : Math.max(0, Math.round(principalOriginal - principalExactPerMonth * paidClamped));
  } else {
    const powN = Math.pow(1 + r, tenor);
    const baseAnnuity = (principalOriginal * r * powN) / (powN - 1);
    const powK = Math.pow(1 + r, paidClamped);
    principalRemaining =
      remainingInstallments === 0
        ? 0
        : Math.max(0, Math.round((principalOriginal * (powN - powK)) / (powN - 1)));
    monthlyInterestPart = Math.round(
      (remainingInstallments === 0 ? 0 : principalRemaining) * r,
    );
    monthlyPrincipalPart = Math.max(0, Math.round(baseAnnuity - monthlyInterestPart));
    monthlyPayment = Math.ceil(baseAnnuity + monthlyServiceFeeRp);
  }

  const totalPayable = monthlyPayment * tenor;
  const remainingTotalTagihan = monthlyPayment * remainingInstallments;
  const totalInterestAndFees = Math.max(0, totalPayable - principalOriginal) + upfrontFeeRp;

  return {
    valid: true,
    principalOriginal,
    principalRemaining,
    monthlyPayment,
    monthlyPrincipalPart,
    monthlyInterestPart,
    monthlyServiceFeeRp,
    upfrontFeeRp,
    disbursedAmount,
    totalInterestAndFees,
    totalPayable,
    remainingTotalTagihan,
    paidInstallments: paidClamped,
    remainingInstallments,
    annualInterestRatePct,
  };
}

export function estimatePaidInstallmentsFromStartDate(
  startDateStr: string | undefined | null,
  tenorMonths: number,
  todayStr = getTodayDateStr(),
): number {
  if (!isValidDateStr(startDateStr) || !isValidDateStr(todayStr)) return 0;
  const tenor = Math.max(0, Math.round(clampNonNeg(tenorMonths)));
  if (tenor <= 0 || (startDateStr as string) > todayStr) return 0;

  const [sy, sm, sd] = (startDateStr as string).split('-').map(Number);
  const [ty, tm, td] = todayStr.split('-').map(Number);
  let months = (ty - sy) * 12 + (tm - sm);
  if (td < sd) {
    months -= 1;
  }
  return Math.min(tenor, Math.max(0, months));
}
