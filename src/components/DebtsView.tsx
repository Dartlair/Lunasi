import { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  DEBT_CATEGORY_LABELS,
  DebtItem,
  PaymentRecord,
} from '../types';
import {
  formatIDR,
  formatPeriodLabel,
  formatShortDateID,
  getTenorRangeLabel,
  isValidDateStr,
  shiftPeriodKey,
} from '../utils/debtMath';
import {
  calculateRemainingTenorInclusive,
  isDebtPrepaidForPeriod,
} from '../utils/prepaidMath';

interface DebtsViewProps {
  debts: DebtItem[];
  payments: PaymentRecord[];
  selectedPeriodKey: string;
  currentPeriodKey?: string;
  onChangePeriod: (newPeriodKey: string) => void;
  onAddDebt: () => void;
  onEditDebt: (debt: DebtItem) => void;
  onAdjustPrepaid?: (debt: DebtItem) => void;
  onDeleteDebt: (debt: DebtItem) => void;
  onPayDebt: (debt: DebtItem) => void;
  onUndoPayment: (payment: PaymentRecord) => void;
  onOpenReport?: () => void;
}

type StatusFilter = 'semua' | 'belum' | 'didepan' | 'ditunda' | 'lunas';

export function DebtsView({
  debts,
  payments,
  selectedPeriodKey,
  currentPeriodKey,
  onChangePeriod,
  onAddDebt,
  onEditDebt,
  onAdjustPrepaid,
  onDeleteDebt,
  onPayDebt,
  onUndoPayment,
  onOpenReport,
}: DebtsViewProps) {
  const [filter, setFilter] = useState<StatusFilter>('semua');
  const [searchQuery, setSearchQuery] = useState('');

  const periodPayments = useMemo(
    () => payments.filter((p) => p.periodKey === selectedPeriodKey),
    [payments, selectedPeriodKey],
  );

  const paymentByDebtId = useMemo(() => {
    const map = new Map<string, PaymentRecord>();
    for (const p of periodPayments) {
      map.set(p.debtId, p);
    }
    return map;
  }, [periodPayments]);

  const filteredDebts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return debts
      .filter((d) => {
        const isPaid = paymentByDebtId.has(d.id) || d.status === 'lunas';
        const isPrepaidSchedule =
          d.status === 'aktif' &&
          d.principalRemaining > 0 &&
          isDebtPrepaidForPeriod(d, selectedPeriodKey);
        const isPrepaid = !isPaid && isPrepaidSchedule;
        const isDeferred = d.paymentPriority === 'ditunda' && !isPaid && !isPrepaid;
        if (filter === 'belum' && (isPaid || isDeferred || isPrepaid)) return false;
        if (filter === 'didepan' && !isPrepaidSchedule) return false;
        if (filter === 'ditunda' && !isDeferred) return false;
        if (filter === 'lunas' && !isPaid) return false;
        if (q) {
          const hay = `${d.name} ${DEBT_CATEGORY_LABELS[d.category]} ${d.notes} ${d.deferredReason ?? ''}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      })
      .sort((a, b) => {
        const aDef = a.paymentPriority === 'ditunda' ? 1 : 0;
        const bDef = b.paymentPriority === 'ditunda' ? 1 : 0;
        if (aDef !== bDef) return aDef - bDef;
        return a.dueDay - b.dueDay;
      });
  }, [debts, filter, searchQuery, paymentByDebtId, selectedPeriodKey]);

  const totalMonthlyInstallmentAll = debts
    .filter((d) => d.status === 'aktif' && d.principalRemaining > 0 && d.paymentPriority !== 'ditunda')
    .reduce((sum, d) => sum + d.monthlyPayment, 0);

  const totalMinimumThisMonth = debts
    .filter(
      (d) =>
        (d.status === 'aktif' &&
          d.paymentPriority !== 'ditunda' &&
          !isDebtPrepaidForPeriod(d, selectedPeriodKey)) ||
        paymentByDebtId.has(d.id),
    )
    .reduce((sum, d) => sum + d.monthlyPayment, 0);

  const prepaidCountThisMonth = debts.filter(
    (d) =>
      d.status === 'aktif' &&
      d.principalRemaining > 0 &&
      isDebtPrepaidForPeriod(d, selectedPeriodKey),
  ).length;

  const totalPaidThisMonth = periodPayments.reduce(
    (sum, p) => sum + p.amountPaid + p.extraAmount,
    0,
  );

  const totalRemainingAll = debts
    .filter((d) => d.status === 'aktif')
    .reduce((sum, d) => sum + d.principalRemaining, 0);

  const getRemainingMonthsCount = (debt: DebtItem, isPaidMonth: boolean): number => {
    if (isDebtPrepaidForPeriod(debt, selectedPeriodKey) && isValidDateStr(debt.tenorStartDate) && isValidDateStr(debt.tenorEndDate)) {
      const inc = calculateRemainingTenorInclusive(debt.tenorStartDate, debt.tenorEndDate);
      if (inc > 0) return inc;
    }
    if (isValidDateStr(debt.tenorEndDate)) {
      const fromPeriod = isPaidMonth ? shiftPeriodKey(selectedPeriodKey, 1) : selectedPeriodKey;
      const fromStart = `${fromPeriod}-01`;
      const inc = calculateRemainingTenorInclusive(fromStart, debt.tenorEndDate);
      if (inc > 0) return inc;
    }
    return debt.tenorMonths && debt.tenorMonths > 0 ? Math.round(debt.tenorMonths) : 0;
  };

  return (
    <div className="space-y-6">
      {/* Month selector + Monthly Summary Strip */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onChangePeriod(shiftPeriodKey(selectedPeriodKey, -1))}
              aria-label="Bulan sebelumnya"
              className="p-2 border border-[#E0E6E3] rounded-lg hover:bg-[#EEF2F0] transition-colors"
            >
              <ChevronLeft className="w-4 h-4 text-[#111C18]" />
            </button>
            <div className="min-w-[160px] text-center">
              <h2 className="text-lg font-semibold text-[#111C18]">
                {formatPeriodLabel(selectedPeriodKey, true)}
              </h2>
              <p className="text-xs text-[#52635B]">Rincian hutang & cicilan bulanan</p>
            </div>
            <button
              type="button"
              onClick={() => onChangePeriod(shiftPeriodKey(selectedPeriodKey, 1))}
              aria-label="Bulan berikutnya"
              className="p-2 border border-[#E0E6E3] rounded-lg hover:bg-[#EEF2F0] transition-colors"
            >
              <ChevronRight className="w-4 h-4 text-[#111C18]" />
            </button>
            {currentPeriodKey && selectedPeriodKey !== currentPeriodKey && (
              <button
                type="button"
                onClick={() => onChangePeriod(currentPeriodKey)}
                className="px-2.5 py-1.5 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg transition-colors whitespace-nowrap"
              >
                Bulan Ini
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5 text-left md:text-right">
            <div>
              <p className="text-xs text-[#52635B]">Cicilan / Bulan</p>
              <p className="text-sm sm:text-base font-mono font-semibold tabular-nums text-[#0F5132] whitespace-nowrap mt-0.5">
                {formatIDR(totalMonthlyInstallmentAll)}
              </p>
              {prepaidCountThisMonth > 0 && (
                <p className="text-[11px] text-[#73847C] mt-0.5">
                  {prepaidCountThisMonth} dibayar di depan
                </p>
              )}
            </div>
            <div>
              <p className="text-xs text-[#52635B]">Tagihan Bulan Ini</p>
              <p className="text-sm sm:text-base font-mono font-semibold tabular-nums text-[#111C18] whitespace-nowrap mt-0.5">
                {formatIDR(totalMinimumThisMonth)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#52635B]">Sudah Dibayar</p>
              <p className="text-sm sm:text-base font-mono font-semibold tabular-nums text-[#0F5132] whitespace-nowrap mt-0.5">
                {formatIDR(totalPaidThisMonth)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#52635B]">Total Sisa Hutang</p>
              <p className="text-sm sm:text-base font-mono font-semibold tabular-nums text-[#111C18] whitespace-nowrap mt-0.5">
                {formatIDR(totalRemainingAll)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Toolbar: Search + Segmented Status Filter */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#E0E6E3] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#73847C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama hutang atau kategori..."
              aria-label="Cari hutang"
              className="w-full pl-9 pr-3 py-2 text-sm border border-[#D4DCD8] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <div className="flex items-center gap-1 p-1 bg-[#EEF2F0] rounded-lg">
              {(
                [
                  ['semua', 'Semua'],
                  ['belum', 'Utama'],
                  ['didepan', 'Di Depan'],
                  ['ditunda', 'Ditunda'],
                  ['lunas', 'Lunas'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setFilter(val)}
                  className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    filter === val
                      ? 'bg-white text-[#111C18] shadow-sm'
                      : 'text-[#52635B] hover:text-[#111C18]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {onOpenReport && (
              <button
                type="button"
                onClick={onOpenReport}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5" />
                Laporan
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        {filteredDebts.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-[#111C18]">
              Tidak ada hutang yang sesuai filter
            </p>
            <p className="text-xs text-[#52635B] mt-1 mb-4">
              Coba ubah filter status atau tambahkan rincian hutang baru.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {(filter !== 'semua' || searchQuery.trim().length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setFilter('semua');
                    setSearchQuery('');
                  }}
                  className="px-4 py-2 text-sm font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg whitespace-nowrap"
                >
                  Reset Filter
                </button>
              )}
              <button
                type="button"
                onClick={onAddDebt}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg whitespace-nowrap"
              >
                Tambah Hutang
              </button>
            </div>
          </div>
        ) : (
          <>
          {/* Mobile Card List (avoids horizontal scrolling on small screens) */}
          <div className="md:hidden divide-y divide-[#EEF2F0]">
            {filteredDebts.map((debt) => {
              const paidRecord = paymentByDebtId.get(debt.id);
              const isPaidFull = debt.status === 'lunas' || debt.principalRemaining <= 0;
              const isPaidMonth = Boolean(paidRecord);
              const isPrepaidSchedule = !isPaidFull && isDebtPrepaidForPeriod(debt, selectedPeriodKey);
              const isPrepaid = !isPaidMonth && isPrepaidSchedule;
              const remainingMonths = getRemainingMonthsCount(debt, isPaidMonth);

              return (
                <div key={debt.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#111C18] truncate">{debt.name}</p>
                      <p className="text-xs text-[#73847C] mt-0.5">
                        {DEBT_CATEGORY_LABELS[debt.category]} · Tgl {debt.dueDay} · {debt.annualInterestRate.toFixed(1)}% ({debt.interestType === 'flat' ? 'Flat' : 'Efektif'})
                      </p>
                      {getTenorRangeLabel(debt) && (
                        <p className="text-[11px] text-[#52635B] mt-0.5 font-mono tabular-nums">
                          {getTenorRangeLabel(debt)}
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      {isPaidFull ? (
                        <span className="text-xs font-medium text-[#0F5132]">Lunas Penuh</span>
                      ) : isPaidMonth && isPrepaidSchedule ? (
                        <div className="text-xs">
                          <span className="font-medium text-[#0F5132] block">Lunas · Di Depan</span>
                          <span className="text-[10px] text-[#73847C]">
                            Mulai {formatShortDateID(debt.tenorStartDate)}
                          </span>
                        </div>
                      ) : isPaidMonth ? (
                        <span className="text-xs font-medium text-[#0F5132]">Lunas</span>
                      ) : isPrepaid ? (
                        <div className="text-xs">
                          <span className="font-medium text-[#0F5132] block">Dibayar di Depan</span>
                          <span className="text-[10px] text-[#73847C]">
                            Mulai {formatShortDateID(debt.tenorStartDate)}
                          </span>
                        </div>
                      ) : debt.paymentPriority === 'ditunda' ? (
                        <span className="text-xs font-medium text-[#52635B]">Ditunda</span>
                      ) : (
                        <span className="text-xs font-medium text-[#92400E]">Menunggu</span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 bg-[#F9FBFA] rounded-lg p-3 text-xs">
                    <div>
                      <p className="text-[#73847C]">Cicilan / bln</p>
                      <p className="font-mono font-semibold tabular-nums text-[#0F5132] mt-0.5">
                        {formatIDR(debt.monthlyPayment)}
                      </p>
                      {remainingMonths > 0 && !isPaidFull && (
                        <p className="text-[10px] text-[#73847C] mt-0.5">
                          Sisa {remainingMonths}x angsuran
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="text-[#73847C]">Sisa Pokok</p>
                      <p className="font-mono font-semibold tabular-nums text-[#111C18] mt-0.5">
                        {formatIDR(debt.principalRemaining)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1.5">
                    {!isPaidFull && !isPaidMonth && (
                      <button
                        type="button"
                        onClick={() => onPayDebt(debt)}
                        className={`mr-auto px-3.5 py-2 text-xs font-medium rounded-lg transition-colors ${
                          isPrepaid
                            ? 'text-[#52635B] bg-[#EEF2F0] hover:bg-[#E0E6E3]'
                            : 'text-white bg-[#0F5132] hover:bg-[#0B3E26]'
                        }`}
                      >
                        {isPrepaid ? 'Bayar Opsional' : 'Bayar Bulan Ini'}
                      </button>
                    )}
                    {isPaidMonth && paidRecord && (
                      <button
                        type="button"
                        onClick={() => onUndoPayment(paidRecord)}
                        className="mr-auto inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#52635B] bg-[#EEF2F0] rounded-lg"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Batal Bayar
                      </button>
                    )}
                    {onAdjustPrepaid && !isPaidFull && (
                      <button
                        type="button"
                        onClick={() => onAdjustPrepaid(debt)}
                        aria-label={`Bayar di depan ${debt.name}`}
                        title="Bayar di depan / atur sisa tenor"
                        className="p-2 text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg"
                      >
                        <CalendarCheck2 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditDebt(debt)}
                      aria-label={`Ubah ${debt.name}`}
                      className="p-2 text-[#52635B] bg-[#F6F8F7] hover:bg-[#EEF2F0] rounded-lg"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteDebt(debt)}
                      aria-label={`Hapus ${debt.name}`}
                      className="p-2 text-[#52635B] bg-[#F6F8F7] hover:text-[#991B1B] hover:bg-[#FEE2E2] rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E0E6E3] bg-[#F9FBFA] text-xs text-[#52635B]">
                  <th className="py-3 px-5 text-left font-medium">Nama & Kategori</th>
                  <th className="py-3 px-3 text-left font-medium">Jatuh Tempo</th>
                  <th className="py-3 px-3 text-right font-medium">Bunga</th>
                  <th className="py-3 px-3 text-right font-medium">Cicilan / bln</th>
                  <th className="py-3 px-3 text-right font-medium">Sisa Pokok</th>
                  <th className="py-3 px-3 text-left font-medium">Status Bulan Ini</th>
                  <th className="py-3 px-5 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F0]">
                {filteredDebts.map((debt) => {
                  const paidRecord = paymentByDebtId.get(debt.id);
                  const isPaidFull = debt.status === 'lunas' || debt.principalRemaining <= 0;
                  const isPaidMonth = Boolean(paidRecord);
                  const isPrepaidSchedule = !isPaidFull && isDebtPrepaidForPeriod(debt, selectedPeriodKey);
                  const isPrepaid = !isPaidMonth && isPrepaidSchedule;
                  const remainingMonths = getRemainingMonthsCount(debt, isPaidMonth);

                  return (
                    <tr key={debt.id} className="hover:bg-[#F9FBFA] transition-colors">
                      <td className="py-3.5 px-5 min-w-[200px]">
                        <p className="font-medium text-[#111C18]">{debt.name}</p>
                        <p className="text-xs text-[#73847C] mt-0.5">
                          {DEBT_CATEGORY_LABELS[debt.category]}
                          {debt.notes ? ` · ${debt.notes}` : ''}
                        </p>
                        {getTenorRangeLabel(debt) && (
                          <p className="text-[11px] text-[#52635B] mt-0.5 font-mono tabular-nums">
                            {getTenorRangeLabel(debt)}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-[#52635B] whitespace-nowrap">
                        Tgl <span className="font-mono tabular-nums">{debt.dueDay}</span>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#52635B] whitespace-nowrap">
                        <span>{debt.annualInterestRate.toFixed(1)}%</span>
                        <span className="block text-[10px] font-sans text-[#73847C]">
                          {debt.interestType === 'flat' ? 'Flat' : 'Efektif'}
                          {(debt.adminFeeMonthly ?? 0) > 0
                            ? ` · +${formatIDR(debt.adminFeeMonthly ?? 0)} admin`
                            : ''}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-[#0F5132]">
                          {formatIDR(debt.monthlyPayment)}
                        </span>
                        {remainingMonths > 0 && !isPaidFull && (
                          <span className="block text-[10px] font-sans text-[#73847C]">
                            Sisa {remainingMonths}x angsuran
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-[#111C18] whitespace-nowrap">
                        {formatIDR(debt.principalRemaining)}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {isPaidFull ? (
                          <span className="text-xs font-medium text-[#0F5132]">
                            Lunas Penuh
                          </span>
                        ) : isPaidMonth && isPrepaidSchedule ? (
                          <div className="text-xs">
                            <span className="font-medium text-[#0F5132]">Lunas · Di Depan</span>
                            <span className="block text-[10px] text-[#73847C]">
                              Mulai {formatShortDateID(debt.tenorStartDate)}
                            </span>
                          </div>
                        ) : isPaidMonth ? (
                          <div className="text-xs">
                            <span className="font-medium text-[#0F5132]">Lunas Bulan Ini</span>
                            {paidRecord && paidRecord.extraAmount > 0 && (
                              <span className="block text-[#73847C] font-mono tabular-nums">
                                +{formatIDR(paidRecord.extraAmount)} ekstra
                              </span>
                            )}
                          </div>
                        ) : isPrepaid ? (
                          <div className="text-xs">
                            <span className="font-medium text-[#0F5132]">Dibayar di Depan</span>
                            <span className="block text-[10px] text-[#73847C]">
                              Mulai {formatShortDateID(debt.tenorStartDate)}
                            </span>
                          </div>
                        ) : debt.paymentPriority === 'ditunda' ? (
                          <div className="text-xs">
                            <span className="font-medium text-[#52635B]">Ditunda Sementara</span>
                            {debt.deferredReason && (
                              <span className="block text-[10px] text-[#73847C] max-w-[160px] truncate">
                                {debt.deferredReason}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-[#92400E]">
                            Menunggu Pembayaran
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {!isPaidFull && !isPaidMonth && (
                            <button
                              type="button"
                              onClick={() => onPayDebt(debt)}
                              aria-label={`Tandai lunas ${debt.name}`}
                              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                                isPrepaid
                                  ? 'text-[#52635B] bg-[#EEF2F0] hover:bg-[#E0E6E3]'
                                  : 'text-white bg-[#0F5132] hover:bg-[#0B3E26]'
                              }`}
                            >
                              {isPrepaid ? 'Opsional' : 'Bayar'}
                            </button>
                          )}
                          {isPaidMonth && paidRecord && (
                            <button
                              type="button"
                              onClick={() => onUndoPayment(paidRecord)}
                              aria-label={`Batalkan pembayaran ${debt.name}`}
                              title="Batalkan pembayaran bulan ini"
                              className="p-1.5 text-[#52635B] hover:text-[#111C18] hover:bg-[#EEF2F0] rounded-lg transition-colors"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                          )}
                          {onAdjustPrepaid && !isPaidFull && (
                            <button
                              type="button"
                              onClick={() => onAdjustPrepaid(debt)}
                              aria-label={`Bayar di depan ${debt.name}`}
                              title="Bayar di depan / atur sisa tenor"
                              className="p-1.5 text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg transition-colors"
                            >
                              <CalendarCheck2 className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onEditDebt(debt)}
                            aria-label={`Ubah ${debt.name}`}
                            className="p-1.5 text-[#52635B] hover:text-[#111C18] hover:bg-[#EEF2F0] rounded-lg transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteDebt(debt)}
                            aria-label={`Hapus ${debt.name}`}
                            className="p-1.5 text-[#52635B] hover:text-[#991B1B] hover:bg-[#FEE2E2] rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>

      {/* Payment Log for Selected Month */}
      {periodPayments.length > 0 && (
        <section className="bg-white border border-[#E0E6E3] rounded-xl p-6">
          <h3 className="text-base font-semibold text-[#111C18] mb-1">
            Riwayat Pembayaran {formatPeriodLabel(selectedPeriodKey, true)}
          </h3>
          <p className="text-xs text-[#52635B] mb-4">
            Catatan cicilan yang sudah ditandai lunas pada bulan ini
          </p>
          <div className="divide-y divide-[#EEF2F0]">
            {periodPayments.map((p) => (
              <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-medium text-[#111C18]">{p.debtName}</p>
                  <p className="text-xs text-[#73847C]">
                    Dibayar {p.paidDate}
                    {p.note ? ` · ${p.note}` : ''}
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <p className="font-medium text-[#0F5132]">
                    {formatIDR(p.amountPaid + p.extraAmount)}
                  </p>
                  {p.extraAmount > 0 && (
                    <p className="text-xs text-[#73847C]">
                      Termasuk ekstra {formatIDR(p.extraAmount)}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
