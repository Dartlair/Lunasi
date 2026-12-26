import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  LifeBuoy,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { DebtItem, UserSettings, WalletItem } from '../types';
import {
  formatDurationID,
  formatIDR,
  formatIDRCompact,
  parseDecimalRateInput,
} from '../utils/debtMath';
import { getLoanProviderPreset, LOAN_PROVIDERS, LoanProviderId } from '../utils/loanCalculator';
import {
  loadSurvivalScenario,
  saveSurvivalScenario,
} from '../utils/scenarioStorage';
import {
  AvailableLoanSource,
  DEFAULT_AVAILABLE_LOAN_SOURCES,
  PlannedSourceDraw,
  planSurvivalLoanAndDebtFree,
} from '../utils/survivalLoanPlanner';
import { RupiahInput } from './RupiahInput';

type StressPresetId = 'normal' | 'no_add_income' | 'salary_delayed' | 'medical_5m';

const STRESS_PRESETS: { id: StressPresetId; label: string; hint: string }[] = [
  { id: 'normal', label: 'Normal', hint: 'Sesuai penghasilan & kebutuhan saat ini' },
  { id: 'no_add_income', label: 'Tanpa Tambahan Rp 0', hint: 'Pendapatan tambahan turun ke Rp 0' },
  { id: 'salary_delayed', label: 'Gaji Telat 1 Bulan', hint: 'Tambah 1× biaya hidup ke kas mendesak' },
  { id: 'medical_5m', label: 'Darurat +Rp 5 Jt', hint: 'Tambah kebutuhan darurat Rp 5.000.000' },
];

interface SurvivalLoanCardProps {
  debts: DebtItem[];
  wallets: WalletItem[];
  settings: UserSettings;
  persistenceKey?: string;
  onApplySurvivalDraws?: (payload: {
    draws: PlannedSourceDraw[];
    walletId: string;
  }) => Promise<void> | void;
}

export function SurvivalLoanCard({
  debts,
  wallets,
  settings,
  persistenceKey = 'local-preview',
  onApplySurvivalDraws,
}: SurvivalLoanCardProps) {
  const savedInitial = useMemo(() => loadSurvivalScenario(persistenceKey), [persistenceKey]);
  const hydratedKeyRef = useRef(persistenceKey);

  const [survivalMonths, setSurvivalMonths] = useState(savedInitial?.survivalMonths ?? 3);
  const [survivalExpense, setSurvivalExpense] = useState(
    savedInitial?.survivalExpense ?? (settings.livingExpenses || 3_500_000),
  );
  const [urgentCashNeeded, setUrgentCashNeeded] = useState(savedInitial?.urgentCashNeeded ?? 0);
  const [includeLiquid, setIncludeLiquid] = useState(savedInitial?.includeLiquid ?? true);
  const [useCustomBorrow, setUseCustomBorrow] = useState(savedInitial?.useCustomBorrow ?? false);
  const [customBorrowNet, setCustomBorrowNet] = useState(
    savedInitial?.customBorrowNet ?? 3_000_000,
  );
  const [stressPresetId, setStressPresetId] = useState<StressPresetId>(
    (savedInitial?.stressPresetId as StressPresetId) || 'normal',
  );
  const [sources, setSources] = useState<AvailableLoanSource[]>(() =>
    Array.isArray(savedInitial?.sources) && savedInitial.sources.length > 0
      ? savedInitial.sources
      : DEFAULT_AVAILABLE_LOAN_SOURCES.map((s) => ({ ...s })),
  );
  const [targetWalletId, setTargetWalletId] = useState<string>(
    () => wallets.find((w) => w.isDefault)?.id || wallets[0]?.id || '',
  );
  const [applyingDraws, setApplyingDraws] = useState(false);
  const [appliedDrawsMessage, setAppliedDrawsMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!targetWalletId && wallets.length > 0) {
      setTargetWalletId(wallets.find((w) => w.isDefault)?.id || wallets[0].id);
    }
  }, [wallets, targetWalletId]);

  useEffect(() => {
    if (hydratedKeyRef.current === persistenceKey) return;
    hydratedKeyRef.current = persistenceKey;
    const saved = loadSurvivalScenario(persistenceKey);
    if (saved) {
      if (saved.survivalMonths !== undefined) setSurvivalMonths(saved.survivalMonths);
      if (saved.survivalExpense !== undefined) setSurvivalExpense(saved.survivalExpense);
      if (saved.urgentCashNeeded !== undefined) setUrgentCashNeeded(saved.urgentCashNeeded);
      if (saved.includeLiquid !== undefined) setIncludeLiquid(saved.includeLiquid);
      if (saved.useCustomBorrow !== undefined) setUseCustomBorrow(saved.useCustomBorrow);
      if (saved.customBorrowNet !== undefined) setCustomBorrowNet(saved.customBorrowNet);
      if (saved.stressPresetId) setStressPresetId(saved.stressPresetId as StressPresetId);
      if (Array.isArray(saved.sources) && saved.sources.length > 0) setSources(saved.sources);
    }
  }, [persistenceKey]);

  const prevLivingRef = useRef(settings.livingExpenses);
  useEffect(() => {
    if (prevLivingRef.current !== settings.livingExpenses) {
      prevLivingRef.current = settings.livingExpenses;
      setSurvivalExpense(settings.livingExpenses);
    }
  }, [settings.livingExpenses]);

  useEffect(() => {
    saveSurvivalScenario(persistenceKey, {
      survivalMonths,
      survivalExpense,
      urgentCashNeeded,
      includeLiquid,
      useCustomBorrow,
      customBorrowNet,
      stressPresetId,
      sources,
    });
  }, [
    persistenceKey,
    survivalMonths,
    survivalExpense,
    urgentCashNeeded,
    includeLiquid,
    useCustomBorrow,
    customBorrowNet,
    stressPresetId,
    sources,
  ]);

  const stressMonthlyIncomeOverride =
    stressPresetId === 'no_add_income' ? settings.monthlySalary : null;
  const stressExtraUrgent =
    stressPresetId === 'salary_delayed'
      ? survivalExpense
      : stressPresetId === 'medical_5m'
      ? 5_000_000
      : 0;

  const plan = useMemo(
    () =>
      planSurvivalLoanAndDebtFree(debts, wallets, settings, {
        sources,
        survivalMonths,
        monthlySurvivalExpense: survivalExpense,
        urgentCashNeeded: urgentCashNeeded + stressExtraUrgent,
        includeLiquidWallets: includeLiquid,
        customBorrowTargetNet: useCustomBorrow ? customBorrowNet : null,
        monthlyIncomeOverride: stressMonthlyIncomeOverride,
      }),
    [
      debts,
      wallets,
      settings,
      sources,
      survivalMonths,
      survivalExpense,
      urgentCashNeeded,
      stressExtraUrgent,
      includeLiquid,
      useCustomBorrow,
      customBorrowNet,
      stressMonthlyIncomeOverride,
    ],
  );

  const toggleSource = (id: string) => {
    setSources((prev) =>
      prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)),
    );
  };

  const updateSourceField = <K extends keyof AvailableLoanSource>(
    id: string,
    key: K,
    value: AvailableLoanSource[K],
  ) => {
    setSources((prev) =>
      prev.map((s) => (s.id === id ? { ...s, [key]: value } : s)),
    );
  };

  const addCustomSource = () => {
    const idx = sources.length + 1;
    setSources((prev) => [
      ...prev,
      {
        id: `src-custom-${Date.now()}`,
        name: `Sumber Pinjaman ${idx}`,
        providerId: 'custom',
        availableLimit: 5_000_000,
        monthlyInterestRatePct: 1.5,
        upfrontFeePct: 0,
        monthlyServiceFeePct: 0,
        serviceFeeIncludesPpn: false,
        maxTenorMonths: 12,
        earlyRule: 'flexible',
        enabled: true,
      },
    ]);
  };

  const removeSource = (id: string) => {
    setSources((prev) => (prev.length > 1 ? prev.filter((s) => s.id !== id) : prev));
  };

  const applyProviderToSource = (id: string, providerId: LoanProviderId) => {
    const preset = getLoanProviderPreset(providerId);
    setSources((prev) =>
      prev.map((s) =>
        s.id === id
          ? {
              ...s,
              providerId,
              name: preset.defaultNamePrefix || s.name,
              monthlyInterestRatePct: preset.defaultMonthlyRatePct,
              upfrontFeePct: preset.defaultUpfrontFeePct,
              monthlyServiceFeePct: preset.defaultMonthlyServiceFeePct,
              serviceFeeIncludesPpn: preset.defaultServiceFeeIncludesPpn,
              earlyRule:
                providerId === 'seabank_pinjam'
                  ? 'monthly_or_full'
                  : providerId === 'spinjam'
                  ? 'multi_month'
                  : 'flexible',
            }
          : s,
      ),
    );
  };

  const statusMeta = {
    aman_tanpa_pinjam: {
      label: 'Kas cukup tanpa tarik hutang baru',
      tone: 'text-[#0F5132]',
      Icon: ShieldCheck,
    },
    layak_terkendali: {
      label: 'Bisa ditarik terkendali & tetap lunas 100%',
      tone: 'text-[#0F5132]',
      Icon: ShieldCheck,
    },
    ketat_perlu_disiplin: {
      label: 'Ruang ketat — patuhi seluruh limit wajib',
      tone: 'text-[#92400E]',
      Icon: AlertTriangle,
    },
    defisit_struktural: {
      label: 'Defisit arus kas — jangan tambah pinjaman konsumtif',
      tone: 'text-[#991B1B]',
      Icon: ShieldAlert,
    },
  }[plan.status];

  const StatusIcon = statusMeta.Icon;

  return (
    <section
      data-testid="survival-loan-card"
      className="bg-white border border-[#E0E6E3] rounded-xl p-6 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-[#E6F2EC] text-[#0F5132] flex items-center justify-center shrink-0 mt-0.5">
            <LifeBuoy className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-base font-semibold text-[#111C18]">
              Simulasi Bertahan Hidup, Limit Pinjaman &amp; Peta Bebas Hutang 100%
            </h3>
            <p className="text-xs text-[#52635B] mt-0.5">
              Hitung rekomendasi pinjaman paling ringan jika masih memiliki sisa limit di beberapa aplikasi, batas maksimal tenor &amp; bunga, limit disiplin, serta jalur pasti menuju 100% bebas hutang.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-xs shrink-0 md:text-right">
          <StatusIcon className={`w-4 h-4 shrink-0 ${statusMeta.tone}`} />
          <span className={`font-medium ${statusMeta.tone}`}>{statusMeta.label}</span>
        </div>
      </div>

      {/* Stress-Test Cashflow Presets */}
      <div className="bg-[#F9FBFA] border border-[#E0E6E3] rounded-lg p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-[#111C18]">Uji Ketahanan Arus Kas (Stress Test)</p>
          <p className="text-[11px] text-[#73847C]">
            {STRESS_PRESETS.find((p) => p.id === stressPresetId)?.hint}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STRESS_PRESETS.map((preset) => {
            const active = stressPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`stress-preset-${preset.id}`}
                onClick={() => setStressPresetId(preset.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0F5132] border-[#0F5132] text-white'
                    : 'bg-white border-[#D4DCD8] text-[#52635B] hover:text-[#111C18]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Survival Need Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#F9FBFA] rounded-lg p-4 space-y-2">
          <label htmlFor="surv-months" className="block text-xs font-medium text-[#111C18]">
            Lama Masa Bertahan Hidup
          </label>
          <select
            id="surv-months"
            value={survivalMonths}
            onChange={(e) => setSurvivalMonths(Number(e.target.value) || 3)}
            className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white"
          >
            {[1, 2, 3, 4, 6, 9, 12].map((m) => (
              <option key={m} value={m}>
                {m} bulan
              </option>
            ))}
          </select>
          <p className="text-[11px] text-[#73847C]">
            Periode stabilisasi sebelum percepatan penuh.
          </p>
        </div>

        <div className="bg-[#F9FBFA] rounded-lg p-4 space-y-2">
          <label htmlFor="surv-expense" className="block text-xs font-medium text-[#111C18]">
            Biaya Hidup Minimum / Bln (Rp)
          </label>
          <RupiahInput
            id="surv-expense"
            value={survivalExpense}
            onChange={setSurvivalExpense}
            className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white"
          />
          <p className="text-[11px] text-[#73847C] font-mono tabular-nums">
            {formatIDR(survivalExpense)} (~{formatIDR(Math.round(survivalExpense / 30))}/hr)
          </p>
        </div>

        <div className="bg-[#F9FBFA] rounded-lg p-4 space-y-2">
          <label htmlFor="surv-urgent" className="block text-xs font-medium text-[#111C18]">
            Kebutuhan Kas Mendesak (Rp)
          </label>
          <RupiahInput
            id="surv-urgent"
            value={urgentCashNeeded}
            onChange={setUrgentCashNeeded}
            className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white"
          />
          <p className="text-[11px] text-[#73847C]">
            {stressExtraUrgent > 0
              ? `Ditambah skenario +${formatIDRCompact(stressExtraUrgent)} (total ${formatIDRCompact(urgentCashNeeded + stressExtraUrgent)}).`
              : 'Opsional (kebutuhan darurat / tutup celah kas).'}
          </p>
        </div>

        <div className="bg-[#F9FBFA] rounded-lg p-4 space-y-2">
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-xs font-medium text-[#111C18]">
              Simulasi Nominal Tarik
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#52635B]">
              <input
                type="checkbox"
                checked={useCustomBorrow}
                onChange={(e) => setUseCustomBorrow(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#0F5132] rounded"
              />
              Uji manual
            </span>
          </label>
          <RupiahInput
            aria-label="Nominal bersih pinjaman yang diuji"
            disabled={!useCustomBorrow}
            value={useCustomBorrow ? customBorrowNet : plan.recommendedNetCash}
            onChange={setCustomBorrowNet}
            className={`w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white transition-opacity ${
              !useCustomBorrow ? 'opacity-70 cursor-not-allowed' : ''
            }`}
          />
          <label className="flex items-center gap-1.5 text-[11px] text-[#73847C] cursor-pointer">
            <input
              type="checkbox"
              checked={includeLiquid}
              onChange={(e) => setIncludeLiquid(e.target.checked)}
              className="w-3.5 h-3.5 accent-[#0F5132] rounded"
            />
            Pakai saldo dompet ({formatIDRCompact(plan.usableLiquidCash)})
          </label>
        </div>
      </div>

      {/* KPI Recommendation Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[#EEF2F0]">
        <div>
          <p className="text-xs text-[#52635B]">Rekomendasi Tarik Pinjaman</p>
          <p
            data-testid="surv-rec-borrow"
            className="text-lg font-mono font-bold tabular-nums text-[#0F5132] mt-0.5"
          >
            {formatIDR(plan.recommendedPrincipalTotal)}
          </p>
          <p className="text-[11px] text-[#73847C]">
            {plan.recommendedPrincipalTotal > 0
              ? `Cair bersih ${formatIDRCompact(plan.recommendedNetCash)}`
              : `Maks aman s.d. ${formatIDRCompact(plan.maxSafeTotalPrincipalAt12M)}`}
          </p>
        </div>

        <div>
          <p className="text-xs text-[#52635B]">Tenor Disarankan &amp; Maks.</p>
          <p
            data-testid="surv-rec-tenor"
            className="text-lg font-mono font-semibold tabular-nums text-[#111C18] mt-0.5"
          >
            {plan.recommendedTenorMonths} bln · Maks {plan.maxSafeTenorMonths} bln
          </p>
          <p className="text-[11px] text-[#73847C]">
            {plan.minSafeTenorMonths != null
              ? `Tenor aman paling cepat: ${plan.minSafeTenorMonths} bln`
              : 'Kapasitas cicilan baru saat ini 0'}
          </p>
        </div>

        <div>
          <p className="text-xs text-[#52635B]">Maksimal Bunga &amp; Cicilan Aman</p>
          <p
            data-testid="surv-rec-rate"
            className="text-lg font-mono font-semibold tabular-nums text-[#111C18] mt-0.5"
          >
            ≤ {plan.maxSafeMonthlyRatePct.toFixed(2).replace('.', ',')}% / bln
          </p>
          <p className="text-[11px] text-[#73847C]">
            Batas cicilan baru {formatIDRCompact(plan.safeNewInstallmentCeiling)}/bln
          </p>
        </div>

        <div>
          <p className="text-xs text-[#52635B]">Target Bebas Hutang 100%</p>
          <p
            data-testid="surv-debtfree-date"
            className={`text-lg font-semibold mt-0.5 ${
              plan.is100PercentDebtFree ? 'text-[#0F5132]' : 'text-[#991B1B]'
            }`}
          >
            {plan.is100PercentDebtFree ? plan.debtFreeDateLabel : 'Perlu Penyesuaian'}
          </p>
          <p className="text-[11px] text-[#73847C]">
            {plan.is100PercentDebtFree
              ? `${formatDurationID(plan.debtFreeMonths)} · DTI total ${plan.projectedDtiWithNewLoanPct}%`
              : `Defisit ${formatIDRCompact(plan.requiredMonthlyAdjustmentIfDeficit)}/bln`}
          </p>
        </div>
      </div>

      {/* Structural deficit honest banner */}
      {plan.status === 'defisit_struktural' && (
        <div
          data-testid="surv-deficit-warning"
          className="px-4 py-3 rounded-lg bg-[#FEE2E2] border border-[#991B1B]/25 text-xs text-[#991B1B] leading-relaxed"
        >
          Pemasukan bulanan saat ini belum menutup biaya hidup minimum + seluruh cicilan berjalan (kurang{' '}
          <strong className="font-mono tabular-nums">
            {formatIDR(plan.requiredMonthlyAdjustmentIfDeficit)}/bln
          </strong>
          ). Menambah pinjaman tanpa menandai hutang fleksibel sebagai <em>Ditunda</em>, mengurangi pengeluaran, atau menambah penghasilan minimal sebesar selisih tersebut akan memicu siklus gali lubang tutup lubang.
        </div>
      )}

      {/* Available Loan Sources Editor + Allocation Result */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 pt-4 border-t border-[#EEF2F0]">
        <div className="xl:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[#111C18]">
                Sumber Pinjaman yang Masih Memiliki Limit (diurutkan termurah otomatis)
              </p>
              <p className="text-[11px] text-[#73847C]">
                Total limit aktif tersedia: {formatIDR(plan.totalAvailableLimit)}
              </p>
            </div>
            <button
              type="button"
              onClick={addCustomSource}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Sumber
            </button>
          </div>

          <div className="space-y-2.5">
            {sources.map((src) => {
              const drawn = plan.plannedDraws.find((d) => d.sourceId === src.id);
              return (
                <div
                  key={src.id}
                  className={`rounded-lg border p-3.5 space-y-3 transition-colors ${
                    src.enabled
                      ? 'bg-[#F9FBFA] border-[#E0E6E3]'
                      : 'bg-white border-[#EEF2F0] opacity-65'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleSource(src.id)}
                        aria-label={`Aktifkan ${src.name}`}
                        className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                          src.enabled
                            ? 'bg-[#0F5132] border-[#0F5132] text-white'
                            : 'border-[#D4DCD8] bg-white'
                        }`}
                      >
                        {src.enabled && <Check className="w-3.5 h-3.5" />}
                      </button>
                      <input
                        type="text"
                        aria-label={`Nama sumber ${src.name}`}
                        value={src.name}
                        onChange={(e) => updateSourceField(src.id, 'name', e.target.value)}
                        className="text-sm font-medium text-[#111C18] bg-transparent border-b border-transparent focus:border-[#0F5132] focus:outline-none min-w-[120px] max-w-[180px]"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Preset penyedia ${src.name}`}
                        value={src.providerId}
                        onChange={(e) =>
                          applyProviderToSource(src.id, e.target.value as LoanProviderId)
                        }
                        className="px-2 py-1 text-[11px] text-[#52635B] bg-white border border-[#D4DCD8] rounded-md"
                      >
                        {LOAN_PROVIDERS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.shortLabel}
                          </option>
                        ))}
                      </select>
                      {sources.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeSource(src.id)}
                          aria-label={`Hapus sumber ${src.name}`}
                          className="p-1 text-[#73847C] hover:text-[#991B1B] rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div>
                      <label className="block text-[10px] text-[#73847C] mb-1">
                        Sisa Limit (Rp)
                      </label>
                      <RupiahInput
                        aria-label={`Sisa limit ${src.name}`}
                        value={src.availableLimit}
                        onChange={(val) => updateSourceField(src.id, 'availableLimit', val)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[#73847C] mb-1">
                        Bunga / Bln (%)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Bunga bulanan ${src.name}`}
                        value={String(src.monthlyInterestRatePct)}
                        onChange={(e) => {
                          const parsed = parseDecimalRateInput(e.target.value);
                          if (!Number.isNaN(parsed)) {
                            updateSourceField(
                              src.id,
                              'monthlyInterestRatePct',
                              Math.min(10, Math.max(0, parsed)),
                            );
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[#73847C] mb-1">
                        Admin Awal (%)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Admin awal ${src.name}`}
                        value={String(src.upfrontFeePct)}
                        onChange={(e) => {
                          const parsed = parseDecimalRateInput(e.target.value);
                          if (!Number.isNaN(parsed)) {
                            updateSourceField(
                              src.id,
                              'upfrontFeePct',
                              Math.min(30, Math.max(0, parsed)),
                            );
                          }
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[#73847C] mb-1">
                        Maks Tenor (Bln)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={24}
                        aria-label={`Maksimal tenor ${src.name}`}
                        value={src.maxTenorMonths}
                        onChange={(e) =>
                          updateSourceField(
                            src.id,
                            'maxTenorMonths',
                            Math.min(24, Math.max(1, Number(e.target.value) || 6)),
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded bg-white"
                      />
                    </div>
                  </div>

                  {drawn && (
                    <div className="pt-2 border-t border-[#E0E6E3] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#0F5132]">
                      <span>
                        Disarankan tarik{' '}
                        <strong className="font-mono tabular-nums">
                          {formatIDR(drawn.principalDrawn)}
                        </strong>{' '}
                        ({drawn.tenorMonths} bln · cair {formatIDRCompact(drawn.netCashDisbursed)})
                      </span>
                      <span className="font-mono tabular-nums">
                        Cicilan {formatIDR(drawn.monthlyInstallment)}/bln · Sisa limit{' '}
                        {formatIDRCompact(drawn.remainingLimitAfterDraw)}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Strict Limits to Obey + 100% Debt Free Phases */}
        <div className="xl:col-span-5 space-y-5">
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[#111C18]">
              Limit-Limit Disiplin yang Harus Ditepati
            </p>
            <div className="space-y-2.5">
              {plan.limitsToObey.map((lim) => (
                <div
                  key={lim.id}
                  className={`rounded-lg border p-3.5 space-y-1 ${
                    lim.severity === 'peringatan'
                      ? 'bg-[#FEF3C7]/45 border-[#92400E]/25'
                      : 'priority-focus-row border-[#0F5132]/25'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium text-[#111C18]">{lim.title}</span>
                    <span
                      className={`text-xs font-mono font-semibold tabular-nums shrink-0 ${
                        lim.severity === 'peringatan' ? 'text-[#92400E]' : 'text-[#0F5132]'
                      }`}
                    >
                      {lim.limitValue}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#52635B] leading-relaxed">{lim.detail}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-[#EEF2F0] space-y-2.5">
            <p className="text-xs font-semibold text-[#111C18]">
              Peta Jalan 100% Bebas Hutang
            </p>
            <div className="divide-y divide-[#EEF2F0] border border-[#E0E6E3] rounded-lg px-3.5">
              {plan.recoverySteps.map((step) => (
                <div key={step.phase} className="py-3 space-y-1">
                  <p className="text-[10px] font-medium text-[#0F5132] uppercase tracking-wide">
                    {step.phase}
                  </p>
                  <p className="text-xs font-semibold text-[#111C18]">{step.title}</p>
                  <p className="text-[11px] text-[#52635B] leading-relaxed">{step.detail}</p>
                </div>
              ))}
            </div>
          </div>

          {plan.plannedDraws.length > 0 && onApplySurvivalDraws && (
            <div
              data-testid="surv-apply-draws-panel"
              className="rounded-xl border border-[#0F5132]/30 bg-[#E6F2EC] p-4 space-y-3"
            >
              <div>
                <p className="text-xs font-semibold text-[#0F5132]">
                  Eksekusi Rencana Penarikan ({plan.plannedDraws.length} pinjaman · cair{' '}
                  {formatIDR(plan.recommendedNetCash)})
                </p>
                <p className="text-[11px] text-[#52635B] mt-0.5 leading-relaxed">
                  Catat langsung ke Daftar Hutang Aktif dan tambahkan dana cair bersih ke saldo dompet pilihan Anda.
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <select
                  aria-label="Pilih dompet tujuan pencairan pinjaman bertahan hidup"
                  value={targetWalletId}
                  onChange={(e) => setTargetWalletId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#D4DCD8] rounded-lg text-[#111C18]"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      Masuk ke {w.name} ({formatIDRCompact(w.balance)})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  data-testid="surv-apply-draws-btn"
                  disabled={applyingDraws || !targetWalletId}
                  onClick={async () => {
                    if (!targetWalletId) return;
                    setApplyingDraws(true);
                    setAppliedDrawsMessage(null);
                    try {
                      await onApplySurvivalDraws({
                        draws: plan.plannedDraws,
                        walletId: targetWalletId,
                      });
                      setAppliedDrawsMessage('Berhasil masuk Daftar Hutang & Dompet.');
                    } finally {
                      setApplyingDraws(false);
                    }
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-50 rounded-lg transition-colors"
                >
                  {applyingDraws ? 'Memproses...' : 'Jadikan Hutang Aktif + Masuk Dompet'}
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
              {appliedDrawsMessage && (
                <p className="text-[11px] font-medium text-[#0F5132]">{appliedDrawsMessage}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
