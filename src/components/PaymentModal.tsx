import { FormEvent, useEffect, useState } from 'react';
import { ShieldCheck, Wallet, X } from 'lucide-react';
import { DebtItem, WalletItem } from '../types';
import { formatIDR, formatIDRCompact, formatPeriodLabel, getTodayDateStr, parseNumericInput } from '../utils/debtMath';
import { useBackdropClose } from '../hooks/useBackdropClose';
import { NO_DEDUCT_NOTE_TAG } from '../utils/prepaidMath';
import { PAYMENT_RULE_MAP, resolveEarlyPaymentRule } from '../utils/paymentRules';
import { RupiahInput } from './RupiahInput';

interface PaymentModalProps {
  open: boolean;
  debt: DebtItem | null;
  wallets: WalletItem[];
  periodKey: string;
  onClose: () => void;
  onConfirm: (payload: {
    debt: DebtItem;
    periodKey: string;
    amountPaid: number;
    extraAmount: number;
    paidDate: string;
    note: string;
    walletId: string;
    skipDebtDeduction?: boolean;
    sinkingFundAmount?: number;
    sinkingFundTargetWalletId?: string;
  }) => Promise<void>;
}

export function PaymentModal({
  open,
  debt,
  wallets,
  periodKey,
  onClose,
  onConfirm,
}: PaymentModalProps) {
  const [amountPaid, setAmountPaid] = useState(0);
  const [extraAmount, setExtraAmount] = useState(0);
  const [paidDate, setPaidDate] = useState(getTodayDateStr());
  const [walletId, setWalletId] = useState('');
  const [note, setNote] = useState('');
  const [skipDebtDeduction, setSkipDebtDeduction] = useState(false);

  // SeaBank Pinjam "Dana Tampung" sinking fund bucket state
  const [parkSinkingFund, setParkSinkingFund] = useState(false);
  const [sinkingFundAmount, setSinkingFundAmount] = useState(0);
  const [sinkingTargetWalletId, setSinkingTargetWalletId] = useState('');

  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const backdropClose = useBackdropClose(onClose);

  useEffect(() => {
    if (!open || !debt) return;
    setAmountPaid(Math.round(Math.min(debt.monthlyPayment, debt.principalRemaining)));
    setExtraAmount(0);
    setPaidDate(getTodayDateStr());
    const defaultWallet = wallets.find((w) => w.isDefault) ?? wallets[0];
    setWalletId(defaultWallet?.id ?? '');
    setNote('');
    setSkipDebtDeduction(false);
    setParkSinkingFund(false);
    setSinkingFundAmount(0);

    const existingTampung = wallets.find(
      (w) => w.id !== defaultWallet?.id && /tampung|tabung|seabank|darurat/i.test(w.name),
    ) ?? wallets.find((w) => w.id !== defaultWallet?.id);
    setSinkingTargetWalletId(existingTampung?.id ?? '__auto_create__');
    setError('');
  }, [open, debt, wallets]);

  if (!open || !debt) return null;

  const providerRule = resolveEarlyPaymentRule(debt);
  const ruleMeta = PAYMENT_RULE_MAP[providerRule];
  const baseNum = Math.max(0, Math.round(amountPaid));
  const extraNum = providerRule === 'monthly_or_full' && extraAmount < Math.max(0, debt.principalRemaining - baseNum)
    ? extraAmount
    : Math.max(0, Math.round(extraAmount));

  const totalPay = baseNum + extraNum;
  const effectiveSinking =
    providerRule === 'monthly_or_full' && parkSinkingFund && !skipDebtDeduction && walletId
      ? Math.max(0, Math.round(sinkingFundAmount))
      : 0;
  const projectedBalance = skipDebtDeduction
    ? debt.principalRemaining
    : Math.max(0, debt.principalRemaining - totalPay);

  const selectedWallet = wallets.find((w) => w.id === walletId);
  const walletInsufficient = Boolean(
    !skipDebtDeduction && selectedWallet && totalPay + effectiveSinking > selectedWallet.balance,
  );

  const applyMultiplier = (mult: number) => {
    const baseInstall = Math.round(Math.min(debt.monthlyPayment, debt.principalRemaining));
    const totalTarget = Math.min(debt.principalRemaining, baseInstall * mult);
    setAmountPaid(baseInstall);
    setExtraAmount(Math.max(0, Math.round(totalTarget - baseInstall)));
  };

  const applyFullPayoff = () => {
    const baseInstall = Math.round(Math.min(debt.monthlyPayment, debt.principalRemaining));
    setAmountPaid(baseInstall);
    setExtraAmount(Math.max(0, Math.round(debt.principalRemaining - baseInstall)));
    setParkSinkingFund(false);
    setSinkingFundAmount(0);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (baseNum <= 0) {
      setError('Nominal cicilan harus lebih dari Rp 0.');
      return;
    }
    if (
      providerRule === 'monthly_or_full' &&
      !skipDebtDeduction &&
      extraNum > 0 &&
      projectedBalance > 0
    ) {
      setError(
        'Pinjaman ini tidak menerima bayar ekstra parsial. Pilih 1× Cicilan (+ sisihkan ke Dana Tampung) atau Lunasi Total sekaligus.',
      );
      return;
    }

    setError('');
    setSaving(true);
    const trimmedNote = note.trim();
    const finalNote = skipDebtDeduction
      ? [trimmedNote.replace(NO_DEDUCT_NOTE_TAG, '').trim(), NO_DEDUCT_NOTE_TAG]
          .filter(Boolean)
          .join(' ')
          .slice(0, 200)
      : trimmedNote.slice(0, 200);
    try {
      await onConfirm({
        debt,
        periodKey,
        amountPaid: baseNum,
        extraAmount: skipDebtDeduction ? 0 : extraNum,
        paidDate,
        note: finalNote,
        walletId: skipDebtDeduction ? '' : walletId,
        skipDebtDeduction,
        sinkingFundAmount: effectiveSinking,
        sinkingFundTargetWalletId: effectiveSinking > 0 ? sinkingTargetWalletId : undefined,
      });
      onClose();
    } catch {
      setError('Gagal mencatat pembayaran. Silakan coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const sinkWallets = wallets.filter((w) => w.id !== walletId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
      {...backdropClose}
    >
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white border border-[#E0E6E3] rounded-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E0E6E3]">
          <div>
            <h2 id="payment-modal-title" className="text-lg font-semibold text-[#111C18]">
              Catat Pembayaran
            </h2>
            <p className="text-xs text-[#52635B] mt-0.5">
              {debt.name} · {formatPeriodLabel(periodKey, true)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog pembayaran"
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

          <div className="flex items-center justify-between py-3 px-4 bg-[#F6F8F7] rounded-lg text-sm">
            <span className="text-[#52635B]">Sisa pokok saat ini</span>
            <span className="font-mono font-semibold tabular-nums text-[#111C18]">
              {formatIDR(debt.principalRemaining)}
            </span>
          </div>

          {providerRule !== 'flexible' && (
            <div className="px-3.5 py-2.5 rounded-lg bg-[#E6F2EC]/70 border border-[#0F5132]/20 text-xs text-[#111C18] space-y-1">
              <p className="font-semibold text-[#0F5132] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                Aturan Penyedia: {ruleMeta.label}
              </p>
              <p className="text-[#52635B] leading-relaxed">{ruleMeta.description}</p>
            </div>
          )}

          <div>
            <label htmlFor="pay-amount" className="block text-sm font-medium text-[#111C18] mb-1.5">
              Nominal Cicilan Pokok (Rp)
            </label>
            <RupiahInput
              id="pay-amount"
              value={amountPaid}
              onValueChange={setAmountPaid}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>

          <div>
            <label htmlFor="pay-extra" className="block text-sm font-medium text-[#111C18] mb-1.5">
              Tambahan Ekstra (Rp, opsional)
            </label>
            <RupiahInput
              id="pay-extra"
              value={extraAmount}
              disabled={providerRule === 'monthly_or_full' && projectedBalance > 0 && extraAmount === 0}
              onValueChange={setExtraAmount}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {providerRule === 'multi_month' && (
                <>
                  {[1, 2, 3].map((mult) => (
                    <button
                      key={mult}
                      type="button"
                      onClick={() => applyMultiplier(mult)}
                      className="px-2.5 py-1 text-[11px] font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-md transition-colors"
                    >
                      {mult}× Cicilan ({formatIDRCompact(Math.min(debt.principalRemaining, debt.monthlyPayment * mult))})
                    </button>
                  ))}
                </>
              )}

              {providerRule === 'monthly_or_full' && (
                <button
                  type="button"
                  onClick={() => {
                    setAmountPaid(Math.round(Math.min(debt.monthlyPayment, debt.principalRemaining)));
                    setExtraAmount(0);
                  }}
                  className="px-2.5 py-1 text-[11px] font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-md transition-colors"
                >
                  1× Cicilan ({formatIDRCompact(debt.monthlyPayment)})
                </button>
              )}

              {providerRule === 'flexible' &&
                [100_000, 250_000, 500_000].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setExtraAmount((prev) => prev + val)}
                    className="px-2.5 py-1 text-[11px] font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-md transition-colors"
                  >
                    +{val / 1000}rb
                  </button>
                ))}

              {projectedBalance > 0 && (
                <button
                  type="button"
                  onClick={applyFullPayoff}
                  className="px-2.5 py-1 text-[11px] font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-md transition-colors"
                >
                  {providerRule === 'monthly_or_full' ? 'Lunasi Total' : 'Lunasi Penuh'}
                </button>
              )}
              {extraNum > 0 && (
                <button
                  type="button"
                  onClick={() => setExtraAmount(0)}
                  className="px-2 py-1 text-[11px] text-[#73847C] hover:text-[#111C18] rounded-md"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* SeaBank Pinjam Sinking Fund ("Dana Tampung") option */}
          {providerRule === 'monthly_or_full' && !skipDebtDeduction && projectedBalance > 0 && wallets.length > 0 && (
            <div className="rounded-lg border border-[#E0E6E3] bg-[#F9FBFA] p-3.5 space-y-2.5">
              <label className="flex items-start gap-2 text-xs text-[#111C18] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={parkSinkingFund}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setParkSinkingFund(checked);
                    if (checked && sinkingFundAmount === 0) {
                      setSinkingFundAmount(500_000);
                    }
                  }}
                  className="accent-[#0F5132] w-3.5 h-3.5 mt-0.5 shrink-0"
                />
                <span>
                  <strong>Sisihkan dana ke Kantong Tampung</strong> (transfer antar dompet agar dana ekstra berkumpul sampai siap Lunasi Total)
                </span>
              </label>

              {parkSinkingFund && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label htmlFor="sink-amount" className="block text-[11px] text-[#52635B] mb-1">
                      Nominal Ditabung (Rp)
                    </label>
                    <RupiahInput
                      id="sink-amount"
                      value={sinkingFundAmount}
                      onValueChange={setSinkingFundAmount}
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums border border-[#D4DCD8] rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="sink-wallet" className="block text-[11px] text-[#52635B] mb-1">
                      Kantong Tujuan
                    </label>
                    <select
                      id="sink-wallet"
                      value={sinkingTargetWalletId}
                      onChange={(e) => setSinkingTargetWalletId(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-[#D4DCD8] rounded-lg bg-white text-[#111C18]"
                    >
                      {sinkWallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({formatIDRCompact(w.balance)})
                        </option>
                      ))}
                      <option value="__auto_create__">+ Buat Kantong "Dana Tampung"</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <label htmlFor="pay-date" className="block text-sm font-medium text-[#111C18] mb-1.5">
              Tanggal Bayar
            </label>
            <input
              id="pay-date"
              type="date"
              value={paidDate}
              onChange={(e) => setPaidDate(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>

          <div>
            <label htmlFor="pay-wallet" className="block text-sm font-medium text-[#111C18] mb-1.5">
              Sumber Dana Dompet
            </label>
            <select
              id="pay-wallet"
              value={skipDebtDeduction ? '' : walletId}
              disabled={skipDebtDeduction}
              onChange={(e) => setWalletId(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4DCD8] rounded-lg bg-white text-[#111C18] disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            >
              <option value="">Jangan potong saldo dompet</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({formatIDR(w.balance)})
                </option>
              ))}
            </select>
            {walletInsufficient && (
              <p className="mt-1 text-xs text-[#92400E]">
                Saldo {selectedWallet?.name} kurang dari total keluar ({formatIDR(totalPay + effectiveSinking)}); saldo akan disesuaikan ke Rp 0.
              </p>
            )}
            <label className="mt-2.5 flex items-start gap-2 text-xs text-[#52635B] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={skipDebtDeduction}
                onChange={(e) => setSkipDebtDeduction(e.target.checked)}
                className="accent-[#0F5132] w-3.5 h-3.5 mt-0.5 shrink-0"
              />
              <span>
                Sudah terbayar di luar / di depan — <strong className="text-[#111C18]">jangan potong sisa hutang</strong> maupun saldo dompet
              </span>
            </label>
          </div>

          <div>
            <label htmlFor="pay-note" className="block text-sm font-medium text-[#111C18] mb-1.5">
              Catatan (opsional)
            </label>
            <input
              id="pay-note"
              type="text"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Transfer m-banking"
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4DCD8] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>

          <div className="pt-3 border-t border-[#E0E6E3] space-y-1.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-[#52635B]">Sisa hutang setelah bayar</span>
              <span className="font-mono font-semibold tabular-nums text-[#0F5132]">
                {formatIDR(projectedBalance)}
              </span>
            </div>
            {effectiveSinking > 0 && (
              <div className="flex items-center justify-between text-xs text-[#52635B]">
                <span className="inline-flex items-center gap-1">
                  <Wallet className="w-3.5 h-3.5 text-[#0F5132]" />
                  Disisihkan ke Dana Tampung
                </span>
                <span className="font-mono font-semibold text-[#0F5132] tabular-nums">
                  +{formatIDR(effectiveSinking)}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#52635B] hover:bg-[#EEF2F0] rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-60 rounded-lg whitespace-nowrap"
            >
              {saving ? 'Menyimpan...' : 'Tandai Lunas'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
