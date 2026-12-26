import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  HeartHandshake,
  Repeat2,
  ShieldCheck,
} from 'lucide-react';
import { DebtItem, UserSettings } from '../types';
import {
  AlternatingMode,
  recommendAlternatingRotation,
  RotationRecommendation,
  simulateAlternatingPrepay,
} from '../utils/alternatingPrepay';
import {
  formatDurationID,
  formatIDR,
  formatIDRCompact,
} from '../utils/debtMath';
import {
  EarlyPaymentRule,
  PAYMENT_RULE_OPTIONS,
  resolveEarlyPaymentRule,
} from '../utils/paymentRules';
import { isDebtPrepaidForPeriod } from '../utils/prepaidMath';
import {
  loadAlternatingScenario,
  saveAlternatingScenario,
} from '../utils/scenarioStorage';
import { RupiahInput } from './RupiahInput';

interface AlternatingPrepayCardProps {
  debts: DebtItem[];
  settings: UserSettings;
  currentPeriodKey?: string;
  persistenceKey?: string;
  onApplyExtraBudget?: (amount: number) => void;
}

const MODE_OPTIONS: { id: AlternatingMode; label: string; hint: string }[] = [
  {
    id: 'single_rotate',
    label: 'Selang-Seling 1 Hutang',
    hint: 'Tiap bulan bayar awal fokus 1 hutang bergilir',
  },
  {
    id: 'split_rotate',
    label: '2 Hutang Bergilir',
    hint: 'Nominal ekstra dibagi 2 hutang bergilir tiap bulan',
  },
  {
    id: 'priority_fill',
    label: 'Urutan Fokus',
    hint: 'Selesaikan hutang pertama dulu lalu lanjut berikutnya',
  },
];

export function AlternatingPrepayCard({
  debts,
  settings,
  currentPeriodKey,
  persistenceKey = 'local-preview',
  onApplyExtraBudget,
}: AlternatingPrepayCardProps) {
  const activeDebts = useMemo(
    () => debts.filter((d) => d.status === 'aktif' && d.principalRemaining > 0),
    [debts],
  );

  const savedInitial = useMemo(() => loadAlternatingScenario(persistenceKey), [persistenceKey]);
  const hydratedKeyRef = useRef(persistenceKey);

  // Local optional scenario adjustments (never mutates user settings unexpectedly)
  const [includeLiving, setIncludeLiving] = useState(savedInitial?.includeLiving ?? true);
  const [livingAmount, setLivingAmount] = useState(
    savedInitial?.livingAmount ?? settings.livingExpenses,
  );
  const [includeSavings, setIncludeSavings] = useState(savedInitial?.includeSavings ?? true);
  const [savingsAmount, setSavingsAmount] = useState(
    savedInitial?.savingsAmount ?? settings.emergencySavings,
  );
  const [mode, setMode] = useState<AlternatingMode>(savedInitial?.mode ?? 'single_rotate');
  const [useMaxCap, setUseMaxCap] = useState(savedInitial?.useMaxCap ?? true);
  const [customExtraInput, setCustomExtraInput] = useState<number>(
    savedInitial?.customExtraInput ?? 0,
  );
  const [enforceProviderRules, setEnforceProviderRules] = useState(
    savedInitial?.enforceProviderRules ?? true,
  );
  const [ruleOverrides, setRuleOverrides] = useState<Record<string, EarlyPaymentRule>>(
    savedInitial?.ruleOverrides ?? {},
  );
  const [showAllMonths, setShowAllMonths] = useState(false);
  const [justAppliedCap, setJustAppliedCap] = useState(false);

  // Reload saved scenario if persistenceKey switches (e.g. login)
  useEffect(() => {
    if (hydratedKeyRef.current === persistenceKey) return;
    hydratedKeyRef.current = persistenceKey;
    const saved = loadAlternatingScenario(persistenceKey);
    if (saved) {
      if (saved.includeLiving !== undefined) setIncludeLiving(saved.includeLiving);
      if (saved.livingAmount !== undefined) setLivingAmount(saved.livingAmount);
      if (saved.includeSavings !== undefined) setIncludeSavings(saved.includeSavings);
      if (saved.savingsAmount !== undefined) setSavingsAmount(saved.savingsAmount);
      if (saved.mode) setMode(saved.mode);
      if (saved.useMaxCap !== undefined) setUseMaxCap(saved.useMaxCap);
      if (saved.customExtraInput !== undefined) setCustomExtraInput(saved.customExtraInput);
      if (saved.enforceProviderRules !== undefined) setEnforceProviderRules(saved.enforceProviderRules);
      if (saved.ruleOverrides) setRuleOverrides(saved.ruleOverrides);
      if (Array.isArray(saved.rotationIds) && saved.rotationIds.length > 0) {
        setRotationIds(saved.rotationIds);
      }
    }
  }, [persistenceKey]);

  // Sync defaults smoothly when user changes salary/living/savings in top section (only if not customized)
  const prevSettingsLivingRef = useRef(settings.livingExpenses);
  useEffect(() => {
    if (prevSettingsLivingRef.current !== settings.livingExpenses) {
      prevSettingsLivingRef.current = settings.livingExpenses;
      setLivingAmount(settings.livingExpenses);
    }
  }, [settings.livingExpenses]);

  const prevSettingsSavingsRef = useRef(settings.emergencySavings);
  useEffect(() => {
    if (prevSettingsSavingsRef.current !== settings.emergencySavings) {
      prevSettingsSavingsRef.current = settings.emergencySavings;
      setSavingsAmount(settings.emergencySavings);
    }
  }, [settings.emergencySavings]);

  // Manage ordered rotation list across active debts
  const [rotationIds, setRotationIds] = useState<string[]>(() => {
    if (Array.isArray(savedInitial?.rotationIds) && savedInitial.rotationIds.length > 0) {
      return savedInitial.rotationIds;
    }
    return activeDebts
      .filter((d) => d.paymentPriority !== 'ditunda')
      .map((d) => d.id);
  });

  // Keep rotationIds synchronized when debts are added/removed/paid off
  useEffect(() => {
    const validSet = new Set(activeDebts.map((d) => d.id));
    setRotationIds((prev) => {
      const kept = prev.filter((id) => validSet.has(id));
      if (kept.length > 0) return kept;
      return activeDebts
        .filter((d) => d.paymentPriority !== 'ditunda')
        .map((d) => d.id);
    });
  }, [activeDebts]);

  // Auto-persist scenario state
  useEffect(() => {
    saveAlternatingScenario(persistenceKey, {
      includeLiving,
      livingAmount,
      includeSavings,
      savingsAmount,
      mode,
      useMaxCap,
      customExtraInput,
      enforceProviderRules,
      ruleOverrides,
      rotationIds,
    });
  }, [
    persistenceKey,
    includeLiving,
    livingAmount,
    includeSavings,
    savingsAmount,
    mode,
    useMaxCap,
    customExtraInput,
    enforceProviderRules,
    ruleOverrides,
    rotationIds,
  ]);

  const result = useMemo(
    () =>
      simulateAlternatingPrepay(debts, {
        monthlySalary: settings.monthlySalary,
        additionalIncome: settings.additionalIncome,
        includeLivingExpenses: includeLiving,
        livingExpenses: livingAmount,
        includeEmergencySavings: includeSavings,
        emergencySavings: savingsAmount,
        rotationDebtIds: rotationIds,
        mode,
        customExtraCap: useMaxCap ? null : customExtraInput,
        enforceProviderRules,
        paymentRuleOverrides: ruleOverrides,
      }),
    [
      debts,
      settings.monthlySalary,
      settings.additionalIncome,
      includeLiving,
      livingAmount,
      includeSavings,
      savingsAmount,
      rotationIds,
      mode,
      useMaxCap,
      customExtraInput,
      enforceProviderRules,
      ruleOverrides,
    ],
  );

  const recommendations = useMemo(
    () =>
      recommendAlternatingRotation(debts, {
        monthlySalary: settings.monthlySalary,
        additionalIncome: settings.additionalIncome,
        includeLivingExpenses: includeLiving,
        livingExpenses: livingAmount,
        includeEmergencySavings: includeSavings,
        emergencySavings: savingsAmount,
        rotationDebtIds: rotationIds,
        enforceProviderRules,
        paymentRuleOverrides: ruleOverrides,
      }),
    [
      debts,
      settings.monthlySalary,
      settings.additionalIncome,
      includeLiving,
      livingAmount,
      includeSavings,
      savingsAmount,
      rotationIds,
      enforceProviderRules,
      ruleOverrides,
    ],
  );

  const applyRecommendation = (rec: RotationRecommendation) => {
    setMode(rec.mode);
    setRotationIds(rec.rotationDebtIds);
    setUseMaxCap(false);
    setCustomExtraInput(rec.extraCap);
  };

  const isRecommendationActive = (rec: RotationRecommendation) =>
    mode === rec.mode &&
    !useMaxCap &&
    customExtraInput === rec.extraCap &&
    rec.rotationDebtIds.length === rotationIds.length &&
    rec.rotationDebtIds.every((id, idx) => rotationIds[idx] === id);

  const toggleDebtInRotation = (debtId: string) => {
    setRotationIds((prev) =>
      prev.includes(debtId) ? prev.filter((id) => id !== debtId) : [...prev, debtId],
    );
  };

  const moveDebtOrder = (debtId: string, dir: -1 | 1) => {
    setRotationIds((prev) => {
      const idx = prev.indexOf(debtId);
      if (idx === -1) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const sortRotation = (by: 'rate' | 'balance') => {
    setRotationIds((prev) => {
      const map = new Map(activeDebts.map((d) => [d.id, d]));
      return [...prev].sort((a, b) => {
        const da = map.get(a);
        const db = map.get(b);
        if (!da || !db) return 0;
        return by === 'rate'
          ? db.annualInterestRate - da.annualInterestRate
          : da.principalRemaining - db.principalRemaining;
      });
    });
  };

  // Ordered display list: selected debts first (in exact rotation order), then unselected debts
  const orderedDebts = useMemo(() => {
    const selectedOrder = new Map(rotationIds.map((id, idx) => [id, idx]));
    return [...activeDebts].sort((a, b) => {
      const ia = selectedOrder.has(a.id) ? selectedOrder.get(a.id)! : 9999;
      const ib = selectedOrder.has(b.id) ? selectedOrder.get(b.id)! : 9999;
      if (ia !== ib) return ia - ib;
      return a.name.localeCompare(b.name);
    });
  }, [activeDebts, rotationIds]);

  // First-month budget guardrail segments (normalized to 100% of totalIncome)
  const sampleRow = result.rows[0];
  const barBase = Math.max(1, result.totalIncome);
  const segEssentials = result.effectiveEssentials;
  const segSavings = result.effectiveSavings;
  const segMinimum = sampleRow?.minimumPaymentTotal ?? result.initialMinimums;
  const segEarly =
    (sampleRow?.earlyPaymentTotal ?? 0) + (sampleRow?.sinkingFundContribution ?? 0);
  const segRemaining = Math.max(0, result.totalIncome - segEssentials - segSavings - segMinimum - segEarly);

  const visibleRows = showAllMonths ? result.rows : result.rows.slice(0, 12);

  if (activeDebts.length === 0) return null;

  return (
    <section
      data-testid="alternating-prepay-card"
      className="bg-white border border-[#E0E6E3] rounded-xl p-6 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-[#E6F2EC] text-[#0F5132] flex items-center justify-center shrink-0 mt-0.5">
            <Repeat2 className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-base font-semibold text-[#111C18]">
              Skenario Bayar Awal Selang-Seling
            </h3>
            <p className="text-xs text-[#52635B] mt-0.5">
              Giliran bayar lebih awal / di depan pada beberapa hutang terpilih — otomatis dikunci agar tidak melebihi gaji bersih &amp; pendapatan tambahan.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0 md:justify-end">
          <div className="flex items-center gap-1.5 text-xs">
            <ShieldCheck className="w-4 h-4 text-[#0F5132] shrink-0" />
            <span className={result.shortfallMonthsCount > 0 ? 'text-[#92400E] font-medium' : 'text-[#0F5132] font-medium'}>
              {result.shortfallMonthsCount > 0
                ? `Batas gaji penuh di ${result.shortfallMonthsCount} bulan`
                : 'Aman dalam batas gaji'}
            </span>
          </div>
          {onApplyExtraBudget && (
            <button
              type="button"
              data-testid="alt-apply-budget-btn"
              onClick={() => {
                onApplyExtraBudget(result.appliedMonthlyExtraCap);
                setJustAppliedCap(true);
                window.setTimeout(() => setJustAppliedCap(false), 2500);
              }}
              className="px-3 py-1.5 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg transition-colors whitespace-nowrap"
            >
              {justAppliedCap ? 'Tersinkron ke Ekstra!' : 'Terapkan ke Anggaran Ekstra'}
            </button>
          )}
        </div>
      </div>

      {/* Row 1: Total Income Ceiling + Optional Deduction Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 bg-[#F9FBFA] rounded-lg p-4 space-y-2">
          <p className="text-xs text-[#52635B]">Plafon Gaji + Pendapatan Tambahan</p>
          <p className="text-xl font-mono font-bold tabular-nums text-[#111C18]">
            {formatIDR(result.totalIncome)}
          </p>
          <p className="text-[11px] text-[#73847C] font-mono tabular-nums">
            Gaji {formatIDRCompact(settings.monthlySalary)} + Tambahan {formatIDRCompact(settings.additionalIncome)}
          </p>
          <div className="pt-2 border-t border-[#E0E6E3] flex items-baseline justify-between text-xs">
            <span className="text-[#52635B]">Maks. bayar awal / bln</span>
            <span className="font-mono font-semibold tabular-nums text-[#0F5132]">
              {formatIDR(result.safeInitialExtraCap)}
            </span>
          </div>
        </div>

        {/* Optional Pengeluaran Pokok */}
        <div className="lg:col-span-4 bg-[#F9FBFA] rounded-lg p-4 space-y-2.5">
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-xs font-medium text-[#111C18]">
              Pengeluaran Pokok (opsional)
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#52635B]">
              <input
                type="checkbox"
                checked={includeLiving}
                onChange={(e) => setIncludeLiving(e.target.checked)}
                className="w-4 h-4 accent-[#0F5132] rounded"
              />
              {includeLiving ? 'Dipotong' : 'Lewati'}
            </span>
          </label>
          <RupiahInput
            aria-label="Nominal pengeluaran pokok skenario"
            disabled={!includeLiving}
            value={livingAmount}
            onChange={setLivingAmount}
            className={`w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white transition-opacity ${
              !includeLiving ? 'opacity-45 cursor-not-allowed' : ''
            }`}
          />
          <p className="text-[11px] text-[#73847C]">
            {includeLiving
              ? `${formatIDR(livingAmount)} dicadangkan sebelum alokasi hutang`
              : 'Tidak mengurangi plafon skenario ini'}
          </p>
        </div>

        {/* Optional Tabungan / Dana Darurat */}
        <div className="lg:col-span-4 bg-[#F9FBFA] rounded-lg p-4 space-y-2.5">
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-xs font-medium text-[#111C18]">
              Tabungan / Dana Darurat (opsional)
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#52635B]">
              <input
                type="checkbox"
                checked={includeSavings}
                onChange={(e) => setIncludeSavings(e.target.checked)}
                className="w-4 h-4 accent-[#0F5132] rounded"
              />
              {includeSavings ? 'Dipotong' : 'Lewati'}
            </span>
          </label>
          <RupiahInput
            aria-label="Nominal tabungan atau dana darurat skenario"
            disabled={!includeSavings}
            value={savingsAmount}
            onChange={setSavingsAmount}
            className={`w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white transition-opacity ${
              !includeSavings ? 'opacity-45 cursor-not-allowed' : ''
            }`}
          />
          <p className="text-[11px] text-[#73847C]">
            {includeSavings
              ? `${formatIDR(savingsAmount)} tetap disisihkan tiap bulan`
              : 'Dialihkan sementara untuk mempercepat lunas'}
          </p>
        </div>
      </div>

      {/* Budget Guardrail Stacked Bar (Month 1 Breakdown vs 100% Income) */}
      {result.totalIncome > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#111C18]">
              Komposisi Arus Kas Bulan ke-1 vs Pemasukan (100%)
            </span>
            <span className="font-mono tabular-nums text-[#52635B]">
              Total keluar {formatIDR(segEssentials + segSavings + segMinimum + segEarly)} / {formatIDR(result.totalIncome)}
            </span>
          </div>
          <div className="h-3 w-full bg-[#EEF2F0] rounded-full overflow-hidden flex">
            {segEssentials > 0 && (
              <div
                className="h-full bg-[#94A3B8]"
                style={{ width: `${Math.min(100, (segEssentials / barBase) * 100)}%` }}
                title={`Pengeluaran pokok: ${formatIDR(segEssentials)}`}
              />
            )}
            {segSavings > 0 && (
              <div
                className="h-full bg-[#64748B]"
                style={{ width: `${Math.min(100, (segSavings / barBase) * 100)}%` }}
                title={`Tabungan / dana darurat: ${formatIDR(segSavings)}`}
              />
            )}
            {segMinimum > 0 && (
              <div
                className="h-full bg-[#B45309]"
                style={{ width: `${Math.min(100, (segMinimum / barBase) * 100)}%` }}
                title={`Cicilan minimum: ${formatIDR(segMinimum)}`}
              />
            )}
            {segEarly > 0 && (
              <div
                className="h-full bg-[#0F5132]"
                style={{ width: `${Math.min(100, (segEarly / barBase) * 100)}%` }}
                title={`Bayar awal ekstra: ${formatIDR(segEarly)}`}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#52635B]">
            {segEssentials > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#94A3B8]" />
                Pokok {formatIDRCompact(segEssentials)}
              </span>
            )}
            {segSavings > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#64748B]" />
                Tabungan {formatIDRCompact(segSavings)}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#B45309]" />
              Cicilan min. {formatIDRCompact(segMinimum)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#0F5132]" />
              Bayar awal {formatIDRCompact(segEarly)}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#0F5132]">
              Sisa napas {formatIDRCompact(segRemaining)}
            </span>
          </div>
        </div>
      )}

      {/* Rekomendasi Rotasi Sehat (Tidak Menjepit) */}
      {recommendations.length > 0 && (
        <div
          data-testid="alt-recommendations"
          className="pt-4 border-t border-[#EEF2F0] space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 text-[#0F5132] shrink-0" />
              <p className="text-sm font-semibold text-[#111C18]">
                Rekomendasi Rotasi Sehat &amp; Tidak Menjepit
              </p>
            </div>
            <p className="text-[11px] text-[#73847C]">
              Menyisakan ruang napas di luar pokok &amp; tabungan
            </p>
          </div>

          <div
            className={`grid grid-cols-1 gap-3 ${
              recommendations.length >= 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-1'
            }`}
          >
            {recommendations.map((rec) => {
              const active = isRecommendationActive(rec);
              return (
                <div
                  key={rec.id}
                  className={`rounded-xl p-4 border flex flex-col justify-between gap-3 transition-colors duration-150 ${
                    rec.isPrimary
                      ? 'priority-focus-row border-[#0F5132]/30'
                      : 'bg-[#F9FBFA] border-[#E0E6E3]'
                  }`}
                >
                  <div className="space-y-2">
                    <div>
                      <p
                        className={`text-sm font-semibold leading-snug ${
                          rec.isPrimary ? 'text-[#0F5132]' : 'text-[#111C18]'
                        }`}
                      >
                        {rec.title}
                      </p>
                      <p className="text-[11px] text-[#73847C] mt-0.5">
                        {rec.tagline}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                      <div>
                        <p className="text-[10px] text-[#73847C]">Bayar awal / bln</p>
                        <p className="font-mono tabular-nums font-semibold text-[#111C18]">
                          {formatIDRCompact(rec.extraCap)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#73847C]">Sisa napas / bln</p>
                        <p
                          className={`font-mono tabular-nums font-semibold ${
                            rec.comfortStatus === 'ketat'
                              ? 'text-[#92400E]'
                              : 'text-[#0F5132]'
                          }`}
                        >
                          {formatIDRCompact(rec.monthlyBuffer)}
                        </p>
                      </div>
                    </div>

                    <p className="text-[11px] font-mono tabular-nums text-[#52635B]">
                      Lunas {rec.payoffDateLabel}
                      {rec.monthsSaved > 0 ? ` · ${formatDurationID(rec.monthsSaved)} lebih cepat` : ''}
                      {rec.interestSaved > 0 ? ` · hemat ${formatIDRCompact(rec.interestSaved)}` : ''}
                    </p>

                    <p className="text-[11px] text-[#52635B] leading-relaxed">
                      {rec.reason}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => applyRecommendation(rec)}
                    disabled={active}
                    className={`w-full px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#E6F2EC] text-[#0F5132] cursor-default'
                        : rec.isPrimary
                        ? 'bg-[#0F5132] hover:bg-[#0B3E26] text-white'
                        : 'bg-white border border-[#D4DCD8] hover:bg-[#EEF2F0] text-[#111C18]'
                    }`}
                  >
                    {active ? 'Sedang Diterapkan' : 'Terapkan Rekomendasi'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Row 2: Mode Switch + Cap Target + Debt Rotation Picker */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 pt-4 border-t border-[#EEF2F0]">
        <div className="xl:col-span-5 space-y-4">
          <div>
            <p className="text-xs font-medium text-[#111C18] mb-2">Pola Rotasi Pembayaran Awal</p>
            <div className="grid grid-cols-1 gap-1.5">
              {MODE_OPTIONS.map((opt) => {
                const active = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors duration-150 ${
                      active
                        ? 'bg-[#E6F2EC] border-[#0F5132]/40 text-[#111C18]'
                        : 'bg-white border-[#E0E6E3] text-[#52635B] hover:bg-[#F9FBFA]'
                    }`}
                  >
                    <p className={`text-xs font-semibold ${active ? 'text-[#0F5132]' : 'text-[#111C18]'}`}>
                      {opt.label}
                    </p>
                    <p className="text-[11px] text-[#73847C] mt-0.5">{opt.hint}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[#EEF2F0] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="alt-cap-input" className="text-xs font-medium text-[#111C18]">
                Batas Bayar Awal / Bulan
              </label>
              <button
                type="button"
                onClick={() => setUseMaxCap(true)}
                className="text-[11px] font-medium text-[#0F5132] hover:underline whitespace-nowrap"
              >
                Pakai Maks. Aman
              </button>
            </div>
            <div className="flex items-center gap-2">
              <RupiahInput
                id="alt-cap-input"
                value={useMaxCap ? result.safeInitialExtraCap : customExtraInput}
                onChange={(val) => {
                  setUseMaxCap(false);
                  setCustomExtraInput(val);
                }}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg"
              />
            </div>
            <p className="text-[11px] text-[#73847C]">
              {useMaxCap
                ? `Otomatis memakai sisa aman tiap bulan dan menggulung cicilan yang sudah lunas (bulan ke-1: ${formatIDR(result.safeInitialExtraCap)}).`
                : `Otomatis menggulung cicilan yang sudah lunas tanpa memotong ruang napas (bulan ke-1: ${formatIDR(result.appliedMonthlyExtraCap)}).`}
            </p>
          </div>
          <div className="pt-3 border-t border-[#EEF2F0]">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                data-testid="toggle-provider-rules"
                checked={enforceProviderRules}
                onChange={(e) => setEnforceProviderRules(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-[#0F5132] rounded shrink-0"
              />
              <span className="space-y-0.5">
                <span className="block text-xs font-medium text-[#111C18]">
                  Terapkan aturan penyedia (SeaBank &amp; SPinjam)
                </span>
                <span className="block text-[11px] text-[#73847C] leading-snug">
                  SeaBank hanya 1× cicilan/bln (kelebihan ditabung sampai cukup lunas total); SPinjam dibayar kelipatan beberapa bulan sekaligus.
                </span>
              </span>
            </label>
          </div>
        </div>

        {/* Debt Checklist & Order Controls */}
        <div className="xl:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#111C18]">
              Pilih &amp; Urutkan Hutang Giliran ({rotationIds.length}/{activeDebts.length} dipilih)
            </p>
            <div className="flex items-center gap-3 text-[11px]">
              <button
                type="button"
                onClick={() => sortRotation('rate')}
                className="text-[#0F5132] hover:underline whitespace-nowrap"
              >
                Urutkan bunga tertinggi
              </button>
              <button
                type="button"
                onClick={() => sortRotation('balance')}
                className="text-[#0F5132] hover:underline whitespace-nowrap"
              >
                Urutkan saldo terkecil
              </button>
            </div>
          </div>

          <div className="divide-y divide-[#EEF2F0] border border-[#E0E6E3] rounded-lg overflow-hidden">
            {orderedDebts.map((debt) => {
              const idx = rotationIds.indexOf(debt.id);
              const selected = idx !== -1;
              const isPrepaid = currentPeriodKey ? isDebtPrepaidForPeriod(debt, currentPeriodKey) : false;
              const isDeferred = debt.paymentPriority === 'ditunda';
              return (
                <div
                  key={debt.id}
                  className={`px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 transition-colors duration-150 ${
                    selected ? 'bg-[#F9FBFA]' : 'hover:bg-[#F9FBFA]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleDebtInRotation(debt.id)}
                    className="flex items-center gap-3 text-left min-w-0 flex-1"
                  >
                    <span
                      className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                        selected
                          ? 'bg-[#0F5132] border-[#0F5132] text-white'
                          : 'border-[#D4DCD8] bg-white'
                      }`}
                    >
                      {selected && <Check className="w-3.5 h-3.5" />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#111C18] truncate">
                        {selected && (
                          <span className="font-mono text-xs text-[#0F5132] mr-2">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                        )}
                        {debt.name}
                      </p>
                      <p className="text-[11px] text-[#73847C] font-mono tabular-nums leading-snug mt-0.5">
                        Cicilan {formatIDRCompact(debt.monthlyPayment)}/bln · Sisa {formatIDRCompact(debt.principalRemaining)} · {debt.annualInterestRate.toFixed(1)}%
                        {isPrepaid ? ' · di depan' : ''}
                        {isDeferred ? ' · ditunda' : ''}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center justify-between sm:justify-end gap-1.5 pl-8 sm:pl-0 shrink-0">
                    {enforceProviderRules && (
                      <select
                        aria-label={`Aturan bayar awal ${debt.name}`}
                        value={resolveEarlyPaymentRule(debt, ruleOverrides)}
                        onChange={(e) =>
                          setRuleOverrides((prev) => ({
                            ...prev,
                            [debt.id]: e.target.value as EarlyPaymentRule,
                          }))
                        }
                        className="px-2 py-1 text-[11px] text-[#52635B] bg-white border border-[#D4DCD8] rounded-md max-w-[148px] sm:max-w-[128px] focus:outline-none focus:ring-1 focus:ring-[#0F5132]/30"
                      >
                        {PAYMENT_RULE_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.shortLabel}
                          </option>
                        ))}
                      </select>
                    )}

                    {selected && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label={`Naikkan urutan ${debt.name}`}
                          disabled={idx === 0}
                          onClick={() => moveDebtOrder(debt.id, -1)}
                          className="p-1.5 rounded-md text-[#52635B] hover:bg-[#EEF2F0] hover:text-[#111C18] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Turunkan urutan ${debt.name}`}
                          disabled={idx === rotationIds.length - 1}
                          onClick={() => moveDebtOrder(debt.id, 1)}
                          className="p-1.5 rounded-md text-[#52635B] hover:bg-[#EEF2F0] hover:text-[#111C18] disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Row 3: Impact KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[#EEF2F0]">
        <div>
          <p className="text-xs text-[#52635B]">Target Bebas Hutang</p>
          <p
            data-testid="alt-payoff-date"
            className="text-lg font-semibold text-[#0F5132] mt-0.5"
          >
            {result.payoffDateLabel}
          </p>
          <p className="text-[11px] text-[#73847C]">
            {formatDurationID(result.months)}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#52635B]">Lebih Cepat</p>
          <p className="text-lg font-semibold tabular-nums text-[#111C18] mt-0.5">
            {result.monthsSaved > 0 ? formatDurationID(result.monthsSaved) : '0 bulan'}
          </p>
          <p className="text-[11px] text-[#73847C]">
            vs {formatDurationID(result.baselineMonths)} normal
          </p>
        </div>
        <div>
          <p className="text-xs text-[#52635B]">Bunga Dihemat</p>
          <p className="text-lg font-semibold tabular-nums text-[#0F5132] mt-0.5">
            {formatIDRCompact(result.interestSaved)}
          </p>
          <p className="text-[11px] text-[#73847C]">
            Total bunga: {formatIDRCompact(result.totalInterest)}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#52635B]">Sisa Napas Terendah</p>
          <p
            className={`text-lg font-semibold font-mono tabular-nums mt-0.5 ${
              result.shortfallMonthsCount > 0 ? 'text-[#92400E]' : 'text-[#111C18]'
            }`}
          >
            {formatIDRCompact(result.lowestRemainingCash)}
          </p>
          <p className="text-[11px] text-[#73847C]">
            Setelah pokok, tabungan &amp; hutang
          </p>
        </div>
      </div>

      {/* Row 4: Month-by-Month Alternating Rotation Schedule */}
      {result.rows.length > 0 && (
        <div className="pt-4 border-t border-[#EEF2F0] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-[#111C18]">
                Jadwal Giliran Bayar Awal per Bulan
              </p>
              <p className="text-xs text-[#52635B]">
                Menampilkan hutang mana yang mendapat pembayaran lebih awal / di depan tiap bulan tanpa melampaui batas pemasukan.
              </p>
            </div>
            {result.rows.length > 12 && (
              <button
                type="button"
                onClick={() => setShowAllMonths((prev) => !prev)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg transition-colors whitespace-nowrap"
              >
                {showAllMonths ? (
                  <>
                    Tampilkan 12 bln
                    <ChevronUp className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    Lihat semua ({result.rows.length} bln)
                    <ChevronDown className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            )}
          </div>

          {result.sinkingFundPeak > 0 && (
            <div
              data-testid="sinking-fund-summary"
              className="px-3.5 py-2.5 rounded-lg bg-[#E6F2EC] border border-[#0F5132]/20 text-xs text-[#0F5132] leading-relaxed"
            >
              Dana tampung pelunasan total mencapai puncak{' '}
              <span className="font-mono font-semibold tabular-nums">
                {formatIDR(result.sinkingFundPeak)}
              </span>{' '}
              sebelum otomatis dipakai melunasi penuh pinjaman aturan 1×/bln (mis. SeaBank Pinjam) tanpa pembayaran dobel.
            </div>
          )}

          <div className="overflow-x-auto border border-[#E0E6E3] rounded-lg">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F9FBFA] border-b border-[#E0E6E3] text-xs text-[#52635B]">
                  <th className="py-2.5 px-4 text-left font-medium whitespace-nowrap">Bulan</th>
                  <th className="py-2.5 px-3 text-left font-medium min-w-[200px]">Giliran Bayar Awal</th>
                  <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Bayar Awal</th>
                  <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Cicilan Min.</th>
                  <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Total Keluar</th>
                  <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Sisa Gaji</th>
                  <th className="py-2.5 px-4 text-right font-medium whitespace-nowrap">Sisa Hutang</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F0]">
                {visibleRows.map((row) => (
                  <tr
                    key={row.periodKey}
                    className="hover:bg-[#F9FBFA] transition-colors duration-150"
                  >
                    <td className="py-2.5 px-4 text-xs text-[#111C18] whitespace-nowrap align-top">
                      <span className="font-mono text-[#73847C] mr-1.5">
                        {String(row.monthIndex).padStart(2, '0')}.
                      </span>
                      {row.label}
                    </td>
                    <td className="py-2.5 px-3 text-xs align-top">
                      {row.allocations.length > 0 || row.sinkingFundContribution > 0 ? (
                        <div className="space-y-1">
                          {row.allocations.map((alloc) => (
                            <div key={alloc.debtId}>
                              <span className="font-medium text-[#111C18]">{alloc.debtName}</span>
                              <span className="text-[#73847C] font-mono tabular-nums ml-1.5">
                                {formatIDRCompact(alloc.amount)}
                                {alloc.paymentKind === 'multi_month' && alloc.installmentMultiple
                                  ? ` (${alloc.installmentMultiple}× bln)`
                                  : alloc.monthsAheadEquivalent >= 0.2
                                  ? ` (~${alloc.monthsAheadEquivalent}×)`
                                  : ''}
                              </span>
                              {alloc.paidOffThisMonth && (
                                <span className="text-[#0F5132] font-medium ml-1.5 whitespace-nowrap">
                                  · {alloc.paymentKind === 'full_payoff' ? 'Lunas Total' : 'Lunas'}
                                </span>
                              )}
                            </div>
                          ))}
                          {row.sinkingFundContribution > 0 && (
                            <div className="text-[#52635B]">
                              <span className="font-medium">
                                Tampung {row.sinkingFundTargetName || 'Lunas Total'}
                              </span>
                              <span className="text-[#73847C] font-mono tabular-nums ml-1.5">
                                +{formatIDRCompact(row.sinkingFundContribution)} (saldo {formatIDRCompact(row.sinkingFundBalance)})
                              </span>
                            </div>
                          )}
                        </div>
                      ) : row.isShortfall ? (
                        <span className="text-[#92400E]">
                          Tidak ada ruang ekstra (defisit {formatIDRCompact(row.shortfallAmount)})
                        </span>
                      ) : (
                        <span className="text-[#73847C]">
                          {rotationIds.length === 0
                            ? 'Pilih minimal 1 hutang'
                            : 'Cicilan normal'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#0F5132] whitespace-nowrap align-top">
                      {row.earlyPaymentTotal + row.sinkingFundContribution > 0 ? (
                        <div>
                          <span>{formatIDR(row.earlyPaymentTotal + row.sinkingFundContribution)}</span>
                          {row.sinkingFundContribution > 0 && (
                            <span className="block text-[10px] text-[#73847C]">
                              {row.earlyPaymentTotal > 0 ? 'bayar + tampung' : 'tampung lunas'}
                            </span>
                          )}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#52635B] whitespace-nowrap align-top">
                      {formatIDR(row.minimumPaymentTotal)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[#111C18] whitespace-nowrap align-top">
                      {formatIDR(row.totalOutflow)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums text-xs whitespace-nowrap align-top ${
                        row.isShortfall ? 'text-[#92400E] font-medium' : 'text-[#0F5132]'
                      }`}
                    >
                      {row.isShortfall ? `-${formatIDR(row.shortfallAmount)}` : formatIDR(row.remainingCash)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs font-medium text-[#111C18] whitespace-nowrap align-top">
                      {formatIDR(row.totalRemainingBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
