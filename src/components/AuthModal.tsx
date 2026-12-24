import { ChangeEvent, FormEvent, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Download,
  FileSpreadsheet,
  Lock,
  LogIn,
  LogOut,
  Trash2,
  Unlock,
  Upload,
  UserRound,
  X,
} from 'lucide-react';
import {
  CURRENT_SCHEMA_VERSION,
  DebtItem,
  OCCUPATION_LABELS,
  PaymentRecord,
  TransactionRecord,
  UserSettings,
  WalletItem,
} from '../types';
import {
  buildDebtsCsv,
  buildTransactionsCsv,
  NormalizedBackup,
  validateAndNormalizeBackup,
} from '../utils/exportImport';
import {
  clearPinLock,
  isValidPinFormat,
  savePinLock,
  StoredPinConfig,
} from '../utils/pinLock';
import { useBackdropClose } from '../hooks/useBackdropClose';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthModalProps {
  open: boolean;
  user: User | null;
  debts: DebtItem[];
  payments: PaymentRecord[];
  wallets: WalletItem[];
  transactions: TransactionRecord[];
  settings: UserSettings;
  pinConfig: StoredPinConfig | null;
  onClose: () => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onLoadSampleData?: () => Promise<void>;
  onImportBackup: (backup: NormalizedBackup) => Promise<void>;
  onDeleteAllData: () => Promise<void>;
  onPinConfigChange: (config: StoredPinConfig | null) => void;
  onLockNow: () => void;
  onOpenOnboarding?: () => void;
}

function downloadTextFile(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AuthModal({
  open,
  user,
  debts,
  payments,
  wallets,
  transactions,
  settings,
  pinConfig,
  onClose,
  onSignIn,
  onSignOut,
  onLoadSampleData,
  onImportBackup,
  onDeleteAllData,
  onPinConfigChange,
  onLockNow,
  onOpenOnboarding,
}: AuthModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const backdropClose = useBackdropClose(onClose);

  // PIN form state
  const [showPinForm, setShowPinForm] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [idleMinutes, setIdleMinutes] = useState(pinConfig?.idleMinutes ?? 10);

  // Two-step delete all state
  const [showDeleteAll, setShowDeleteAll] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAll, setDeletingAll] = useState(false);

  if (!open) return null;

  const dateStamp = new Date().toISOString().slice(0, 10);

  const handleExportSyncJson = () => {
    const payload = {
      schemaVersion: String(CURRENT_SCHEMA_VERSION),
      exportedAt: new Date().toISOString(),
      source: 'lunasi-web',
      settings,
      debts,
      payments,
      wallets,
      transactions,
    };
    downloadTextFile(
      JSON.stringify(payload, null, 2),
      `lunasi-sync-${dateStamp}.json`,
      'application/json',
    );
    setStatusMsg({ kind: 'ok', text: 'File cadangan JSON berhasil diunduh.' });
  };

  const handleExportDebtsCsv = () => {
    downloadTextFile(
      buildDebtsCsv(debts),
      `lunasi-hutang-${dateStamp}.csv`,
      'text/csv;charset=utf-8;',
    );
    setStatusMsg({ kind: 'ok', text: 'Daftar hutang berhasil diekspor ke CSV.' });
  };

  const handleExportTxCsv = () => {
    downloadTextFile(
      buildTransactionsCsv(transactions),
      `lunasi-transaksi-${dateStamp}.csv`,
      'text/csv;charset=utf-8;',
    );
    setStatusMsg({ kind: 'ok', text: 'Riwayat transaksi berhasil diekspor ke CSV.' });
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2_000_000) {
      setStatusMsg({ kind: 'err', text: 'Ukuran file terlalu besar (maksimal 2 MB).' });
      return;
    }

    setImporting(true);
    setStatusMsg(null);
    try {
      const text = await file.text();
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        setStatusMsg({ kind: 'err', text: 'Isi file bukan format JSON yang valid.' });
        return;
      }
      const res = validateAndNormalizeBackup(raw);
      if (res.ok === false) {
        setStatusMsg({ kind: 'err', text: res.error });
        return;
      }
      await onImportBackup(res.data);
      setStatusMsg({
        kind: 'ok',
        text: `Berhasil mengimpor ${res.data.debts.length} hutang, ${res.data.wallets.length} dompet, dan ${res.data.transactions.length} transaksi.`,
      });
    } catch {
      setStatusMsg({ kind: 'err', text: 'Gagal mengimpor data. Pastikan file valid.' });
    } finally {
      setImporting(false);
    }
  };

  const handleSavePin = async (e: FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    if (!isValidPinFormat(pinInput)) {
      setStatusMsg({ kind: 'err', text: 'PIN harus berupa 4 sampai 6 angka.' });
      return;
    }
    if (pinInput !== pinConfirm) {
      setStatusMsg({ kind: 'err', text: 'Konfirmasi PIN tidak cocok.' });
      return;
    }
    try {
      const cfg = await savePinLock(pinInput, idleMinutes);
      onPinConfigChange(cfg);
      setPinInput('');
      setPinConfirm('');
      setShowPinForm(false);
      setStatusMsg({ kind: 'ok', text: 'Kunci PIN lokal diaktifkan.' });
    } catch {
      setStatusMsg({ kind: 'err', text: 'Gagal menyimpan PIN lokal di browser ini.' });
    }
  };

  const handleRemovePin = () => {
    clearPinLock();
    onPinConfigChange(null);
    setShowPinForm(false);
    setStatusMsg({ kind: 'ok', text: 'Kunci PIN lokal dinonaktifkan.' });
  };

  const handleConfirmDeleteAll = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'HAPUS' || deletingAll) return;
    setDeletingAll(true);
    setStatusMsg(null);
    try {
      await onDeleteAllData();
      setDeleteConfirmText('');
      setShowDeleteAll(false);
      onClose();
    } catch {
      setStatusMsg({ kind: 'err', text: 'Gagal menghapus seluruh data. Silakan coba lagi.' });
    } finally {
      setDeletingAll(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      {...backdropClose}
    >
      <div className="w-full max-w-md max-h-[90vh] bg-white border border-[#E0E6E3] rounded-xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E0E6E3] shrink-0">
          <h2 id="auth-modal-title" className="text-lg font-semibold text-[#111C18]">
            {user ? 'Akun, Data & Keamanan' : 'Masuk & Pengaturan'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog akun"
            className="p-2 text-[#52635B] hover:text-[#111C18] rounded-lg hover:bg-[#EEF2F0]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {statusMsg && (
            <div
              role="status"
              className={`px-3.5 py-2.5 text-xs rounded-lg ${
                statusMsg.kind === 'ok'
                  ? 'text-[#0F5132] bg-[#E6F2EC]'
                  : 'text-[#991B1B] bg-[#FEE2E2]'
              }`}
            >
              {statusMsg.text}
            </div>
          )}

          {user ? (
            <>
              <div className="flex items-center gap-3.5 pb-4 border-b border-[#EEF2F0]">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName ?? 'Profil pengguna'}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border border-[#E0E6E3]"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-[#E6F2EC] text-[#0F5132] flex items-center justify-center font-semibold text-base">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111C18] truncate">
                    {user.displayName || 'Pengguna Lunasi'}
                  </p>
                  <p className="text-xs text-[#52635B] truncate">{user.email}</p>
                  <p className="text-xs text-[#0F5132] mt-0.5">
                    {settings.age && settings.age > 0
                      ? `Usia ${settings.age} th · ${OCCUPATION_LABELS[settings.occupationStatus ?? 'karyawan']}`
                      : 'Cloud sync aktif lintas perangkat'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center bg-[#F6F8F7] rounded-lg p-3.5">
                <div>
                  <p className="text-lg font-mono font-semibold tabular-nums text-[#111C18]">
                    {debts.length}
                  </p>
                  <p className="text-[11px] text-[#52635B]">Hutang</p>
                </div>
                <div>
                  <p className="text-lg font-mono font-semibold tabular-nums text-[#111C18]">
                    {wallets.length}
                  </p>
                  <p className="text-[11px] text-[#52635B]">Dompet</p>
                </div>
                <div>
                  <p className="text-lg font-mono font-semibold tabular-nums text-[#111C18]">
                    {transactions.length}
                  </p>
                  <p className="text-[11px] text-[#52635B]">Transaksi</p>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-3 pb-4 border-b border-[#EEF2F0]">
              <p className="text-sm text-[#52635B] leading-relaxed">
                Masuk dengan Google agar seluruh data hutang, dompet, transaksi chat, dan pengingat otomatis tersimpan aman di cloud lintas perangkat.
              </p>
              <button
                type="button"
                onClick={async () => {
                  await onSignIn();
                  onClose();
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg transition-colors"
              >
                <LogIn className="w-4 h-4" />
                Masuk dengan Google
              </button>
            </div>
          )}

          {/* Profil & Setup Awal */}
          {onOpenOnboarding && (
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg transition-colors"
            >
              <UserRound className="w-3.5 h-3.5" />
              Ubah Profil & Ulangi Setup Awal
            </button>
          )}

          {/* Ekspor & Impor Data */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#73847C]">
              Cadangan & Ekspor
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportSyncJson}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Ekspor JSON
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] disabled:opacity-50 rounded-lg transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                {importing ? 'Mengimpor...' : 'Impor JSON'}
              </button>
              <button
                type="button"
                onClick={handleExportDebtsCsv}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#52635B] bg-[#F6F8F7] hover:bg-[#EEF2F0] rounded-lg transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                CSV Hutang
              </button>
              <button
                type="button"
                onClick={handleExportTxCsv}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#52635B] bg-[#F6F8F7] hover:bg-[#EEF2F0] rounded-lg transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                CSV Transaksi
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
              aria-label="Pilih file cadangan JSON Lunasi"
            />
            <PWAInstallButton />
          </div>

          {/* Keamanan Lokal (PIN) */}
          <div className="pt-4 border-t border-[#EEF2F0] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#73847C]">
                Kunci PIN Lokal
              </p>
              <span className="text-[11px] font-medium text-[#0F5132]">
                {pinConfig ? `Aktif · auto ${pinConfig.idleMinutes} mnt` : 'Nonaktif'}
              </span>
            </div>

            {!showPinForm ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIdleMinutes(pinConfig?.idleMinutes ?? 10);
                    setShowPinForm(true);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" />
                  {pinConfig ? 'Ubah PIN' : 'Pasang PIN'}
                </button>
                {pinConfig && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onLockNow();
                        onClose();
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg transition-colors"
                    >
                      Kunci Sekarang
                    </button>
                    <button
                      type="button"
                      onClick={handleRemovePin}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#991B1B] bg-[#FEE2E2]/70 hover:bg-[#FEE2E2] rounded-lg transition-colors"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      Hapus
                    </button>
                  </>
                )}
              </div>
            ) : (
              <form onSubmit={handleSavePin} className="space-y-3 bg-[#F6F8F7] rounded-lg p-3.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="set-pin-1" className="block text-[11px] font-medium text-[#52635B] mb-1">
                      PIN Baru (4–6 angka)
                    </label>
                    <input
                      id="set-pin-1"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                      placeholder="••••"
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D4DCD8] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="set-pin-2" className="block text-[11px] font-medium text-[#52635B] mb-1">
                      Ulangi PIN
                    </label>
                    <input
                      id="set-pin-2"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={pinConfirm}
                      onChange={(e) => setPinConfirm(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                      placeholder="••••"
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D4DCD8] rounded-lg"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <label htmlFor="set-pin-idle" className="text-[#52635B]">
                    Kunci otomatis saat diam:
                  </label>
                  <select
                    id="set-pin-idle"
                    value={idleMinutes}
                    onChange={(e) => setIdleMinutes(Number(e.target.value))}
                    className="px-2 py-1 text-xs bg-white border border-[#D4DCD8] rounded-md"
                  >
                    <option value={5}>5 menit</option>
                    <option value={10}>10 menit</option>
                    <option value={15}>15 menit</option>
                    <option value={30}>30 menit</option>
                  </select>
                </div>
                <p className="text-[11px] text-[#73847C]">
                  PIN disimpan sebagai hash SHA-256 bersalt di perangkat ini, bukan teks polos.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPinForm(false)}
                    className="px-3 py-1.5 text-xs font-medium text-[#52635B] hover:bg-[#EEF2F0] rounded-lg"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg"
                  >
                    Simpan PIN
                  </button>
                </div>
              </form>
            )}
          </div>

          {user && (
            <div className="pt-4 border-t border-[#EEF2F0] space-y-2.5">
              {debts.length === 0 && onLoadSampleData && (
                <button
                  type="button"
                  onClick={async () => {
                    await onLoadSampleData();
                    onClose();
                  }}
                  className="w-full px-4 py-2.5 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg transition-colors"
                >
                  Muat Contoh Data Lengkap
                </button>
              )}

              <button
                type="button"
                onClick={async () => {
                  await onSignOut();
                  onClose();
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Keluar dari Akun
              </button>

              {!showDeleteAll ? (
                <button
                  type="button"
                  onClick={() => setShowDeleteAll(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-[#991B1B] hover:bg-[#FEE2E2]/60 rounded-lg transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus Semua Data Akun
                </button>
              ) : (
                <div className="p-3.5 bg-[#FEE2E2]/60 rounded-lg space-y-2.5">
                  <p className="text-xs text-[#991B1B] leading-relaxed">
                    Tindakan ini akan menghapus seluruh hutang, dompet, pembayaran, transaksi, dan pengaturan akun Anda secara permanen. Ketik <strong>HAPUS</strong> untuk konfirmasi.
                  </p>
                  <input
                    type="text"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder="Ketik HAPUS"
                    aria-label="Ketik HAPUS untuk konfirmasi penghapusan seluruh data"
                    className="w-full px-3 py-2 text-xs bg-white border border-[#991B1B]/30 rounded-lg"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowDeleteAll(false);
                        setDeleteConfirmText('');
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-[#52635B] hover:bg-white rounded-lg"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={deleteConfirmText.trim().toUpperCase() !== 'HAPUS' || deletingAll}
                      onClick={handleConfirmDeleteAll}
                      className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#991B1B] hover:bg-[#7F1D1D] disabled:opacity-45 rounded-lg"
                    >
                      {deletingAll ? 'Menghapus...' : 'Hapus Permanen'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
