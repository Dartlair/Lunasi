import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendAlternatingRotation, simulateAlternatingPrepay } from './alternatingPrepay';
import { DebtItem } from '../types';

function makeThreeDebts(prepaid = false): DebtItem[] {
  const start = prepaid ? '2027-03-01' : '';
  return [
    {
      id: 'sea',
      ownerId: 'u',
      name: 'SeaBank Pinjam',
      category: 'pinjaman',
      principalOriginal: 18_000_000,
      principalRemaining: 12_000_000,
      monthlyPayment: 1_500_000,
      annualInterestRate: 0,
      interestType: 'flat',
      tenorStartDate: prepaid ? '2027-02-01' : '',
      tenorEndDate: '2027-10-01',
      dueDay: 1,
      notes: '',
      status: 'aktif',
    },
    {
      id: 'sp1',
      ownerId: 'u',
      name: 'SPinjam 1',
      category: 'pinjaman',
      principalOriginal: 18_000_000,
      principalRemaining: 12_000_000,
      monthlyPayment: 1_500_000,
      annualInterestRate: 0,
      interestType: 'flat',
      tenorStartDate: start,
      tenorEndDate: '2027-11-06',
      dueDay: 6,
      notes: '',
      status: 'aktif',
    },
    {
      id: 'sp2',
      ownerId: 'u',
      name: 'SPinjam 2',
      category: 'pinjaman',
      principalOriginal: 18_000_000,
      principalRemaining: 12_000_000,
      monthlyPayment: 1_500_000,
      annualInterestRate: 0,
      interestType: 'flat',
      tenorStartDate: start,
      tenorEndDate: '2027-12-04',
      dueDay: 4,
      notes: '',
      status: 'aktif',
    },
  ];
}

test('single_rotate strictly alternates early payments across debts and never exceeds total income', () => {
  const debts = makeThreeDebts(false);
  const res = simulateAlternatingPrepay(debts, {
    monthlySalary: 10_000_000,
    additionalIncome: 2_000_000,
    includeLivingExpenses: true,
    livingExpenses: 4_000_000,
    includeEmergencySavings: true,
    emergencySavings: 1_500_000,
    rotationDebtIds: ['sea', 'sp1', 'sp2'],
    mode: 'single_rotate',
    referenceDate: new Date(2026, 11, 23),
  });

  // Income = 12M, essentials = 4M, savings = 1.5M, maxDebtBudget = 6.5M
  assert.equal(res.totalIncome, 12_000_000);
  assert.equal(res.maxDebtBudget, 6_500_000);
  assert.equal(res.initialMinimums, 4_500_000);
  assert.equal(res.safeInitialExtraCap, 2_000_000);
  assert.equal(res.neverExceedsIncome, true);

  // Month 1 -> SeaBank, Month 2 -> SPinjam 1, Month 3 -> SPinjam 2
  assert.equal(res.rows[0].allocations[0]?.debtId, 'sea');
  assert.equal(res.rows[1].allocations[0]?.debtId, 'sp1');
  assert.equal(res.rows[2].allocations[0]?.debtId, 'sp2');
  assert.equal(res.rows[0].earlyPaymentTotal, 2_000_000);

  for (const row of res.rows) {
    assert.ok(row.totalOutflow <= row.totalIncome, `Month ${row.monthIndex} exceeded income`);
    assert.equal(row.isShortfall, false);
  }
  assert.ok(res.monthsSaved > 0);
});

test('optional livingExpenses and emergencySavings toggles dynamically expand or shrink safe cap', () => {
  const debts = makeThreeDebts(false);
  const withBoth = simulateAlternatingPrepay(debts, {
    monthlySalary: 10_000_000,
    additionalIncome: 2_000_000,
    includeLivingExpenses: true,
    livingExpenses: 4_000_000,
    includeEmergencySavings: true,
    emergencySavings: 1_500_000,
    rotationDebtIds: ['sea', 'sp1', 'sp2'],
    mode: 'single_rotate',
    referenceDate: new Date(2026, 11, 23),
  });
  const withoutOptional = simulateAlternatingPrepay(debts, {
    monthlySalary: 10_000_000,
    additionalIncome: 2_000_000,
    includeLivingExpenses: false,
    livingExpenses: 4_000_000,
    includeEmergencySavings: false,
    emergencySavings: 1_500_000,
    rotationDebtIds: ['sea', 'sp1', 'sp2'],
    mode: 'single_rotate',
    referenceDate: new Date(2026, 11, 23),
  });

  assert.equal(withoutOptional.effectiveEssentials, 0);
  assert.equal(withoutOptional.effectiveSavings, 0);
  assert.equal(withoutOptional.safeInitialExtraCap, 7_500_000);
  assert.ok(withoutOptional.safeInitialExtraCap > withBoth.safeInitialExtraCap);
  assert.ok(withoutOptional.months < withBoth.months);
});

test('customExtraCap is clamped strictly to safe budget and shortfall sets earlyPayment to zero', () => {
  const debts = makeThreeDebts(false);
  const clamped = simulateAlternatingPrepay(debts, {
    monthlySalary: 8_000_000,
    additionalIncome: 0,
    includeLivingExpenses: true,
    livingExpenses: 2_500_000,
    includeEmergencySavings: false,
    emergencySavings: 1_000_000,
    rotationDebtIds: ['sea', 'sp1'],
    mode: 'single_rotate',
    customExtraCap: 50_000_000, // absurdly high input
    referenceDate: new Date(2026, 11, 23),
  });
  assert.equal(clamped.appliedMonthlyExtraCap, 1_000_000);
  assert.equal(clamped.rows[0].earlyPaymentTotal, 1_000_000);
  assert.equal(clamped.neverExceedsIncome, true);

  const shortfall = simulateAlternatingPrepay(debts, {
    monthlySalary: 5_000_000,
    additionalIncome: 0,
    includeLivingExpenses: true,
    livingExpenses: 2_000_000,
    includeEmergencySavings: false,
    emergencySavings: 0,
    rotationDebtIds: ['sea', 'sp1'],
    mode: 'single_rotate',
    referenceDate: new Date(2026, 11, 23),
  });
  assert.equal(shortfall.rows[0].isShortfall, true);
  assert.equal(shortfall.rows[0].earlyPaymentTotal, 0);
  assert.equal(shortfall.neverExceedsIncome, true);
});

test('split_rotate divides early payment across two alternating debts and prepaid debts accept early payments', () => {
  const debts = makeThreeDebts(true); // all future-start prepaid loans!
  const res = simulateAlternatingPrepay(debts, {
    monthlySalary: 10_000_000,
    additionalIncome: 0,
    includeLivingExpenses: true,
    livingExpenses: 4_000_000,
    includeEmergencySavings: true,
    emergencySavings: 1_000_000,
    rotationDebtIds: ['sea', 'sp1', 'sp2'],
    mode: 'split_rotate',
    customExtraCap: 3_000_000,
    referenceDate: new Date(2026, 11, 23),
  });

  // In month 1 (2027-01), all 3 scheduled minimums are paused, yet alternating early payments still apply!
  assert.equal(res.rows[0].minimumPaymentTotal, 0);
  assert.equal(res.rows[0].earlyPaymentTotal, 3_000_000);
  assert.equal(res.rows[0].allocations.length, 2);
  assert.equal(res.rows[0].allocations[0].debtId, 'sea');
  assert.equal(res.rows[0].allocations[0].amount, 1_500_000);
  assert.equal(res.rows[0].allocations[1].debtId, 'sp1');
  assert.equal(res.rows[0].allocations[1].amount, 1_500_000);
  // Month 2 rotates pair -> sp1 & sp2
  assert.equal(res.rows[1].allocations[0].debtId, 'sp1');
  assert.equal(res.rows[1].allocations[1].debtId, 'sp2');
  assert.equal(res.neverExceedsIncome, true);
});

test('recommendAlternatingRotation suggests sustainable rotations with positive monthly breathing room', () => {
  const debts = makeThreeDebts(false);
  debts[0].annualInterestRate = 24;
  debts[1].annualInterestRate = 12;
  debts[2].annualInterestRate = 6;

  const recs = recommendAlternatingRotation(debts, {
    monthlySalary: 14_500_000,
    additionalIncome: 1_500_000,
    includeLivingExpenses: true,
    livingExpenses: 4_200_000,
    includeEmergencySavings: true,
    emergencySavings: 1_200_000,
    rotationDebtIds: ['sea', 'sp1', 'sp2'],
    referenceDate: new Date(2026, 11, 23),
  });

  assert.equal(recs.length, 3);
  const primary = recs.find((r) => r.isPrimary);
  const gentle = recs.find((r) => r.id === 'lega');
  const optimal = recs.find((r) => r.id === 'hemat_bunga');

  assert.ok(primary && gentle && optimal);
  // Every recommendation must preserve positive living cushion (never squeezed to 0!)
  assert.ok(primary.monthlyBuffer > 0);
  assert.ok(gentle.monthlyBuffer >= primary.monthlyBuffer);
  assert.ok(primary.extraCap > 0);
  // Every recommendation with extra payment must genuinely beat baseline (rollover parity)
  assert.ok(primary.monthsSaved > 0, `primary monthsSaved was ${primary.monthsSaved}`);
  assert.ok(gentle.monthsSaved > 0, `gentle monthsSaved was ${gentle.monthsSaved}`);
  assert.ok(optimal.monthsSaved > 0, `optimal monthsSaved was ${optimal.monthsSaved}`);
  assert.ok(primary.interestSaved > 0, `primary interestSaved was ${primary.interestSaved}`);
  assert.ok(gentle.interestSaved > 0, `gentle interestSaved was ${gentle.interestSaved}`);
  assert.ok(optimal.interestSaved >= gentle.interestSaved);
});

test('recommendAlternatingRotation advises normal installments calmly when surplus is zero', () => {
  const debts = makeThreeDebts(false);
  const recs = recommendAlternatingRotation(debts, {
    monthlySalary: 5_000_000,
    additionalIncome: 0,
    includeLivingExpenses: true,
    livingExpenses: 2_000_000,
    includeEmergencySavings: false,
    emergencySavings: 0,
    rotationDebtIds: ['sea', 'sp1', 'sp2'],
    referenceDate: new Date(2026, 11, 23),
  });
  assert.equal(recs.length, 1);
  assert.equal(recs[0].extraCap, 0);
  assert.equal(recs[0].comfortStatus, 'ketat');
});

test('enforceProviderRules prevents double SeaBank payments, saves sinking fund for full payoff, and uses multi-month multiples for SPinjam', async () => {
  const { detectEarlyPaymentRule } = await import('./paymentRules');
  const debts = makeThreeDebts(false);
  assert.equal(detectEarlyPaymentRule(debts[0]), 'monthly_or_full'); // SeaBank Pinjam
  assert.equal(detectEarlyPaymentRule(debts[1]), 'multi_month'); // SPinjam 1
  assert.equal(detectEarlyPaymentRule(debts[2]), 'multi_month'); // SPinjam 2
  assert.equal(detectEarlyPaymentRule({ name: 'Cicilan Motor', notes: '' }), 'flexible');

  const res = simulateAlternatingPrepay(debts, {
    monthlySalary: 11_000_000,
    additionalIncome: 1_000_000,
    includeLivingExpenses: true,
    livingExpenses: 4_000_000,
    includeEmergencySavings: true,
    emergencySavings: 1_000_000,
    rotationDebtIds: ['sea', 'sp1', 'sp2'],
    mode: 'single_rotate',
    customExtraCap: 2_500_000,
    enforceProviderRules: true,
    referenceDate: new Date(2026, 11, 23),
  });

  assert.equal(res.providerRulesApplied, true);
  assert.equal(res.neverExceedsIncome, true);
  assert.ok(res.sinkingFundPeak > 0, 'Expected sinking fund to accumulate for SeaBank full payoff');

  // Verify Month 1 (SeaBank turn): NO partial double payment on SeaBank; money goes into sinking fund!
  assert.equal(res.rows[0].allocations.filter((a) => a.debtId === 'sea').length, 0);
  assert.equal(res.rows[0].sinkingFundContribution, 2_500_000);
  assert.equal(res.rows[0].sinkingFundTargetName, 'SeaBank Pinjam');

  // Verify Month 2 (SPinjam 1 turn): integer multiple of 1.5M (1x = 1.5M), remainder 1M parked in SeaBank sinking fund!
  const sp1Month2 = res.rows[1].allocations.find((a) => a.debtId === 'sp1');
  assert.ok(sp1Month2);
  assert.equal(sp1Month2.amount, 1_500_000);
  assert.equal(sp1Month2.installmentMultiple, 1);
  assert.equal(sp1Month2.paymentKind, 'multi_month');
  assert.equal(res.rows[1].sinkingFundContribution, 1_000_000);

  // Verify EVERY SeaBank allocation across all months is strictly a FULL PAYOFF (never partial double!)
  for (const row of res.rows) {
    assert.ok(row.totalOutflow <= row.totalIncome, `Month ${row.monthIndex} exceeded income`);
    for (const alloc of row.allocations) {
      if (alloc.debtId === 'sea') {
        assert.equal(alloc.paymentKind, 'full_payoff');
        assert.equal(alloc.paidOffThisMonth, true);
      }
      if ((alloc.debtId === 'sp1' || alloc.debtId === 'sp2') && alloc.paymentKind === 'multi_month') {
        assert.equal(alloc.amount % 1_500_000, 0, 'SPinjam multi_month must be exact installment multiple');
      }
    }
  }
});

test('paymentRuleOverrides allows overriding provider rule per debt', () => {
  const debts = makeThreeDebts(false);
  // Override SeaBank to flexible so Month 1 pays extra directly without sinking fund
  const res = simulateAlternatingPrepay(debts, {
    monthlySalary: 11_000_000,
    additionalIncome: 0,
    includeLivingExpenses: true,
    livingExpenses: 4_000_000,
    includeEmergencySavings: false,
    emergencySavings: 0,
    rotationDebtIds: ['sea', 'sp1'],
    mode: 'single_rotate',
    customExtraCap: 2_000_000,
    enforceProviderRules: true,
    paymentRuleOverrides: { sea: 'flexible' },
    referenceDate: new Date(2026, 11, 23),
  });

  assert.equal(res.rows[0].allocations[0]?.debtId, 'sea');
  assert.equal(res.rows[0].allocations[0]?.amount, 2_000_000);
  assert.equal(res.rows[0].sinkingFundContribution, 0);
});
