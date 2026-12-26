import { useEffect, useState } from 'react';
import { Bell, CalendarCheck2, CheckCircle2, Clock3, AlertCircle, MessageSquarePlus } from 'lucide-react';
import {
  AppTab,
  DebtItem,
  DebtReminder,
  ReminderLeadDays,
  UserSettings,
  VALIDATION_LIMITS,
  WalletItem,
} from '../types';
import { formatIDR, formatIDRCompact, formatPeriodLabel, formatShortDateID, getTenorRangeLabel } from '../utils/debtMath';

interface RemindersViewProps {
  reminders: DebtReminder[];
  wallets?: WalletItem[];
  todayTxCount: number;
  settings: UserSettings;
  currentPeriodKey: string;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onPayDebt: (debt: DebtItem) => void;
  onPayWeeklyBatch?: (debts: DebtItem[], walletId: string) => Promise<void> | void;
  onNavigate: (tab: AppTab) => void;
}

const LEAD_LABELS: Record<ReminderLeadDays, string> = {
  0: 'Hari H',
  1: 'H-1',
  3: 'H-3',
  7: 'H-7',
  14: 'H-14',
};

export function RemindersView({
  reminders,
  wallets = [],
  todayTxCount,
  settings,
  currentPeriodKey,
  onUpdateSettings,
  onPayDebt,
  onPayWeeklyBatch,
  onNavigate,
}: RemindersViewProps) {
  const [notifyFeedback, setNotifyFeedback] = useState('');
  const [batchWalletId, setBatchWalletId] = useState(
    () => wallets.find((w) => w.isDefault)?.id || wallets[0]?.id || '',
  );
  const [batchPaying, setBatchPaying] = useState(false);

  useEffect(() => {
    if (!batchWalletId && wallets.length > 0) {
      setBatchWalletId(wallets.find((w) => w.isDefault)?.id || wallets[0].id);
    }
  }, [wallets, batchWalletId]);

  const overdueCount = reminders.filter((r) => r.urgency === 'terlambat').length;
  const dueSoonCount = reminders.filter(
    (r) => r.urgency === 'hari_ini' || r.urgency === 'segera',
  ).length;
  const deferredCount = reminders.filter((r) => r.urgency === 'ditunda').length;
  const prepaidCount = reminders.filter((r) => r.urgency === 'dibayar_depan').length;
  const paidCount = reminders.filter((r) => r.isPaidThisMonth).length;

  const dueThisWeek = reminders.filter(
    (r) =>
      !r.isPaidThisMonth &&
      r.urgency !== 'ditunda' &&
      r.urgency !== 'dibayar_depan' &&
      r.daysUntilDue <= 7,
  );
  const dueThisWeekTotal = dueThisWeek.reduce((s, r) => s + r.debt.monthlyPayment, 0);

  const handleToggleBrowserNotify = async () => {
    setNotifyFeedback('');
    if (settings.browserNotifyEnabled) {
      onUpdateSettings({ browserNotifyEnabled: false });
      return;
    }

    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifyFeedback(
        'Browser ini tidak mendukung notifikasi sistem. Pengingat otomatis dalam aplikasi tetap aktif.',
      );
      return;
    }

    try {
      const result = await Notification.requestPermission();
      if (result === 'granted') {
        onUpdateSettings({ browserNotifyEnabled: true });
        setNotifyFeedback('Notifikasi browser berhasil diaktifkan.');
      } else {
        onUpdateSettings({ browserNotifyEnabled: false });
        setNotifyFeedback(
          'Izin notifikasi belum diberikan. Pengingat otomatis tetap tampil langsung di dalam aplikasi.',
        );
      }
    } catch {
      setNotifyFeedback(
        'Izin notifikasi tidak dapat diminta di jendela ini. Pengingat dalam aplikasi tetap aktif.',
      );
    }
  };

  const handleTestNotification = () => {
    setNotifyFeedback('');
    const nextUnpaid = reminders.find((r) => !r.isPaidThisMonth);
    const bodyText = nextUnpaid
      ? `Tagihan "${nextUnpaid.debt.name}" sebesar ${formatIDR(nextUnpaid.debt.monthlyPayment)} jatuh tempo ${nextUnpaid.dueDateFormatted}.`
      : 'Semua cicilan bulan ini sudah ditandai lunas.';

    if (
      settings.browserNotifyEnabled &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification('Pengingat Lunasi', { body: bodyText });
        setNotifyFeedback('Notifikasi percobaan dikirim ke browser Anda.');
        return;
      } catch {
        // Fallback below
      }
    }
    setNotifyFeedback(`Pratinjau pengingat: ${bodyText}`);
  };

  return (
    <div className="space-y-6">
      {/* Daily Income/Expense Input Reminder Panel */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-[#111C18]">
              Pengingat Harian Input Pengeluaran & Pemasukan
            </h2>
            <p className="text-sm text-[#52635B]">
              {todayTxCount > 0
                ? `Bagus! Anda sudah mencatat ${todayTxCount} transaksi hari ini.`
                : 'Belum ada transaksi yang dicatat hari ini. Aktifkan pengingat harian agar arus kas selalu rapi.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <label className="flex items-center gap-2 text-xs text-[#52635B]">
              Jam pengingat:
              <input
                type="time"
                aria-label="Jam pengingat harian"
                value={settings.dailyReminderTime}
                onChange={(e) => onUpdateSettings({ dailyReminderTime: e.target.value || '20:00' })}
                className="px-2.5 py-1.5 text-sm font-mono border border-[#D4DCD8] rounded-lg text-[#111C18]"
              />
            </label>

            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ dailyReminderEnabled: !settings.dailyReminderEnabled })
              }
              className={`px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                settings.dailyReminderEnabled
                  ? 'bg-[#0F5132] text-white border-[#0F5132]'
                  : 'bg-white text-[#52635B] border-[#D4DCD8]'
              }`}
            >
              {settings.dailyReminderEnabled ? 'Harian Aktif' : 'Harian Nonaktif'}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('dompet')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg whitespace-nowrap"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              Catat Sekarang
            </button>
          </div>
        </div>
      </section>

      {/* Monthly Debt Reminder Configuration Panel */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-[#111C18]">
              Pengingat Otomatis Tagihan Hutang Bulanan
            </h2>
            <p className="text-sm text-[#52635B]">
              Sistem menghitung mundur jatuh tempo setiap cicilan secara otomatis setiap bulan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ remindersEnabled: !settings.remindersEnabled })
              }
              className={`px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                settings.remindersEnabled
                  ? 'bg-[#0F5132] text-white border-[#0F5132]'
                  : 'bg-white text-[#52635B] border-[#D4DCD8] hover:text-[#111C18]'
              }`}
            >
              {settings.remindersEnabled ? 'Pengingat Aktif' : 'Pengingat Nonaktif'}
            </button>

            <button
              type="button"
              onClick={handleToggleBrowserNotify}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                settings.browserNotifyEnabled
                  ? 'bg-[#E6F2EC] text-[#0F5132] border-[#0F5132]/30'
                  : 'bg-white text-[#52635B] border-[#D4DCD8] hover:text-[#111C18]'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              {settings.browserNotifyEnabled ? 'Notifikasi Browser Aktif' : 'Aktifkan Notifikasi Browser'}
            </button>

            <button
              type="button"
              onClick={handleTestNotification}
              className="px-4 py-2 text-xs font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg transition-colors whitespace-nowrap"
            >
              Uji Pengingat
            </button>
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-[#EEF2F0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-sm text-[#111C18] font-medium">
            Ingatkan saya sebelum jatuh tempo:
          </div>
          <div
            className="flex flex-wrap items-center gap-1 p-1 bg-[#EEF2F0] rounded-lg"
            role="group"
            aria-label="Jarak waktu pengingat"
          >
            {VALIDATION_LIMITS.allowedLeadDays.map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => onUpdateSettings({ reminderLeadDays: day })}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  settings.reminderLeadDays === day
                    ? 'bg-white text-[#111C18] shadow-sm'
                    : 'text-[#52635B] hover:text-[#111C18]'
                }`}
              >
                {LEAD_LABELS[day]}
              </button>
            ))}
          </div>
        </div>

        {notifyFeedback && (
          <div
            role="status"
            className="mt-4 px-4 py-3 text-xs text-[#0F5132] bg-[#E6F2EC] rounded-lg"
          >
            {notifyFeedback}
          </div>
        )}
      </section>

      {/* Summary Counts */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E0E6E3] rounded-xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#52635B]">Perlu Dijadwalkan</p>
            <p
              className={`text-2xl font-semibold tabular-nums mt-1 ${
                overdueCount > 0 ? 'text-[#9A5B13]' : 'text-[#111C18]'
              }`}
            >
              {overdueCount}
            </p>
          </div>
          <AlertCircle className={`w-6 h-6 ${overdueCount > 0 ? 'text-[#B45309]' : 'text-[#94A3B8]'}`} />
        </div>

        <div className="bg-white border border-[#E0E6E3] rounded-xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#52635B]">Segera Jatuh Tempo (H-{settings.reminderLeadDays})</p>
            <p
              className={`text-2xl font-semibold tabular-nums mt-1 ${
                dueSoonCount > 0 ? 'text-[#92400E]' : 'text-[#111C18]'
              }`}
            >
              {dueSoonCount}
            </p>
          </div>
          <Clock3 className={`w-6 h-6 ${dueSoonCount > 0 ? 'text-[#92400E]' : 'text-[#94A3B8]'}`} />
        </div>

        <div className="bg-white border border-[#E0E6E3] rounded-xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-[#52635B]">Sudah Lunas Bulan Ini</p>
            <p className="text-2xl font-semibold tabular-nums text-[#0F5132] mt-1">
              {paidCount}
            </p>
          </div>
          <CheckCircle2 className="w-6 h-6 text-[#0F5132]" />
        </div>
      </section>

      {/* Weekly Batch Payment Bar */}
      {dueThisWeek.length > 0 && onPayWeeklyBatch && (
        <section
          data-testid="weekly-batch-pay-bar"
          className="bg-[#E6F2EC] border border-[#0F5132]/25 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-[#0F5132]">
              {dueThisWeek.length} tagihan jatuh tempo ≤ 7 hari ({formatIDR(dueThisWeekTotal)})
            </p>
            <p className="text-xs text-[#52635B]">
              Lunasi seluruh cicilan mendesak minggu ini dalam sekali klik dan langsung sinkron ke saldo dompet.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
            {wallets.length > 0 && (
              <select
                aria-label="Dompet sumber bayar tagihan minggu ini"
                value={batchWalletId}
                onChange={(e) => setBatchWalletId(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-[#D4DCD8] rounded-lg text-[#111C18]"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({formatIDRCompact(w.balance)})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              data-testid="pay-weekly-batch-btn"
              disabled={batchPaying}
              onClick={async () => {
                setBatchPaying(true);
                try {
                  await onPayWeeklyBatch(
                    dueThisWeek.map((r) => r.debt),
                    batchWalletId,
                  );
                } finally {
                  setBatchPaying(false);
                }
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              {batchPaying ? 'Memproses...' : `Bayar Semua Minggu Ini (${dueThisWeek.length})`}
            </button>
          </div>
        </section>
      )}

      {/* Chronological Reminder Schedule */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E0E6E3] flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-[#111C18]">
              Jadwal Tagihan {formatPeriodLabel(currentPeriodKey, true)}
            </h3>
            <p className="text-xs text-[#52635B] mt-0.5">
              Satu per satu saja — utamakan tagihan utama lebih dulu
              {prepaidCount > 0 ? ` · ${prepaidCount} dibayar di depan` : ''}
              {deferredCount > 0 ? ` · ${deferredCount} hutang ditunda dengan tenang` : ''}
            </p>
          </div>
          <CalendarCheck2 className="w-5 h-5 text-[#52635B]" />
        </div>

        {reminders.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#52635B]">
            Belum ada jadwal tagihan aktif untuk bulan ini.
          </div>
        ) : (
          <div className="divide-y divide-[#EEF2F0]">
            {reminders.map((r) => {
              const badgeLabel =
                r.urgency === 'lunas'
                  ? 'Sudah dibayar'
                  : r.urgency === 'dibayar_depan'
                  ? `Sudah dibayar di depan · mulai lagi ${formatShortDateID(r.debt.tenorStartDate) || 'bulan depan'}`
                  : r.urgency === 'ditunda'
                  ? 'Ditunda sementara · menunggu hutang utama selesai'
                  : r.urgency === 'terlambat'
                  ? `Lewat ${Math.abs(r.daysUntilDue)} hari · atur ulang pelan-pelan`
                  : r.urgency === 'hari_ini'
                  ? 'Jatuh tempo hari ini'
                  : r.urgency === 'segera'
                  ? `Segera · ${r.daysUntilDue} hari lagi`
                  : `${r.daysUntilDue} hari lagi`;

              const textTone =
                r.urgency === 'lunas' || r.urgency === 'dibayar_depan'
                  ? 'text-[#0F5132]'
                  : r.urgency === 'ditunda'
                  ? 'text-[#52635B]'
                  : r.urgency === 'terlambat'
                  ? 'text-[#9A5B13]'
                  : r.urgency === 'hari_ini' || r.urgency === 'segera'
                  ? 'text-[#92400E]'
                  : 'text-[#52635B]';

              return (
                <div
                  key={r.debt.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#F9FBFA] transition-colors"
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-[#111C18]">{r.debt.name}</p>
                    <p className="text-xs text-[#52635B]">
                      Jatuh tempo {r.dueDateFormatted}
                      <span aria-hidden="true"> · </span>
                      <span className={`font-medium ${textTone}`}>{badgeLabel}</span>
                    </p>
                    {getTenorRangeLabel(r.debt) && (
                      <p className="text-[11px] text-[#73847C] font-mono tabular-nums">
                        {getTenorRangeLabel(r.debt)}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right font-mono tabular-nums">
                      <p className="text-sm font-semibold text-[#111C18]">
                        {formatIDR(r.debt.monthlyPayment)}
                      </p>
                      <p className="text-xs text-[#73847C]">
                        Sisa {formatIDR(r.debt.principalRemaining)}
                      </p>
                    </div>

                    {!r.isPaidThisMonth ? (
                      <button
                        type="button"
                        onClick={() => onPayDebt(r.debt)}
                        className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                          r.urgency === 'ditunda' || r.urgency === 'dibayar_depan'
                            ? 'text-[#52635B] bg-[#EEF2F0] hover:bg-[#E0E6E3]'
                            : 'text-white bg-[#0F5132] hover:bg-[#0B3E26]'
                        }`}
                      >
                        {r.urgency === 'ditunda' || r.urgency === 'dibayar_depan'
                          ? 'Bayar Opsional'
                          : 'Bayar Sekarang'}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5132] min-w-[96px] justify-end">
                        <CheckCircle2 className="w-4 h-4" />
                        Lunas
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
