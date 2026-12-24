import { FormEvent, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  DEBT_CATEGORY_LABELS,
  DebtCategory,
  DebtItem,
  DebtPaymentPriority,
  InterestType,
  VALIDATION_LIMITS,
} from '../types';
import {
  calculateTenorEndDate,
  calculateTenorMonthsBetween,
  formatIDR,
  InterestRatePeriod,
  isValidDateStr,
  parseDecimalRateInput,
  parseNumericInput,
  toAnnualInterestRate,
  toMonthlyInterestRate,
} from '../utils/debtMath';
import { useBackdropClose } from '../hooks/useBackdropClose';
import { AutoCalcApplyPayload, LoanAutoCalcPanel } from './LoanAutoCalcPanel';
import { getLoanProviderPreset, LOAN_PROVIDERS } from '../utils/loanCalculator';

interface DebtFormModalProps {
  open: boolean;
  editingDebt: DebtItem | null;
  onClose: () => void;
  onSave: (payload: Omit<DebtItem, 'ownerId' | 'createdAt' | 'updatedAt'>, isEdit: boolean) => Promise<void>;
}

const CATEGORIES: DebtCategory[] = [
  'kpr',
  'kendaraan',
  'kartu_kredit',
  'paylater',
  'pinjaman',
  'lainnya',
];

function formatRateID(rate: number): string {
  return (Math.round(rate * 100) / 100).toFixed(2).replace('.', ',');
}

export function DebtFormModal({
  open,
  editingDebt,
  onClose,
  onSave,
}: DebtFormModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<DebtCategory>('kartu_kredit');
  const [principalOriginal, setPrincipalOriginal] = useState('');
  const [principalRemaining, setPrincipalRemaining] = useState('');
  const [monthlyPayment, setMonthlyPayment] = useState('');
  const [interestRateInput, setInterestRateInput] = useState('');
  const [ratePeriod, setRatePeriod] = useState<InterestRatePeriod>('tahunan');
  const [interestType, setInterestType] = useState<InterestType>('efektif');
  const [adminFeeMonthly, setAdminFeeMonthly] = useState('0');
  const [tenorMonths, setTenorMonths] = useState('');
  const [tenorStartDate, setTenorStartDate] = useState('');
  const [tenorEndDate, setTenorEndDate] = useState('');
  const [dueDay, setDueDay] = useState('15');
  const [notes, setNotes] = useState('');
  const [paymentPriority, setPaymentPriority] = useState<DebtPaymentPriority>('utama');
  const [deferredReason, setDeferredReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const backdropClose = useBackdropClose(onClose);

  useEffect(() => {
    if (!open) return;
    if (editingDebt) {
      setName(editingDebt.name);
      setCategory(editingDebt.category);
      setPrincipalOriginal(String(Math.round(editingDebt.principalOriginal)));
      setPrincipalRemaining(String(Math.round(editingDebt.principalRemaining)));
      setMonthlyPayment(String(Math.round(editingDebt.monthlyPayment)));
      setRatePeriod('tahunan');
      setInterestRateInput(String(editingDebt.annualInterestRate));
      setInterestType(editingDebt.interestType === 'flat' ? 'flat' : 'efektif');
      setAdminFeeMonthly(String(Math.round(editingDebt.adminFeeMonthly ?? 0)));
      setTenorMonths(editingDebt.tenorMonths ? String(editingDebt.tenorMonths) : '');
      setTenorStartDate(editingDebt.tenorStartDate ?? '');
      setTenorEndDate(editingDebt.tenorEndDate ?? '');
      setDueDay(String(editingDebt.dueDay));
      setNotes(editingDebt.notes);
      setPaymentPriority(editingDebt.paymentPriority === 'ditunda' ? 'ditunda' : 'utama');
      setDeferredReason(editingDebt.deferredReason ?? '');
    } else {
      setName('');
      setCategory('kartu_kredit');
      setPrincipalOriginal('');
      setPrincipalRemaining('');
      setMonthlyPayment('');
      setRatePeriod('tahunan');
      setInterestRateInput('12');
      setInterestType('efektif');
      setAdminFeeMonthly('0');
      setTenorMonths('');
      setTenorStartDate('');
      setTenorEndDate('');
      setDueDay('15');
      setNotes('');
      setPaymentPriority('utama');
      setDeferredReason('');
    }
    setError('');
  }, [open, editingDebt]);

  if (!open) return null;

  const handleSwitchRatePeriod = (nextPeriod: InterestRatePeriod) => {
    if (nextPeriod === ratePeriod) return;
    const current = parseDecimalRateInput(interestRateInput);
    if (Number.isFinite(current) && current > 0) {
      const converted =
        nextPeriod === 'bulanan'
          ? toMonthlyInterestRate(current)
          : toAnnualInterestRate(current, 'bulanan');
      setInterestRateInput(String(converted));
    }
    setRatePeriod(nextPeriod);
    setError('');
  };

  const handleApplyAutoCalc = (payload: AutoCalcApplyPayload, isAuto: boolean) => {
    const { result, suggestedNamePrefix, category: nextCat, interestType: nextType, monthlyRatePct, tenorMonths: nextTenor } = payload;
    if (!result.valid) return;

    setCategory(nextCat);
    setPrincipalOriginal(String(result.principalOriginal));
    setPrincipalRemaining(String(result.principalRemaining));
    setMonthlyPayment(String(result.monthlyPayment));
    setRatePeriod('bulanan');
    setInterestRateInput(String(Math.round(monthlyRatePct * 100) / 100).replace('.', ','));
    setInterestType(nextType);
    setAdminFeeMonthly(String(result.monthlyServiceFeeRp));
    if (nextTenor > 0) {
      setTenorMonths(String(nextTenor));
      setTenorStartDate((curStart) => {
        if (curStart) {
          const end = calculateTenorEndDate(curStart, nextTenor);
          if (end) setTenorEndDate(end);
        }
        return curStart;
      });
    }
    if (suggestedNamePrefix) {
      const knownPrefixes = LOAN_PROVIDERS.map((p) => p.defaultNamePrefix).filter(Boolean);
      setName((prev) => {
        const trimmed = prev.trim();
        if (!trimmed || knownPrefixes.includes(trimmed)) {
          return suggestedNamePrefix;
        }
        return prev;
      });
    }
    if (!isAuto) {
      const preset = getLoanProviderPreset(payload.providerId);
      setNotes((prev) => {
        if (prev.trim()) return prev;
        if (payload.providerId === 'custom') return prev;
        const parts = [`Skema ${preset.label}`];
        if (result.upfrontFeeRp > 0) {
          parts.push(`admin awal ${formatIDR(result.upfrontFeeRp)} (dana cair ${formatIDR(result.disbursedAmount)})`);
        }
        return parts.join(' · ').slice(0, VALIDATION_LIMITS.maxDebtNotesLength);
      });
    }
    setError('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const remNum = parseNumericInput(principalRemaining);
    const origNum = parseNumericInput(principalOriginal) || remNum;
    const minNum = parseNumericInput(monthlyPayment);
    const rawRateNum = parseDecimalRateInput(interestRateInput);
    const annualRateNum = toAnnualInterestRate(rawRateNum, ratePeriod);
    const dueNum = Number(dueDay);

    if (!cleanName) {
      setError('Nama hutang wajib diisi.');
      return;
    }
    if (cleanName.length > VALIDATION_LIMITS.maxDebtNameLength) {
      setError(`Nama hutang maksimal ${VALIDATION_LIMITS.maxDebtNameLength} karakter.`);
      return;
    }
    if (remNum < 0 || origNum <= 0) {
      setError('Nominal hutang harus lebih dari Rp 0.');
      return;
    }
    if (minNum <= 0) {
      setError('Cicilan per bulan harus lebih dari Rp 0.');
      return;
    }
    if (
      !Number.isFinite(rawRateNum) ||
      rawRateNum < 0 ||
      annualRateNum > VALIDATION_LIMITS.maxInterestRate
    ) {
      setError(
        ratePeriod === 'bulanan'
          ? 'Bunga bulanan harus antara 0% sampai 16,67% (setara 200% per tahun).'
          : 'Suku bunga harus antara 0% sampai 200% per tahun.',
      );
      return;
    }
    if (!Number.isInteger(dueNum) || dueNum < 1 || dueNum > 31) {
      setError('Tanggal jatuh tempo harus antara tanggal 1 sampai 31.');
      return;
    }
    const cleanStartDate = tenorStartDate.trim();
    const cleanEndDate = tenorEndDate.trim();
    if (cleanStartDate && !isValidDateStr(cleanStartDate)) {
      setError('Tanggal mulai tenor tidak valid.');
      return;
    }
    if (cleanEndDate && !isValidDateStr(cleanEndDate)) {
      setError('Tanggal selesai tenor tidak valid.');
      return;
    }
    if (cleanStartDate && cleanEndDate && cleanEndDate < cleanStartDate) {
      setError('Tanggal selesai tenor tidak boleh lebih awal dari tanggal mulai tenor.');
      return;
    }

    const parsedTenorMonths = Math.min(600, Math.max(0, Math.round(parseNumericInput(tenorMonths))));
    const finalTenorMonths =
      parsedTenorMonths > 0
        ? parsedTenorMonths
        : cleanStartDate && cleanEndDate
        ? calculateTenorMonthsBetween(cleanStartDate, cleanEndDate)
        : 0;

    setError('');
    setSaving(true);
    try {
      await onSave(
        {
          id: editingDebt?.id ?? '',
          name: cleanName,
          category,
          principalOriginal: Math.max(origNum, remNum),
          principalRemaining: remNum,
          monthlyPayment: minNum,
          annualInterestRate: annualRateNum,
          interestType,
          adminFeeMonthly: parseNumericInput(adminFeeMonthly),
          tenorMonths: finalTenorMonths,
          tenorStartDate: cleanStartDate,
          tenorEndDate: cleanEndDate,
          dueDay: dueNum,
          notes: notes.trim().slice(0, VALIDATION_LIMITS.maxDebtNotesLength),
          status: remNum <= 0 ? 'lunas' : 'aktif',
          paymentPriority,
          deferredReason:
            paymentPriority === 'ditunda' ? deferredReason.trim().slice(0, 200) : '',
        },
        Boolean(editingDebt),
      );
      onClose();
    } catch {
      setError('Gagal menyimpan data hutang. Silakan coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const remPreview = parseNumericInput(principalRemaining);
  const minPreview = parseNumericInput(monthlyPayment);
  const parsedRatePreview = parseDecimalRateInput(interestRateInput);
  const validRatePreview = Number.isFinite(parsedRatePreview) && parsedRatePreview >= 0;
  const equivalentAnnual = validRatePreview
    ? toAnnualInterestRate(parsedRatePreview, ratePeriod)
    : 0;
  const equivalentMonthly = validRatePreview
    ? ratePeriod === 'bulanan'
      ? Math.round(parsedRatePreview * 100) / 100
      : toMonthlyInterestRate(parsedRatePreview)
    : 0;
  const origForInterest = parseNumericInput(principalOriginal) || remPreview;
  const adminFeePreview = parseNumericInput(adminFeeMonthly);
  const interestBase = interestType === 'flat' ? origForInterest : remPreview;
  const estimatedFirstMonthInterest =
    interestBase > 0 && (equivalentAnnual > 0 || adminFeePreview > 0)
      ? Math.round(interestBase * (equivalentAnnual / 100 / 12) + adminFeePreview)
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="debt-modal-title"
      {...backdropClose}
    >
      <div className="w-full max-w-lg bg-white border border-[#E0E6E3] rounded-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E0E6E3]">
          <h2 id="debt-modal-title" className="text-lg font-semibold text-[#111C18]">
            {editingDebt ? 'Ubah Rincian Hutang' : 'Tambah Hutang Baru'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="p-2 text-[#52635B] hover:text-[#111C18] rounded-lg hover:bg-[#EEF2F0] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="px-4 py-3 text-sm text-[#991B1B] bg-[#FEE2E2] rounded-lg"
            >
              {error}
            </div>
          )}

          <LoanAutoCalcPanel
            key={editingDebt ? `edit-${editingDebt.id}` : 'new-debt'}
            defaultOpen={!editingDebt}
            defaultAutoApply={!editingDebt}
            tenorStartDate={tenorStartDate}
            onApply={handleApplyAutoCalc}
          />

          <div>
            <label htmlFor="debt-name" className="block text-sm font-medium text-[#111C18] mb-1.5">
              Nama Hutang
            </label>
            <input
              id="debt-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={VALIDATION_LIMITS.maxDebtNameLength}
              placeholder="Contoh: Cicilan Laptop, Kartu Kredit BCA"
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4DCD8] rounded-lg bg-white text-[#111C18] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="debt-category" className="block text-sm font-medium text-[#111C18] mb-1.5">
                Kategori
              </label>
              <select
                id="debt-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as DebtCategory)}
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4DCD8] rounded-lg bg-white text-[#111C18] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {DEBT_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="debt-due-day" className="block text-sm font-medium text-[#111C18] mb-1.5">
                Tanggal Jatuh Tempo (tiap bulan)
              </label>
              <input
                id="debt-due-day"
                type="number"
                min={1}
                max={31}
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="debt-remaining" className="block text-sm font-medium text-[#111C18] mb-1.5">
                Sisa Pokok Hutang (Rp)
              </label>
              <input
                id="debt-remaining"
                type="text"
                inputMode="numeric"
                value={principalRemaining}
                onChange={(e) => setPrincipalRemaining(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="10000000"
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
              {remPreview > 0 && (
                <p className="mt-1 text-xs text-[#52635B] font-mono tabular-nums">{formatIDR(remPreview)}</p>
              )}
            </div>

            <div>
              <label htmlFor="debt-original" className="block text-sm font-medium text-[#111C18] mb-1.5">
                Total Awal Hutang (Rp)
              </label>
              <input
                id="debt-original"
                type="text"
                inputMode="numeric"
                value={principalOriginal}
                onChange={(e) => setPrincipalOriginal(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="Opsional, sama dgn sisa"
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
              <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[#73847C]">
                <span>
                  {origForInterest > 0 && remPreview >= 0 && origForInterest >= remPreview
                    ? `Progres lunas: ${Math.round(((origForInterest - remPreview) / origForInterest) * 100)}%`
                    : 'Untuk menghitung progres pelunasan'}
                </span>
                {remPreview > 0 && principalOriginal !== principalRemaining && (
                  <button
                    type="button"
                    onClick={() => setPrincipalOriginal(principalRemaining)}
                    className="font-medium text-[#0F5132] hover:underline whitespace-nowrap"
                  >
                    Sama dgn sisa
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="debt-monthly" className="block text-sm font-medium text-[#111C18] mb-1.5">
              Cicilan Minimum / Bulan (Rp)
            </label>
            <input
              id="debt-monthly"
              type="text"
              inputMode="numeric"
              value={monthlyPayment}
              onChange={(e) => setMonthlyPayment(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="1000000"
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
            {minPreview > 0 && (
              <p className="mt-1 text-xs text-[#52635B] font-mono tabular-nums">{formatIDR(minPreview)}</p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="debt-rate" className="block text-sm font-medium text-[#111C18]">
                Bunga {ratePeriod === 'bulanan' ? 'per Bulan (%)' : 'per Tahun (%)'}
              </label>
              <div
                role="group"
                aria-label="Pilih periode suku bunga"
                className="inline-flex rounded-lg bg-[#EEF2F0] p-0.5 border border-[#E0E6E3]"
              >
                <button
                  type="button"
                  onClick={() => handleSwitchRatePeriod('tahunan')}
                  aria-pressed={ratePeriod === 'tahunan'}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    ratePeriod === 'tahunan'
                      ? 'bg-white text-[#0F5132] border border-[#D4DCD8]'
                      : 'text-[#52635B] hover:text-[#111C18]'
                  }`}
                >
                  Tahunan
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchRatePeriod('bulanan')}
                  aria-pressed={ratePeriod === 'bulanan'}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    ratePeriod === 'bulanan'
                      ? 'bg-white text-[#0F5132] border border-[#D4DCD8]'
                      : 'text-[#52635B] hover:text-[#111C18]'
                  }`}
                >
                  Bulanan
                </button>
              </div>
            </div>

            <div className="relative">
              <input
                id="debt-rate"
                type="text"
                inputMode="decimal"
                value={interestRateInput}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^0-9.,]/g, '');
                  setInterestRateInput(cleaned);
                }}
                placeholder={ratePeriod === 'bulanan' ? 'Contoh: 1,75' : 'Contoh: 12'}
                className="w-full pl-3.5 pr-20 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
              />
              <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-[#73847C]">
                {ratePeriod === 'bulanan' ? '% / bln' : '% / thn'}
              </span>
            </div>

            <p className="text-xs text-[#52635B] leading-relaxed">
              {validRatePreview ? (
                <>
                  {ratePeriod === 'bulanan' ? (
                    <>
                      Setara{' '}
                      <span className="font-mono tabular-nums text-[#111C18]">
                        {formatRateID(equivalentAnnual)}% / tahun
                      </span>
                    </>
                  ) : (
                    <>
                      Setara{' '}
                      <span className="font-mono tabular-nums text-[#111C18]">
                        {formatRateID(equivalentMonthly)}% / bulan
                      </span>
                    </>
                  )}
                  {estimatedFirstMonthInterest > 0 && (
                    <>
                      {' · '}Estimasi beban bunga/admin bulan pertama{' '}
                      <span className="font-mono tabular-nums text-[#111C18]">
                        {formatIDR(estimatedFirstMonthInterest)}
                      </span>
                    </>
                  )}
                </>
              ) : (
                'Masukkan angka persen yang valid (gunakan titik atau koma).'
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="debt-interest-type" className="block text-xs font-medium text-[#111C18] mb-1">
                Jenis Bunga
              </label>
              <select
                id="debt-interest-type"
                value={interestType}
                onChange={(e) => setInterestType(e.target.value as InterestType)}
                className="w-full px-3 py-2 text-xs border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              >
                <option value="efektif">Efektif (Menurun)</option>
                <option value="flat">Flat (Tetap)</option>
              </select>
            </div>
            <div>
              <label htmlFor="debt-admin-fee" className="block text-xs font-medium text-[#111C18] mb-1">
                Biaya Admin / Bln (Rp)
              </label>
              <input
                id="debt-admin-fee"
                type="text"
                inputMode="numeric"
                value={adminFeeMonthly}
                onChange={(e) => setAdminFeeMonthly(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="0"
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              />
            </div>
            <div>
              <label htmlFor="debt-tenor" className="block text-xs font-medium text-[#111C18] mb-1">
                Tenor (Bln, opsional)
              </label>
              <input
                id="debt-tenor"
                type="text"
                inputMode="numeric"
                value={tenorMonths}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^\d]/g, '');
                  setTenorMonths(cleaned);
                  const m = Math.min(600, Math.max(0, Math.round(parseNumericInput(cleaned))));
                  if (tenorStartDate && m > 0) {
                    const computedEnd = calculateTenorEndDate(tenorStartDate, m);
                    if (computedEnd) setTenorEndDate(computedEnd);
                  }
                }}
                placeholder="12"
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="debt-tenor-start" className="block text-xs font-medium text-[#111C18] mb-1">
                Tanggal Mulai Tenor (opsional)
              </label>
              <input
                id="debt-tenor-start"
                type="date"
                value={tenorStartDate}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  setTenorStartDate(nextStart);
                  const m = Math.min(600, Math.max(0, Math.round(parseNumericInput(tenorMonths))));
                  if (nextStart && m > 0) {
                    const computedEnd = calculateTenorEndDate(nextStart, m);
                    if (computedEnd) setTenorEndDate(computedEnd);
                  } else if (nextStart && tenorEndDate && tenorEndDate >= nextStart) {
                    const diffM = calculateTenorMonthsBetween(nextStart, tenorEndDate);
                    if (diffM > 0) setTenorMonths(String(diffM));
                  }
                }}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              />
            </div>
            <div>
              <label htmlFor="debt-tenor-end" className="block text-xs font-medium text-[#111C18] mb-1">
                Tanggal Selesai Tenor (opsional)
              </label>
              <input
                id="debt-tenor-end"
                type="date"
                value={tenorEndDate}
                min={tenorStartDate || undefined}
                onChange={(e) => {
                  const nextEnd = e.target.value;
                  setTenorEndDate(nextEnd);
                  if (tenorStartDate && nextEnd && nextEnd >= tenorStartDate) {
                    const diffM = calculateTenorMonthsBetween(tenorStartDate, nextEnd);
                    if (diffM > 0) setTenorMonths(String(diffM));
                  }
                }}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              />
            </div>
          </div>

          <p className="text-[11px] text-[#73847C] -mt-2 leading-relaxed">
            {interestType === 'flat'
              ? 'Flat: bunga dihitung tetap dari total awal pinjaman (umum pada cicilan kendaraan & paylater).'
              : 'Efektif: bunga dihitung dari sisa pokok yang makin mengecil (umum pada KPR & kartu kredit).'}
          </p>

          <div className="space-y-2 pt-1 border-t border-[#EEF2F0]">
            <p className="text-sm font-medium text-[#111C18]">Prioritas Jadwal Pembayaran</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentPriority('utama')}
                className={`text-left px-3.5 py-2.5 rounded-lg border text-xs transition-colors ${
                  paymentPriority === 'utama'
                    ? 'bg-[#E6F2EC] border-[#0F5132] text-[#0F5132]'
                    : 'bg-[#F9FBFA] border-[#E0E6E3] text-[#52635B]'
                }`}
              >
                <span className="font-semibold block">Hutang Utama</span>
                <span className="opacity-80">Masuk tagihan &amp; pengingat bulanan</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentPriority('ditunda')}
                className={`text-left px-3.5 py-2.5 rounded-lg border text-xs transition-colors ${
                  paymentPriority === 'ditunda'
                    ? 'bg-[#E6F2EC] border-[#0F5132] text-[#0F5132]'
                    : 'bg-[#F9FBFA] border-[#E0E6E3] text-[#52635B]'
                }`}
              >
                <span className="font-semibold block">Bisa Ditunda Sementara</span>
                <span className="opacity-80">Otomatis dibayar setelah utama lunas</span>
              </button>
            </div>
            {paymentPriority === 'ditunda' && (
              <input
                type="text"
                maxLength={200}
                value={deferredReason}
                onChange={(e) => setDeferredReason(e.target.value)}
                placeholder="Catatan alasan tunda (opsional, mis. pinjaman keluarga 0%)"
                className="w-full px-3 py-2 text-xs border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
              />
            )}
          </div>

          <div>
            <label htmlFor="debt-notes" className="block text-sm font-medium text-[#111C18] mb-1.5">
              Catatan (opsional)
            </label>
            <textarea
              id="debt-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={VALIDATION_LIMITS.maxDebtNotesLength}
              placeholder="Nomor rekening VA, nomor kontrak, atau pengingat khusus"
              className="w-full px-3.5 py-2 text-sm border border-[#D4DCD8] rounded-lg bg-white text-[#111C18] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#E0E6E3]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#52635B] hover:text-[#111C18] hover:bg-[#EEF2F0] rounded-lg transition-colors whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {saving ? 'Menyimpan...' : editingDebt ? 'Simpan Perubahan' : 'Simpan Hutang'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
