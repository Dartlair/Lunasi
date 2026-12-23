import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateRecommendedEmergencyGoal,
  getAgeStageInsight,
  getRecommendedEmergencyFundMonths,
  getRecommendedStrategyForGoal,
  validateProfileStep,
} from './onboarding';

test('validateProfileStep enforces name length and valid age range', () => {
  assert.equal(
    validateProfileStep({ displayName: 'A', age: 25, occupationStatus: 'karyawan', maritalStatus: 'lajang' }).valid,
    false,
  );
  assert.equal(
    validateProfileStep({ displayName: 'Budi', age: 12, occupationStatus: 'mahasiswa', maritalStatus: 'lajang' }).valid,
    false,
  );
  assert.equal(
    validateProfileStep({ displayName: 'Budi', age: 29, occupationStatus: 'karyawan', maritalStatus: 'menikah' }).valid,
    true,
  );
});

test('getAgeStageInsight returns distinct guidance per age group', () => {
  assert.ok(getAgeStageInsight(22).includes('fondasi'));
  assert.ok(getAgeStageInsight(30).includes('produktif'));
  assert.ok(getAgeStageInsight(45).includes('mapan'));
  assert.ok(getAgeStageInsight(60).includes('perlindungan'));
});

test('getRecommendedStrategyForGoal maps goals cleanly', () => {
  assert.equal(getRecommendedStrategyForGoal('bebas_hutang_cepat'), 'avalanche');
  assert.equal(getRecommendedStrategyForGoal('cicilan_ringan'), 'snowball');
  assert.equal(getRecommendedStrategyForGoal('dana_darurat'), 'avalanche');
  assert.equal(getRecommendedStrategyForGoal('atur_arus_kas'), 'snowball');
});

test('emergency fund target scales with marital status', () => {
  assert.equal(getRecommendedEmergencyFundMonths('lajang'), 4);
  assert.equal(getRecommendedEmergencyFundMonths('menikah'), 6);
  assert.equal(getRecommendedEmergencyFundMonths('menikah_anak'), 9);
  assert.equal(calculateRecommendedEmergencyGoal(4_000_000, 'lajang'), 16_000_000);
  assert.equal(calculateRecommendedEmergencyGoal(4_000_000, 'menikah_anak'), 36_000_000);
});
