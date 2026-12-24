import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateLoanAutoValues,
  estimatePaidInstallmentsFromStartDate,
  getLoanProviderPreset,
  LOAN_PROVIDERS,
} from './loanCalculator';
import { simulatePayoff } from './debtMath';

test('LOAN_PROVIDERS includes SPinjam, SeaBank Pinjam, GoPay Pinjam, and Kredivo', () => {
  const ids = LOAN_PROVIDERS.map((p) => p.id);
  assert.ok(ids.includes('spinjam'));
  assert.ok(ids.includes('seabank_pinjam'));
  assert.ok(ids.includes('gopay_pinjam'));
  assert.ok(ids.includes('kredivo'));
});

test('SPinjam flat calculation matches principal, upfront admin, and remaining balance', () => {
  const preset = getLoanProviderPreset('spinjam');
  const res = calculateLoanAutoValues({
    mode: 'from_principal',
    principalAmount: 3_000_000,
    monthlyPaymentInput: 0,
    tenorMonths: 3,
    monthlyInterestRatePct: 1.8,
    interestType: preset.interestType,
    upfrontFeePct: preset.defaultUpfrontFeePct,
    monthlyServiceFeePct: 0,
    serviceFeeIncludesPpn: false,
    monthlyAdminFeeRp: 0,
    paidInstallments: 1,
  });

  assert.equal(res.valid, true);
  assert.equal(res.upfrontFeeRp, 30_000);
  assert.equal(res.disbursedAmount, 2_970_000);
  assert.equal(res.principalOriginal, 3_000_000);
  assert.equal(res.monthlyPrincipalPart, 1_000_000);
  assert.equal(res.monthlyInterestPart, 54_000);
  assert.equal(res.monthlyPayment, 1_054_000);
  assert.equal(res.principalRemaining, 2_000_000);
  assert.equal(res.remainingTotalTagihan, 2_108_000);
  assert.equal(res.totalPayable, 3_162_000);
});

test('SeaBank Pinjam calculates zero upfront fee and exact flat monthly installment', () => {
  const preset = getLoanProviderPreset('seabank_pinjam');
  const res = calculateLoanAutoValues({
    mode: 'from_principal',
    principalAmount: 3_000_000,
    monthlyPaymentInput: 0,
    tenorMonths: 3,
    monthlyInterestRatePct: 2,
    interestType: preset.interestType,
    upfrontFeePct: preset.defaultUpfrontFeePct,
    monthlyServiceFeePct: 0,
    serviceFeeIncludesPpn: false,
    monthlyAdminFeeRp: 0,
    paidInstallments: 0,
  });

  assert.equal(res.upfrontFeeRp, 0);
  assert.equal(res.disbursedAmount, 3_000_000);
  assert.equal(res.monthlyPayment, 1_060_000);
  assert.equal(res.principalRemaining, 3_000_000);
});

test('GoPay Pinjam applies monthly service fee with 11% PPN and upfront provisi', () => {
  const preset = getLoanProviderPreset('gopay_pinjam');
  const res = calculateLoanAutoValues({
    mode: 'from_principal',
    principalAmount: 2_000_000,
    monthlyPaymentInput: 0,
    tenorMonths: 2,
    monthlyInterestRatePct: preset.defaultMonthlyRatePct, // 1.26%
    interestType: preset.interestType,
    upfrontFeePct: preset.defaultUpfrontFeePct, // 1%
    monthlyServiceFeePct: preset.defaultMonthlyServiceFeePct, // 1.95%
    serviceFeeIncludesPpn: preset.defaultServiceFeeIncludesPpn, // true (+11% PPN)
    monthlyAdminFeeRp: 0,
    paidInstallments: 0,
  });

  assert.equal(res.upfrontFeeRp, 20_000);
  assert.equal(res.disbursedAmount, 1_980_000);
  assert.equal(res.monthlyInterestPart, 25_200); // 2,000,000 * 1.26%
  assert.equal(res.monthlyServiceFeeRp, 43_290); // 2,000,000 * 1.95% * 1.11
  assert.equal(res.monthlyPayment, 1_068_490);
});

test('Kredivo calculates 6% upfront admin deduction and 1.99% flat monthly interest', () => {
  const preset = getLoanProviderPreset('kredivo');
  const res = calculateLoanAutoValues({
    mode: 'from_principal',
    principalAmount: 5_000_000,
    monthlyPaymentInput: 0,
    tenorMonths: 3,
    monthlyInterestRatePct: preset.defaultMonthlyRatePct, // 1.99%
    interestType: preset.interestType,
    upfrontFeePct: preset.defaultUpfrontFeePct, // 6%
    monthlyServiceFeePct: 0,
    serviceFeeIncludesPpn: false,
    monthlyAdminFeeRp: 0,
    paidInstallments: 0,
  });

  assert.equal(res.upfrontFeeRp, 300_000);
  assert.equal(res.disbursedAmount, 4_700_000);
  assert.equal(res.monthlyInterestPart, 99_500);
  assert.equal(res.monthlyPayment, 1_766_167);
});

test('reverse calculation from monthly installment recovers principal and remaining balance', () => {
  const res = calculateLoanAutoValues({
    mode: 'from_installment',
    principalAmount: 0,
    monthlyPaymentInput: 1_054_000,
    tenorMonths: 3,
    monthlyInterestRatePct: 1.8,
    interestType: 'flat',
    upfrontFeePct: 1,
    monthlyServiceFeePct: 0,
    serviceFeeIncludesPpn: false,
    monthlyAdminFeeRp: 0,
    paidInstallments: 1,
  });

  assert.equal(res.valid, true);
  assert.ok(Math.abs(res.principalOriginal - 3_000_000) <= 5);
  assert.ok(Math.abs(res.principalRemaining - 2_000_000) <= 5);
});

test('efektif annuity balance decreases to zero at full tenor and matches payoff simulation', () => {
  const start = calculateLoanAutoValues({
    mode: 'from_principal',
    principalAmount: 12_000_000,
    monthlyPaymentInput: 0,
    tenorMonths: 12,
    monthlyInterestRatePct: 1,
    interestType: 'efektif',
    upfrontFeePct: 0,
    monthlyServiceFeePct: 0,
    serviceFeeIncludesPpn: false,
    monthlyAdminFeeRp: 0,
    paidInstallments: 0,
  });
  const end = calculateLoanAutoValues({
    mode: 'from_principal',
    principalAmount: 12_000_000,
    monthlyPaymentInput: 0,
    tenorMonths: 12,
    monthlyInterestRatePct: 1,
    interestType: 'efektif',
    upfrontFeePct: 0,
    monthlyServiceFeePct: 0,
    serviceFeeIncludesPpn: false,
    monthlyAdminFeeRp: 0,
    paidInstallments: 12,
  });

  assert.equal(start.principalRemaining, 12_000_000);
  assert.equal(end.principalRemaining, 0);

  const sim = simulatePayoff({
    debts: [
      {
        id: 'sim-1',
        ownerId: 'u1',
        name: 'Pinjaman Efektif',
        category: 'pinjaman',
        principalOriginal: start.principalOriginal,
        principalRemaining: start.principalRemaining,
        monthlyPayment: start.monthlyPayment,
        annualInterestRate: start.annualInterestRatePct,
        interestType: 'efektif',
        adminFeeMonthly: start.monthlyServiceFeeRp,
        tenorMonths: 12,
        dueDay: 15,
        notes: '',
        status: 'aktif',
      },
    ],
    extraMonthlyPayment: 0,
    strategy: 'avalanche',
    startDate: new Date(2026, 0, 1),
  });
  assert.equal(sim.months, 12);
});

test('estimatePaidInstallmentsFromStartDate clamps elapsed months accurately', () => {
  assert.equal(estimatePaidInstallmentsFromStartDate('2026-01-15', 12, '2026-04-20'), 3);
  assert.equal(estimatePaidInstallmentsFromStartDate('2026-01-15', 12, '2026-04-10'), 2);
  assert.equal(estimatePaidInstallmentsFromStartDate('2027-01-15', 12, '2026-04-10'), 0);
  assert.equal(estimatePaidInstallmentsFromStartDate('2024-01-15', 12, '2026-04-10'), 12);
  assert.equal(estimatePaidInstallmentsFromStartDate('invalid', 12, '2026-04-10'), 0);
});
