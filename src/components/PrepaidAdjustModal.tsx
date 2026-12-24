import { FormEvent, useEffect, useMemo, useState } from 'react';
import { CalendarCheck2, X } from 'lucide-react';
import { DebtItem, VALIDATION_LIMITS } from '../types';
import {
  calculateTenorEndDate,
  formatIDR,
  formatShortDateID,
  isValidDateStr,
  parseNumericInput,
} from '../utils/debtMath';
import {
  calculatePrepaidAdjustment,
  PrepaidAdjustMode,
} from '../utils/prepaidMath';
import { useBackdropClose } from '../hooks/useBackdropClose';

interface PrepaidAdjustModalProps {
  open: boolean;
  debt: DebtItem | null;
  onClose: () => void;
  onSave: (
    updated: Omit<DebtItem, 'ownerId' | 'createdAt' | 'updatedAt'>,
    summaryMessage: string,
  ) => Promise<void>;
}

export function PrepaidAdjustModal({
  open,
  debt,
  onClose,
  onSave,
}: PrepaidAdjustModalProps) {
  const [mode, setMode] = useState<PrepaidAdjustMode>('tanpa_potong');
  const [overrideRemaining, setOverrideRemaining] = useState('');
  const [monthsAhead, setMonthsAhead] = useState('1');
  const [remainingStartDate, setRemainingStartDate] = useState('');
  const [remainingEndDate, setRemainingEndDate] = useState('');
  const [syncMonthlyPayment, setSyncMonthlyPayment] = useState(true);
  const [syncDueDayFromStart, setSyncDueDayFromStart] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const backdropClose = useBackdropClose(onClose);

  useEffect(() => {
    if (!open || !debt) return;
    setMode('tanpa_potong');
    setOverrideRemaining(String(Math.round(debt.principalRemaining)));
    setMonthsAhead('1');
    setRemainingStartDate(debt.tenorStartDate ?? '');
    setRemainingEndDate(debt.tenorEndDate ?? '');
    setSyncMonthlyPayment(true);
    setSyncDueDayFromStart(true);
    setError('');
  }, [open, debt]);

  const preview = useMemo(() => {
    if (!debt) return null;
    return calculatePrepaidAdjustment({
      debt,
      mode,
      monthsAhead: parseNumericInput(monthsAhead),
      overrideRemaining: parseNumericInput(overrideRemaining),
      remainingStartDate,
      remainingEndDate,
      syncMonthlyPayment,
      syncDueDayFromStart,
    });
  }, [
    debt,
    mode,
    monthsAhead,
    overrideRemaining,
    remainingStartDate,
    remainingEndDate,
    syncMonthlyPayment,
    syncDueDayFromStart,
  ]);

  if (!open || !debt || !preview) return null;

  const handleQuickMonths = (m: number) => {
    setMonthsAhead(String(m));
    const base = isValidDateStr(remainingStartDate)
      ? remainingStartDate
      : isValidDateStr(debt.tenorStartDate)
      ? (debt.tenorStartDate as string)
      : '';
    if (base) {
      setRemainingStartDate(calculateTenorEndDate(base, m));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!preview.valid) {
      setError(preview.error ?? 'Periksa kembali tanggal dan nominal.');
      return;
    }

    const prepaidTag = preview.paidUntilLabel
      ? `Dibayar di depan s/d ${preview.paidUntilLabel}`
      : '';
    const cleanedExisting = debt.notes
      .replace(/Dibayar di depan s\/d [^·]+/g, '')
      .replace(/\s*·\s*·\s*/g, ' · ')
      .replace(/^\s*·\s*|\s*·\s*$/g, '')
      .trim();

    const nextNotes = [cleanedExisting, prepaidTag]
      .filter(Boolean)
      .join(' · ')
      .slice(0, VALIDATION_LIMITS.maxDebtNotesLength);

    setError('');
    setSaving(true);
    try {
      await onSave(
        {
          id: debt.id,
          name: debt.name,
          category: debt.category,
          principalOriginal: Math.max(debt.principalOriginal, preview.nextRemaining),
          principalRemaining: preview.nextRemaining,
          monthlyPayment: preview.nextMonthlyPayment,
          annualInterestRate: debt.annualInterestRate,
          interestType: debt.interestType ?? 'efektif',
          adminFeeMonthly: debt.adminFeeMonthly ?? 0,
          tenorMonths: preview.inclusiveTenorMonths,
          tenorStartDate: preview.nextStartDate,
          tenorEndDate: preview.nextEndDate,
          dueDay: preview.nextDueDay,
          notes: nextNotes,
          status: preview.nextStatus,
          paymentPriority: debt.paymentPriority ?? 'utama',
          deferredReason: debt.deferredReason ?? '',
        },
        preview.paidUntilLabel
          ? `Jadwal "${debt.name}" diperbarui — dibayar di depan s/d ${preview.paidUntilLabel}.`
          : `Jadwal sisa tenor "${debt.name}" diperbarui.`,
      );
      onClose();
    } catch {
      setError('Gagal menyimpan penyesuaian jadwal. Silakan coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prepaid-modal-title"
      {...backdropClose}
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-[#E0E6E3] rounded-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E0E6E3]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[#E6F2EC] text-[#0F5132] flex items-center justify-center shrink-0">
              <CalendarCheck2 className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 id="prepaid-modal-title" className="text-base font-semibold text-[#111C18] truncate">
                Bayar di Depan &amp; Sisa Tenor
              </h2>
              <p className="text-xs text-[#52635B] truncate">{debt.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog bayar di depan"
            className="p-2 text-[#52635B] hover:text-[#111C18] rounded-lg hover:bg-[#EEF2F0]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div role="alert" className="px-4 py-3 text-sm text-[#991B1B] bg-[#FEE2E2] rounded-lg">
              {error}
            </div>
          )}

          {/* Mode Toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="group" aria-label="Pilih mode bayar di depan">
            <button
              type="button"
              aria-pressed={mode === 'tanpa_potong'}
              onClick={() => setMode('tanpa_potong')}
              className={`text-left px-3.5 py-2.5 rounded-lg border text-xs transition-colors ${
                mode === 'tanpa_potong'
                  ? 'bg-[#E6F2EC] border-[#0F5132] text-[#0F5132]'
                  : 'bg-[#F9FBFA] border-[#E0E6E3] text-[#52635B]'
              }`}
            >
              <span className="font-semibold block">Tanpa Potong Sisa</span>
              <span className="opacity-80">Sisa sudah sesuai, cukup geser jadwal tenor</span>
            </button>
            <button
              type="button"
              aria-pressed={mode === 'potong_pokok'}
              onClick={() => setMode('potong_pokok')}
              className={`text-left px-3.5 py-2.5 rounded-lg border text-xs transition-colors ${
                mode === 'potong_pokok'
                  ? 'bg-[#E6F2EC] border-[#0F5132] text-[#0F5132]'
                  : 'bg-[#F9FBFA] border-[#E0E6E3] text-[#52635B]'
              }`}
            >
              <span className="font-semibold block">Potong Sisa Hutang</span>
              <span className="opacity-80">Bayar N bulan sekaligus &amp; kurangi saldo</span>
            </button>
          </div>

          <div>
            <label htmlFor="prepaid-remaining" className="block text-xs font-medium text-[#111C18] mb-1">
              Sisa Hutang Saat Ini (Rp)
            </label>
            <input
              id="prepaid-remaining"
              type="text"
              inputMode="numeric"
              value={overrideRemaining}
              onChange={(e) => setOverrideRemaining(e.target.value.replace(/[^\d]/g, ''))}
              className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
            />
          </div>

          {mode === 'potong_pokok' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="prepaid-months" className="text-xs font-medium text-[#111C18]">
                  Jumlah Bulan Dibayar di Depan
                </label>
                <div className="flex gap-1">
                  {[1, 2, 3, 6].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleQuickMonths(m)}
                      className={`px-2 py-0.5 text-[11px] font-mono rounded border transition-colors ${
                        parseNumericInput(monthsAhead) === m
                          ? 'bg-[#E6F2EC] border-[#0F5132] text-[#0F5132]'
                          : 'bg-white border-[#D4DCD8] text-[#52635B]'
                      }`}
                    >
                      +{m}b
                    </button>
                  ))}
                </div>
              </div>
              <input
                id="prepaid-months"
                type="text"
                inputMode="numeric"
                value={monthsAhead}
                onChange={(e) => setMonthsAhead(e.target.value.replace(/[^\d]/g, ''))}
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="prepaid-start" className="block text-xs font-medium text-[#111C18] mb-1">
                Mulai Sisa Tenor (tagihan berikutnya)
              </label>
              <input
                id="prepaid-start"
                type="date"
                value={remainingStartDate}
                onChange={(e) => setRemainingStartDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              />
            </div>
            <div>
              <label htmlFor="prepaid-end" className="block text-xs font-medium text-[#111C18] mb-1">
                Selesai Sisa Tenor
              </label>
              <input
                id="prepaid-end"
                type="date"
                value={remainingEndDate}
                min={remainingStartDate || undefined}
                onChange={(e) => setRemainingEndDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              />
            </div>
          </div>

          <div className="space-y-2 text-xs text-[#52635B]">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={syncMonthlyPayment}
                onChange={(e) => setSyncMonthlyPayment(e.target.checked)}
                className="accent-[#0F5132] w-3.5 h-3.5"
              />
              <span>
                Hitung ulang cicilan/bln otomatis ({preview.inclusiveTenorMonths > 0 ? `${formatIDR(preview.suggestedMonthlyPayment)}/bln` : 'isi mulai & selesai'})
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={syncDueDayFromStart}
                onChange={(e) => setSyncDueDayFromStart(e.target.checked)}
                className="accent-[#0F5132] w-3.5 h-3.5"
              />
              <span>
                Sesuaikan tgl jatuh tempo bulanan dari tanggal mulai ({isValidDateStr(preview.nextStartDate) ? `tgl ${preview.nextDueDay}` : `tetap tgl ${debt.dueDay}`})
              </span>
            </label>
          </div>

          {/* Summary Box */}
          <div className="rounded-lg border border-[#E0E6E3] bg-[#F6F8F7] p-4 space-y-2.5 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <p className="text-[10px] text-[#73847C]">Sisa Tenor</p>
                <p className="font-mono font-semibold tabular-nums text-[#111C18]">
                  {preview.inclusiveTenorMonths > 0 ? `${preview.inclusiveTenorMonths} bln` : '-'}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-[#73847C]">Cicilan / Bln</p>
                <p className="font-mono font-semibold tabular-nums text-[#0F5132]">
                  {formatIDR(preview.nextMonthlyPayment)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-[#73847C]">Sisa Hutang Baru</p>
                <p className="font-mono font-semibold tabular-nums text-[#111C18]">
                  {formatIDR(preview.nextRemaining)}
                </p>
              </div>
            </div>

            {preview.deductedAmount > 0 && (
              <p className="text-[11px] text-[#52635B] pt-1.5 border-t border-[#E0E6E3]">
                Potongan bayar di depan:{' '}
                <span className="font-mono tabular-nums text-[#111C18]">
                  {formatIDR(preview.deductedAmount)}
                </span>
              </p>
            )}

            {preview.paidUntilLabel && (
              <p className="text-[11px] text-[#0F5132] pt-1.5 border-t border-[#E0E6E3]">
                Tenang — tagihan dianggap <strong>dibayar di depan s/d {preview.paidUntilLabel}</strong>
                {isValidDateStr(preview.nextStartDate)
                  ? ` (mulai lagi ${formatShortDateID(preview.nextStartDate)})`
                  : ''}
                .
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#E0E6E3]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#52635B] hover:bg-[#EEF2F0] rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || !preview.valid}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-60 rounded-lg whitespace-nowrap"
            >
              {saving ? 'Menyimpan...' : 'Simpan Jadwal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
