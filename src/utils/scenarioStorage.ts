import { AlternatingMode } from './alternatingPrepay';
import { EarlyPaymentRule } from './paymentRules';
import { AvailableLoanSource } from './survivalLoanPlanner';

export interface SavedAlternatingScenario {
  includeLiving: boolean;
  livingAmount: number;
  includeSavings: boolean;
  savingsAmount: number;
  mode: AlternatingMode;
  useMaxCap: boolean;
  customExtraInput: number;
  enforceProviderRules: boolean;
  ruleOverrides: Record<string, EarlyPaymentRule>;
  rotationIds: string[];
}

export interface SavedSurvivalScenario {
  survivalMonths: number;
  survivalExpense: number;
  urgentCashNeeded: number;
  includeLiquid: boolean;
  useCustomBorrow: boolean;
  customBorrowNet: number;
  stressPresetId: string;
  sources: AvailableLoanSource[];
}

const ALT_PREFIX = 'lunasi:scenario:alt:v1:';
const SURV_PREFIX = 'lunasi:scenario:surv:v1:';

export function loadAlternatingScenario(scopeKey: string): Partial<SavedAlternatingScenario> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${ALT_PREFIX}${scopeKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveAlternatingScenario(scopeKey: string, data: SavedAlternatingScenario): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${ALT_PREFIX}${scopeKey}`, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export function loadSurvivalScenario(scopeKey: string): Partial<SavedSurvivalScenario> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${SURV_PREFIX}${scopeKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSurvivalScenario(scopeKey: string, data: SavedSurvivalScenario): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${SURV_PREFIX}${scopeKey}`, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}
