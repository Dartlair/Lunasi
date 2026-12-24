import { useEffect, useMemo, useState } from 'react';
import { Calculator, Check, ChevronDown, ChevronUp } from 'lucide-react';
import { DebtCategory, InterestType } from '../types';
import {
  formatIDR,
  parseDecimalRateInput,
  parseNumericInput,
} from '../utils/debtMath';
import {
  AutoCalcMode,
  calculateLoanAutoValues,
  estimatePaidInstallmentsFromStartDate,
  getLoanProviderPreset,
  LOAN_PROVIDERS,
  LoanAutoCalcResult,
  LoanProviderId,
} from '../utils/loanCalculator';

export interface AutoCalcApplyPayload {
  providerId: LoanProviderId;
  suggestedNamePrefix: string;
  category: DebtCategory;
  interestType: InterestType;
  monthlyRatePct: number;
  tenorMonths: number;
  result: LoanAutoCalcResult;
}

interface LoanAutoCalcPanelProps {
  defaultOpen?: boolean;
  defaultAutoApply?: boolean;
  tenorStartDate?: string;
  compact?: boolean;
  onApply: (payload: AutoCalcApplyPayload, isAuto: boolean) => void;
}

function formatPctInput(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '0';
  return String(Math.round(val * 100) / 100).replace('.', ',');
}

export function LoanAutoCalcPanel({
  defaultOpen = true,
  defaultAutoApply = true,
  tenorStartDate = '',
  compact = false,
  onApply,
}: LoanAutoCalcPanelProps) {
  const [expanded, setExpanded] = useState(defaultOpen);
  const [providerId, setProviderId] = useState<LoanProviderId>('custom');
  const [mode, setMode] = useState<AutoCalcMode>('from_principal');
  const [principalInput, setPrincipalInput] = useState('');
  const [installmentInput, setInstallmentInput] = useState('');
  const [tenorInput, setTenorInput] = useState('3');
  const [paidInput, setPaidInput] = useState('0');
  const [monthlyRateInput, setMonthlyRateInput] = useState('1');
  const [interestType, setInterestType] = useState<InterestType>('efektif');
  const [upfrontFeePctInput, setUpfrontFeePctInput] = useState('0');
  const [svcFeePctInput, setSvcFeePctInput] = useState('0');
  const [svcIncludesPpn, setSvcIncludesPpn] = useState(false);
  const [fixedAdminRpInput, setFixedAdminRpInput] = useState('0');
  const [autoApply, setAutoApply] = useState(defaultAutoApply);
  const [justApplied, setJustApplied] = useState(false);

  const preset = getLoanProviderPreset(providerId);

  const calcResult = useMemo(() => {
    const rateNum = parseDecimalRateInput(monthlyRateInput);
    const upfrontNum = parseDecimalRateInput(upfrontFeePctInput);
    const svcNum = parseDecimalRateInput(svcFeePctInput);
    return calculateLoanAutoValues({
      mode,
      principalAmount: parseNumericInput(principalInput),
      monthlyPaymentInput: parseNumericInput(installmentInput),
      tenorMonths: parseNumericInput(tenorInput),
      monthlyInterestRatePct: Number.isFinite(rateNum) ? rateNum : 0,
      interestType,
      upfrontFeePct: Number.isFinite(upfrontNum) ? upfrontNum : 0,
      monthlyServiceFeePct: Number.isFinite(svcNum) ? svcNum : 0,
      serviceFeeIncludesPpn: svcIncludesPpn,
      monthlyAdminFeeRp: parseNumericInput(fixedAdminRpInput),
      paidInstallments: parseNumericInput(paidInput),
    });
  }, [
    mode,
    principalInput,
    installmentInput,
    tenorInput,
    monthlyRateInput,
    interestType,
    upfrontFeePctInput,
    svcFeePctInput,
    svcIncludesPpn,
    fixedAdminRpInput,
    paidInput,
  ]);

  const handleSelectProvider = (nextId: LoanProviderId) => {
    const next = getLoanProviderPreset(nextId);
    setProviderId(nextId);
    setInterestType(next.interestType);
    setMonthlyRateInput(formatPctInput(next.defaultMonthlyRatePct));
    setUpfrontFeePctInput(formatPctInput(next.defaultUpfrontFeePct));
    setSvcFeePctInput(formatPctInput(next.defaultMonthlyServiceFeePct));
    setSvcIncludesPpn(next.defaultServiceFeeIncludesPpn);
    setFixedAdminRpInput(String(next.defaultMonthlyAdminFeeRp));
    if (!parseNumericInput(tenorInput) && next.suggestedTenors.length > 0) {
      setTenorInput(String(next.suggestedTenors[0]));
    }
    setJustApplied(false);
  };

  const buildPayload = (): AutoCalcApplyPayload => {
    const rateNum = parseDecimalRateInput(monthlyRateInput);
    return {
      providerId,
      suggestedNamePrefix: preset.defaultNamePrefix,
      category: preset.category,
      interestType,
      monthlyRatePct: Number.isFinite(rateNum) && rateNum >= 0 ? rateNum : 0,
      tenorMonths: Math.min(600, Math.max(0, Math.round(parseNumericInput(tenorInput)))),
      result: calcResult,
    };
  };

  useEffect(() => {
    if (!expanded || !autoApply || !calcResult.valid) return;
    onApply(buildPayload(), true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    expanded,
    autoApply,
    providerId,
    calcResult.principalOriginal,
    calcResult.principalRemaining,
    calcResult.monthlyPayment,
    calcResult.monthlyServiceFeeRp,
    calcResult.annualInterestRatePct,
    interestType,
    tenorInput,
  ]);

  const handleManualApply = () => {
    if (!calcResult.valid) return;
    onApply(buildPayload(), false);
    setJustApplied(true);
    window.setTimeout(() => setJustApplied(false), 1800);
  };

  const handleEstimatePaidFromStart = () => {
    const tenor = parseNumericInput(tenorInput);
    if (!tenorStartDate || tenor <= 0) return;
    const elapsed = estimatePaidInstallmentsFromStartDate(tenorStartDate, tenor);
    setPaidInput(String(elapsed));
  };

  const elapsedSuggestion =
    tenorStartDate && parseNumericInput(tenorInput) > 0
      ? estimatePaidInstallmentsFromStartDate(tenorStartDate, parseNumericInput(tenorInput))
      : null;

  return (
    <div className="rounded-xl border border-[#D4DCD8] bg-[#F6F8F7] overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#EEF2F0] transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-[#E6F2EC] text-[#0F5132] flex items-center justify-center shrink-0">
            <Calculator className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#111C18]">
              Hitung Otomatis &amp; Preset Pinjaman
            </p>
            <p className="text-[11px] text-[#52635B] truncate">
              SPinjam, SeaBank Pinjam, GoPay Pinjam, Kredivo · isi total awal &amp; sisa pokok otomatis
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-[#52635B] shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[#52635B] shrink-0" />
        )}
      </button>

      {expanded && (
        <div className={`${compact ? 'px-3.5 pb-3.5 pt-2' : 'px-4 pb-4 pt-2'} space-y-3 border-t border-[#E0E6E3]`}>
          {/* Provider Preset Picker */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-[#52635B]">Pilih Sistem Pinjaman</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pilih preset penyedia pinjaman">
              {LOAN_PROVIDERS.map((p) => {
                const active = providerId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectProvider(p.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#0F5132] text-white border-[#0F5132]'
                        : 'bg-white text-[#52635B] border-[#D4DCD8] hover:border-[#0F5132]/40 hover:text-[#111C18]'
                    }`}
                  >
                    {p.shortLabel}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#52635B] leading-relaxed">
              {preset.summary}{' '}
              <span className="text-[#73847C]">{preset.disclaimer}</span>
            </p>
          </div>

          {/* Calculation Mode Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Mode hitung otomatis"
              className="inline-flex rounded-lg border border-[#D4DCD8] bg-white p-0.5 text-[11px]"
            >
              <button
                type="button"
                aria-pressed={mode === 'from_principal'}
                onClick={() => setMode('from_principal')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  mode === 'from_principal'
                    ? 'bg-[#E6F2EC] text-[#0F5132]'
                    : 'text-[#52635B] hover:text-[#111C18]'
                }`}
              >
                Dari Pokok Pinjaman
              </button>
              <button
                type="button"
                aria-pressed={mode === 'from_installment'}
                onClick={() => setMode('from_installment')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  mode === 'from_installment'
                    ? 'bg-[#E6F2EC] text-[#0F5132]'
                    : 'text-[#52635B] hover:text-[#111C18]'
                }`}
              >
                Dari Cicilan × Tenor
              </button>
            </div>

            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#52635B] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoApply}
                onChange={(e) => setAutoApply(e.target.checked)}
                className="accent-[#0F5132] w-3.5 h-3.5"
              />
              <span>Auto-isi form</span>
            </label>
          </div>

          {/* Primary Numeric Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {mode === 'from_principal' ? (
              <div>
                <label htmlFor="calc-principal" className="block text-[11px] font-medium text-[#111C18] mb-1">
                  Pokok Pinjaman (Rp)
                </label>
                <input
                  id="calc-principal"
                  type="text"
                  inputMode="numeric"
                  value={principalInput}
                  onChange={(e) => setPrincipalInput(e.target.value.replace(/[^\d]/g, ''))}
                  placeholder="3000000"
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="calc-installment" className="block text-[11px] font-medium text-[#111C18] mb-1">
                  Cicilan / Bln (Rp)
                </label>
                <input
                  id="calc-installment"
                  type="text"
                  inputMode="numeric"
                  value={installmentInput}
                  onChange={(e) => setInstallmentInput(e.target.value.replace(/[^\d]/g, ''))}
                  placeholder="1054000"
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
                />
              </div>
            )}

            <div>
              <label htmlFor="calc-tenor" className="block text-[11px] font-medium text-[#111C18] mb-1">
                Tenor (Bln)
              </label>
              <input
                id="calc-tenor"
                type="text"
                inputMode="numeric"
                value={tenorInput}
                onChange={(e) => setTenorInput(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="3"
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              />
              <div className="mt-1 flex flex-wrap gap-1">
                {preset.suggestedTenors.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTenorInput(String(t))}
                    className={`px-1.5 py-0.5 text-[10px] font-mono rounded border transition-colors ${
                      parseNumericInput(tenorInput) === t
                        ? 'bg-[#E6F2EC] border-[#0F5132] text-[#0F5132]'
                        : 'bg-white border-[#D4DCD8] text-[#52635B]'
                    }`}
                  >
                    {t}b
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <label htmlFor="calc-paid" className="text-[11px] font-medium text-[#111C18]">
                  Sudah Dibayar (bln)
                </label>
                {elapsedSuggestion !== null && elapsedSuggestion > 0 && (
                  <button
                    type="button"
                    onClick={handleEstimatePaidFromStart}
                    className="text-[10px] font-medium text-[#0F5132] hover:underline whitespace-nowrap"
                  >
                    Dari tgl ({elapsedSuggestion})
                  </button>
                )}
              </div>
              <input
                id="calc-paid"
                type="text"
                inputMode="numeric"
                value={paidInput}
                onChange={(e) => setPaidInput(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="0"
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              />
            </div>
          </div>

          {/* Interest & Fees Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-end">
            <div>
              <label htmlFor="calc-rate-monthly" className="block text-[11px] text-[#52635B] mb-1 whitespace-nowrap">
                Bunga / Bln (%)
              </label>
              <input
                id="calc-rate-monthly"
                type="text"
                inputMode="decimal"
                value={monthlyRateInput}
                onChange={(e) => setMonthlyRateInput(e.target.value.replace(/[^0-9.,]/g, ''))}
                placeholder="1,95"
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              />
            </div>

            <div>
              <label htmlFor="calc-interest-type" className="block text-[11px] text-[#52635B] mb-1 whitespace-nowrap">
                Sistem Bunga
              </label>
              <select
                id="calc-interest-type"
                value={interestType}
                onChange={(e) => setInterestType(e.target.value as InterestType)}
                className="w-full px-2 py-1.5 text-xs border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              >
                <option value="flat">Flat</option>
                <option value="efektif">Efektif</option>
              </select>
            </div>

            <div>
              <label htmlFor="calc-upfront-fee" className="block text-[11px] text-[#52635B] mb-1 whitespace-nowrap">
                Admin Awal (%)
              </label>
              <input
                id="calc-upfront-fee"
                type="text"
                inputMode="decimal"
                value={upfrontFeePctInput}
                onChange={(e) => setUpfrontFeePctInput(e.target.value.replace(/[^0-9.,]/g, ''))}
                placeholder="0"
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              />
            </div>

            <div>
              <label htmlFor="calc-svc-fee" className="block text-[11px] text-[#52635B] mb-1 whitespace-nowrap">
                Layanan / Bln (%)
              </label>
              <input
                id="calc-svc-fee"
                type="text"
                inputMode="decimal"
                value={svcFeePctInput}
                onChange={(e) => setSvcFeePctInput(e.target.value.replace(/[^0-9.,]/g, ''))}
                placeholder="0"
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <label className="inline-flex items-center gap-1.5 text-[#52635B] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={svcIncludesPpn}
                onChange={(e) => setSvcIncludesPpn(e.target.checked)}
                className="accent-[#0F5132] w-3.5 h-3.5"
              />
              <span>Tambahkan PPN 11% ke biaya layanan bulanan</span>
            </label>

            <div className="flex items-center gap-1.5">
              <label htmlFor="calc-fixed-admin" className="text-[#52635B] whitespace-nowrap">
                Admin tetap/bln (Rp)
              </label>
              <input
                id="calc-fixed-admin"
                type="text"
                inputMode="numeric"
                value={fixedAdminRpInput}
                onChange={(e) => setFixedAdminRpInput(e.target.value.replace(/[^\d]/g, ''))}
                className="w-24 px-2 py-1 text-[11px] font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              />
            </div>
          </div>

          {/* Live Calculated Output Card */}
          {calcResult.valid && (
            <div className="rounded-lg border border-[#E0E6E3] bg-white p-3 space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <p className="text-[10px] text-[#73847C]">Total Awal (Pokok)</p>
                  <p className="font-mono font-semibold tabular-nums text-[#111C18]">
                    {formatIDR(calcResult.principalOriginal)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#73847C]">
                    Sisa Pokok ({calcResult.remainingInstallments} bln lagi)
                  </p>
                  <p className="font-mono font-semibold tabular-nums text-[#0F5132]">
                    {formatIDR(calcResult.principalRemaining)}
                  </p>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <p className="text-[10px] text-[#73847C]">Cicilan / Bulan</p>
                  <p className="font-mono font-semibold tabular-nums text-[#111C18]">
                    {formatIDR(calcResult.monthlyPayment)}
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-[#EEF2F0] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-[11px] text-[#52635B]">
                <div className="space-y-0.5 min-w-0">
                  {calcResult.upfrontFeeRp > 0 && (
                    <p>
                      Dana cair bersih:{' '}
                      <span className="font-mono tabular-nums text-[#111C18]">
                        {formatIDR(calcResult.disbursedAmount)}
                      </span>{' '}
                      (potong admin {formatIDR(calcResult.upfrontFeeRp)})
                    </p>
                  )}
                  <p>
                    Total bayar {parseNumericInput(tenorInput)} bln:{' '}
                    <span className="font-mono tabular-nums text-[#111C18]">
                      {formatIDR(calcResult.totalPayable)}
                    </span>
                    {calcResult.monthlyServiceFeeRp > 0 && (
                      <>
                        {' · '}Layanan/bln{' '}
                        <span className="font-mono tabular-nums text-[#111C18]">
                          {formatIDR(calcResult.monthlyServiceFeeRp)}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleManualApply}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  {justApplied ? <Check className="w-3.5 h-3.5" /> : null}
                  <span>{justApplied ? 'Diterapkan' : 'Terapkan'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
