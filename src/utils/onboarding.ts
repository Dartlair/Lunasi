import {
  MaritalStatus,
  OccupationStatus,
  PayoffStrategy,
  PrimaryFinancialGoal,
} from '../types';

export interface OnboardingProfileValidationResult {
  valid: boolean;
  error?: string;
}

export function getAgeStageInsight(age: number): string {
  if (!Number.isFinite(age) || age <= 0) {
    return 'Usia membantu menyesuaikan rekomendasi dana darurat & ritme pelunasan.';
  }
  if (age < 25) {
    return 'Fase fondasi awal: lunasi cicilan konsumtif lebih dulu agar skor kredit dan tabungan cepat tumbuh.';
  }
  if (age <= 35) {
    return 'Fase produktif bertumbuh: seimbangkan percepatan pelunasan bunga tinggi dengan dana darurat 3–6 bulan.';
  }
  if (age <= 50) {
    return 'Fase mapan & tanggungan: prioritaskan arus kas lega dan tekan hutang berbunga tinggi sebelum masa pensiun.';
  }
  return 'Fase perlindungan aset: jaga rasio cicilan serendah mungkin dan prioritaskan dana likuid yang aman.';
}

export function getRecommendedStrategyForGoal(goal: PrimaryFinancialGoal): PayoffStrategy {
  if (goal === 'cicilan_ringan' || goal === 'atur_arus_kas') {
    return 'snowball';
  }
  return 'avalanche';
}

export function validateProfileStep(input: {
  displayName: string;
  age: number;
  occupationStatus: OccupationStatus;
  maritalStatus: MaritalStatus;
}): OnboardingProfileValidationResult {
  const name = input.displayName.trim();
  if (name.length < 2) {
    return { valid: false, error: 'Masukkan nama panggilan minimal 2 huruf.' };
  }
  if (name.length > 60) {
    return { valid: false, error: 'Nama panggilan maksimal 60 karakter.' };
  }
  if (!Number.isInteger(input.age) || input.age < 15 || input.age > 100) {
    return { valid: false, error: 'Masukkan usia antara 15 sampai 100 tahun.' };
  }
  return { valid: true };
}

export function getRecommendedEmergencyFundMonths(maritalStatus: MaritalStatus): number {
  if (maritalStatus === 'menikah_anak') return 9;
  if (maritalStatus === 'menikah') return 6;
  return 4;
}

export function calculateRecommendedEmergencyGoal(
  livingExpenses: number,
  maritalStatus: MaritalStatus,
): number {
  const base = Math.max(0, livingExpenses);
  if (base <= 0) return 0;
  return Math.round((base * getRecommendedEmergencyFundMonths(maritalStatus)) / 100_000) * 100_000;
}
