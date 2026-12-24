import { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, CheckCircle2, Settings2, Sparkles } from 'lucide-react';
import { TransactionRecord, WalletItem } from '../types';
import { formatIDR, getTodayDateStr, parseNumericInput } from '../utils/debtMath';
import {
  BANK_YIELD_PRESETS,
  calculateDailyInterestBreakdown,
  getDaysBetweenDates,
  INTEREST_CATEGORY_LABEL,
  pickPrimaryYieldWallet,
  SAVINGS_TAX_THRESHOLD_IDR,
  summarizeInterestIncome,
} from '../utils/dailyInterest';

interface DailyInterestCardProps {
  wallets: WalletItem[];
  transactions: TransactionRecord[];
  onRecordInterest: (
    tx: Omit<TransactionRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    markInterestDate: string,
  ) => Promise<void>;
  onOpenEditWallet: (wallet: WalletItem) => void;
}

export function DailyInterestCard({
  wallets,
  transactions,
  onRecordInterest,
  onOpenEditWallet,
}: DailyInterestCardProps) {
  const todayStr = useMemo(() => getTodayDateStr(), []);
  const currentPeriodKey = todayStr.slice(0, 7);

  const defaultWallet = useMemo(() => pickPrimaryYieldWallet(wallets), [wallets]);
  const [selectedWalletId, setSelectedWalletId] = useState<string>(defaultWallet?.id ?? '');
  const [daysCount, setDaysCount] = useState<string>('1');
  const [customAmount, setCustomAmount] = useState<string>('');
  const [applyTaxThreshold, setApplyTaxThreshold] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  const selectedWallet = useMemo(
    () => wallets.find((w) => w.id === selectedWalletId) ?? defaultWallet,
    [wallets, selectedWalletId, defaultWallet],
  );

  useEffect(() => {
    if (!selectedWallet) return;
    if (selectedWalletId !== selectedWallet.id) {
      setSelectedWalletId(selectedWallet.id);
    }
    const gap = getDaysBetweenDates(selectedWallet.lastInterestDate, todayStr);
    setDaysCount(String(Math.max(1, Math.min(31, gap || 1))));
    setCustomAmount('');
  }, [selectedWallet?.id, selectedWallet?.lastInterestDate, todayStr, selectedWalletId, selectedWallet]);

  const effectiveRate = selectedWallet?.annualYieldRate ?? 0;
  const effectiveTaxRate = selectedWallet?.interestTaxRate ?? 20;
  const parsedDays = Math.max(1, Math.min(366, parseNumericInput(daysCount) || 1));

  const breakdown = useMemo(
    () =>
      calculateDailyInterestBreakdown(
        selectedWallet?.balance ?? 0,
        effectiveRate,
        effectiveTaxRate,
        parsedDays,
        applyTaxThreshold,
      ),
    [selectedWallet?.balance, effectiveRate, effectiveTaxRate, parsedDays, applyTaxThreshold],
  );

  const summaryAll = useMemo(
    () => summarizeInterestIncome(transactions, currentPeriodKey, todayStr),
    [transactions, currentPeriodKey, todayStr],
  );

  const summaryWallet = useMemo(
    () =>
      summarizeInterestIncome(
        transactions,
        currentPeriodKey,
        todayStr,
        selectedWallet?.id,
      ),
    [transactions, currentPeriodKey, todayStr, selectedWallet?.id],
  );

  if (!selectedWallet) return null;

  const alreadyRecordedToday = selectedWallet.lastInterestDate === todayStr || summaryWallet.todayTotal > 0;
  const pendingAmount = customAmount.trim() !== '' ? parseNumericInput(customAmount) : breakdown.netForDays;

  const handleApplyPresetToAmount = (rate: number, taxRate: number) => {
    const est = calculateDailyInterestBreakdown(
      selectedWallet.balance,
      rate,
      taxRate,
      parsedDays,
      applyTaxThreshold,
    );
    setCustomAmount(String(est.netForDays));
  };

  const handleRecord = async () => {
    if (pendingAmount <= 0 || saving) return;
    setSaving(true);
    try {
      const rateLabel = effectiveRate > 0 ? `${effectiveRate}% p.a.` : 'manual';
      const daysLabel = parsedDays > 1 ? ` · ${parsedDays} hari` : '';
      const taxLabel = breakdown.taxApplied && customAmount.trim() === '' ? ' · bersih pajak' : '';
      await onRecordInterest(
        {
          type: 'pemasukan',
          amount: pendingAmount,
          category: INTEREST_CATEGORY_LABEL,
          walletId: selectedWallet.id,
          walletName: selectedWallet.name,
          targetWalletId: '',
          description: `Bunga harian ${selectedWallet.name} (${rateLabel}${daysLabel}${taxLabel})`,
          rawInput: '',
          txDate: todayStr,
        },
        todayStr,
      );
      setCustomAmount('');
      setDaysCount('1');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      data-testid="daily-interest-card"
      className="bg-white border border-[#E0E6E3] rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#0F5132]" />
            <h3 className="text-base font-semibold text-[#111C18]">
              Pemasukan Bunga Harian (SeaBank &amp; Bank Digital)
            </h3>
          </div>
          <p className="text-xs text-[#52635B]">
            Hitung &amp; catat bunga tabungan yang cair harian agar saldo dan pemasukan selalu akurat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Pilih rekening bunga harian"
            value={selectedWallet.id}
            onChange={(e) => {
              setSelectedWalletId(e.target.value);
              setCustomAmount('');
            }}
            className="px-3 py-1.5 text-xs font-medium bg-[#F9FBFA] border border-[#D4DCD8] rounded-lg text-[#111C18]"
          >
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
                {(w.annualYieldRate ?? 0) > 0 ? ` (${w.annualYieldRate}% p.a.)` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onOpenEditWallet(selectedWallet)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg transition-colors whitespace-nowrap"
          >
            <Settings2 className="w-3.5 h-3.5" />
            Atur Bunga
          </button>
        </div>
      </div>

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-[#F9FBFA] rounded-lg p-3.5">
          <p className="text-[11px] text-[#52635B]">Estimasi / Hari (bersih)</p>
          <p className="text-base sm:text-lg font-mono font-semibold tabular-nums text-[#0F5132] mt-0.5">
            {effectiveRate > 0 ? formatIDR(breakdown.netDaily) : '-'}
          </p>
          <p className="text-[10px] text-[#73847C] mt-0.5">
            {effectiveRate > 0
              ? `${effectiveRate}% p.a.${breakdown.taxApplied ? ` · pajak ${effectiveTaxRate}%` : ' · bebas pajak'}`
              : 'Klik "Atur Bunga" dulu'}
          </p>
        </div>

        <div className="bg-[#F9FBFA] rounded-lg p-3.5">
          <p className="text-[11px] text-[#52635B]">Proyeksi / Bulan</p>
          <p className="text-base sm:text-lg font-mono font-semibold tabular-nums text-[#111C18] mt-0.5">
            {effectiveRate > 0 ? formatIDR(breakdown.monthlyEstimateNet) : '-'}
          </p>
          <p className="text-[10px] text-[#73847C] mt-0.5">
            {effectiveRate > 0 ? `~${formatIDR(breakdown.yearlyEstimateNet)}/thn` : 'Dari saldo saat ini'}
          </p>
        </div>

        <div className="bg-[#F9FBFA] rounded-lg p-3.5">
          <p className="text-[11px] text-[#52635B]">Tercatat Bulan Ini</p>
          <p className="text-base sm:text-lg font-mono font-semibold tabular-nums text-[#0F5132] mt-0.5">
            {formatIDR(summaryAll.monthTotal)}
          </p>
          <p className="text-[10px] text-[#73847C] mt-0.5">
            {summaryAll.monthCount} catatan bunga
          </p>
        </div>

        <div className="bg-[#F9FBFA] rounded-lg p-3.5">
          <p className="text-[11px] text-[#52635B]">Total Bunga Tercatat</p>
          <p className="text-base sm:text-lg font-mono font-semibold tabular-nums text-[#111C18] mt-0.5">
            {formatIDR(summaryAll.allTimeTotal)}
          </p>
          <p className="text-[10px] text-[#73847C] mt-0.5">
            {selectedWallet.lastInterestDate
              ? `Terakhir: ${selectedWallet.lastInterestDate}`
              : 'Belum pernah dicatat'}
          </p>
        </div>
      </div>

      {/* Record Action Row */}
      <div className="pt-4 border-t border-[#EEF2F0] space-y-3">
        {effectiveRate <= 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[#52635B]">Coba hitung cepat pakai preset:</span>
            {BANK_YIELD_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPresetToAmount(preset.annualYieldRate, preset.defaultTaxRate)}
                className="px-2.5 py-1 text-[11px] font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-md transition-colors whitespace-nowrap"
              >
                {preset.label} {preset.annualYieldRate}%
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-col lg:flex-row lg:items-end gap-3">
          <div className="w-full sm:w-28 shrink-0">
            <label htmlFor="interest-days" className="block text-[11px] font-medium text-[#52635B] mb-1">
              Jumlah Hari
            </label>
            <input
              id="interest-days"
              type="number"
              min={1}
              max={366}
              value={daysCount}
              onChange={(e) => {
                setDaysCount(e.target.value);
                setCustomAmount('');
              }}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
            />
          </div>

          <div className="flex-1 min-w-0">
            <label htmlFor="interest-amount" className="block text-[11px] font-medium text-[#52635B] mb-1">
              Nominal Masuk ke {selectedWallet.name} (Rp)
            </label>
            <input
              id="interest-amount"
              type="text"
              inputMode="numeric"
              value={customAmount !== '' ? customAmount : breakdown.netForDays > 0 ? String(breakdown.netForDays) : ''}
              onChange={(e) => setCustomAmount(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="Contoh: 921"
              className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
            />
          </div>

          <button
            type="button"
            disabled={pendingAmount <= 0 || saving}
            onClick={handleRecord}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <CalendarPlus className="w-4 h-4" />
            {saving
              ? 'Menyimpan...'
              : parsedDays > 1
              ? `Catat ${parsedDays} Hari`
              : 'Catat Bunga Hari Ini'}
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#73847C]">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none text-[#52635B]">
            <input
              type="checkbox"
              checked={applyTaxThreshold}
              onChange={(e) => {
                setApplyTaxThreshold(e.target.checked);
                setCustomAmount('');
              }}
              className="accent-[#0F5132] w-3.5 h-3.5"
            />
            <span>
              Terapkan pajak {effectiveTaxRate}% otomatis jika saldo &gt; {formatIDR(SAVINGS_TAX_THRESHOLD_IDR)}
            </span>
          </label>

          {alreadyRecordedToday && (
            <span className="inline-flex items-center gap-1 font-medium text-[#0F5132]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Bunga hari ini sudah tercatat ({formatIDR(summaryWallet.todayTotal || pendingAmount)})
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
