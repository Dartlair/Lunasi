import { ChangeEvent, FormEvent, KeyboardEvent as ReactKeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeftRight,
  Banknote,
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Send,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  TransactionRecord,
  TransactionType,
  TX_TYPE_LABELS,
  WALLET_TYPE_LABELS,
  WalletItem,
  WalletType,
} from '../types';
import { formatAxisIDR, formatIDR, formatIDRCompact, getTodayDateStr, toPeriodKey } from '../utils/debtMath';
import {
  parseIndonesianChatTransaction,
  parseMultiLineChatTransactions,
} from '../utils/chatParser';
import {
  buildCsvImportPreview,
  CsvColumnMapping,
  guessCsvMapping,
  parseCsvText,
  toCsvTransactionPayloads,
} from '../utils/csvImport';
import {
  buildRecurringTransactionPayload,
  getRecurringDueState,
  loadRecurringTemplates,
  RecurringTransactionTemplate,
  saveRecurringTemplates,
} from '../utils/recurringTransactions';
import { BANK_YIELD_PRESETS, calculateDailyInterestBreakdown } from '../utils/dailyInterest';
import type { SpendingSnapshot } from '../utils/planningMath';
import { DailyInterestCard } from './DailyInterestCard';
import { RupiahInput } from './RupiahInput';
import { useBackdropClose } from '../hooks/useBackdropClose';

interface WalletChatViewProps {
  wallets: WalletItem[];
  transactions: TransactionRecord[];
  spending: SpendingSnapshot;
  persistenceKey?: string;
  isDark?: boolean;
  onSaveWallet: (
    wallet: Omit<WalletItem, 'ownerId' | 'createdAt' | 'updatedAt'>,
    isEdit: boolean,
  ) => Promise<void>;
  onDeleteWallet: (wallet: WalletItem) => Promise<void>;
  onAddTransaction: (
    tx: Omit<TransactionRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    options?: { markInterestDate?: string },
  ) => Promise<void>;
  onAddTransactionsBatch?: (
    txs: Omit<TransactionRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[],
    successLabel?: string,
  ) => Promise<void>;
  onEditTransaction: (
    tx: TransactionRecord,
    patch: { amount: number; category: string; description: string; txDate: string },
  ) => Promise<void>;
  onDeleteTransaction: (tx: TransactionRecord) => Promise<void>;
}

const EXAMPLE_PROMPTS = [
  'aku baru beli makanan seharga 50ribu pake gopay',
  'bunga harian seabank 921',
  'aku baru gajian senilai 12 juta masuk bca',
  'transfer 500rb dari bca ke gopay',
  'kopi 25rb pake gopay\nmakan siang 45rb pake bca',
];

const SPEND_CAT_COLORS_LIGHT = ['#0F5132', '#2D6A4F', '#40916C', '#52B788', '#B45309', '#64748B'];
const SPEND_CAT_COLORS_DARK = ['#2FA872', '#42C48A', '#6ED9A6', '#95E3BD', '#F59E0B', '#94A3B8'];

export function WalletChatView({
  wallets,
  transactions,
  spending,
  persistenceKey = 'local-preview',
  isDark = false,
  onSaveWallet,
  onDeleteWallet,
  onAddTransaction,
  onAddTransactionsBatch,
  onEditTransaction,
  onDeleteTransaction,
}: WalletChatViewProps) {
  const [chatInput, setChatInput] = useState('');
  const [txFilter, setTxFilter] = useState<'semua' | TransactionType>('semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [savingTx, setSavingTx] = useState(false);

  // Override fields for live detected preview (single-line)
  const [manualWalletId, setManualWalletId] = useState<string>('');
  const [manualType, setManualType] = useState<TransactionType | ''>('');

  // Recurring monthly templates state
  const [recurringList, setRecurringList] = useState<RecurringTransactionTemplate[]>(() =>
    loadRecurringTemplates(persistenceKey),
  );
  const hydratedRecKeyRef = useRef(persistenceKey);
  const [showRecurring, setShowRecurring] = useState(false);
  const [recTitle, setRecTitle] = useState('');
  const [recType, setRecType] = useState<'pengeluaran' | 'pemasukan'>('pengeluaran');
  const [recAmount, setRecAmount] = useState(0);
  const [recCategory, setRecCategory] = useState('Tagihan');
  const [recDay, setRecDay] = useState(1);
  const [recWalletId, setRecWalletId] = useState(
    () => wallets.find((w) => w.isDefault)?.id || wallets[0]?.id || '',
  );
  const [savingRecurring, setSavingRecurring] = useState(false);

  // CSV Import modal state
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvRawText, setCsvRawText] = useState('');
  const [csvWalletId, setCsvWalletId] = useState(
    () => wallets.find((w) => w.isDefault)?.id || wallets[0]?.id || '',
  );
  const [csvMapping, setCsvMapping] = useState<CsvColumnMapping>({
    dateCol: 0,
    descCol: 1,
    amountCol: 2,
    typeCol: -1,
    debitCol: -1,
    creditCol: -1,
  });
  const [importingCsv, setImportingCsv] = useState(false);

  // Wallet modal state
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<WalletItem | null>(null);
  const [deletingWallet, setDeletingWallet] = useState<WalletItem | null>(null);
  const [wName, setWName] = useState('');
  const [wType, setWType] = useState<WalletType>('bank');
  const [wBalance, setWBalance] = useState(0);
  const [wHint, setWHint] = useState('');
  const [wDefault, setWDefault] = useState(false);
  const [wYieldRate, setWYieldRate] = useState('');
  const [wTaxRate, setWTaxRate] = useState('20');
  const [wError, setWError] = useState('');

  // Transaction edit modal state
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [txAmount, setTxAmount] = useState(0);
  const [txCategory, setTxCategory] = useState('');
  const [txDesc, setTxDesc] = useState('');
  const [txDate, setTxDate] = useState('');
  const [txError, setTxError] = useState('');
  const [savingEditTx, setSavingEditTx] = useState(false);

  const walletModalBackdrop = useBackdropClose(() => setWalletModalOpen(false));
  const deleteWalletBackdrop = useBackdropClose(() => setDeletingWallet(null));
  const editTxBackdrop = useBackdropClose(() => setEditingTx(null));
  const csvModalBackdrop = useBackdropClose(() => setCsvModalOpen(false));

  useEffect(() => {
    if (hydratedRecKeyRef.current !== persistenceKey) {
      hydratedRecKeyRef.current = persistenceKey;
      setRecurringList(loadRecurringTemplates(persistenceKey));
    }
  }, [persistenceKey]);

  useEffect(() => {
    saveRecurringTemplates(persistenceKey, recurringList);
  }, [persistenceKey, recurringList]);

  useEffect(() => {
    if (!recWalletId && wallets.length > 0) {
      setRecWalletId(wallets.find((w) => w.isDefault)?.id || wallets[0].id);
    }
    if (!csvWalletId && wallets.length > 0) {
      setCsvWalletId(wallets.find((w) => w.isDefault)?.id || wallets[0].id);
    }
  }, [wallets, recWalletId, csvWalletId]);

  const parsedMulti = useMemo(
    () => parseMultiLineChatTransactions(chatInput, wallets),
    [chatInput, wallets],
  );
  const isMultiLineMode = chatInput.includes('\n') || parsedMulti.length > 1;
  const validMultiLines = useMemo(
    () => parsedMulti.filter((p) => p.valid),
    [parsedMulti],
  );

  const parsed = useMemo(
    () => parseIndonesianChatTransaction(chatInput, wallets),
    [chatInput, wallets],
  );

  const parsedCsvTable = useMemo(() => parseCsvText(csvRawText), [csvRawText]);
  const csvPreviewRows = useMemo(
    () => (parsedCsvTable.rows.length > 0 ? buildCsvImportPreview(parsedCsvTable, csvMapping) : []),
    [parsedCsvTable, csvMapping],
  );

  const currentPeriodKey = useMemo(() => toPeriodKey(new Date()), []);
  const recurringStatuses = useMemo(
    () => recurringList.map((tpl) => getRecurringDueState(tpl)),
    [recurringList],
  );
  const dueRecurring = useMemo(
    () =>
      recurringStatuses.filter(
        (st) => st.template.enabled && st.dueState === 'jatuh_tempo',
      ),
    [recurringStatuses],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (csvModalOpen) setCsvModalOpen(false);
      else if (deletingWallet) setDeletingWallet(null);
      else if (editingTx) setEditingTx(null);
      else if (walletModalOpen) setWalletModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [csvModalOpen, deletingWallet, editingTx, walletModalOpen]);

  const effectiveType: TransactionType = manualType || parsed.type;
  const effectiveWalletId = manualWalletId || parsed.walletId;
  const effectiveWallet = wallets.find((w) => w.id === effectiveWalletId) ?? wallets[0];

  const totalBank = wallets
    .filter((w) => w.type === 'bank')
    .reduce((s, w) => s + w.balance, 0);
  const totalEwallet = wallets
    .filter((w) => w.type === 'ewallet')
    .reduce((s, w) => s + w.balance, 0);
  const totalCash = wallets
    .filter((w) => w.type === 'cash')
    .reduce((s, w) => s + w.balance, 0);
  const totalLiquid = totalBank + totalEwallet + totalCash;

  const todayStr = getTodayDateStr();
  const todayCount = transactions.filter((t) => t.txDate === todayStr).length;
  const totalIn = transactions
    .filter((t) => t.type === 'pemasukan')
    .reduce((s, t) => s + t.amount, 0);
  const totalOut = transactions
    .filter((t) => t.type === 'pengeluaran')
    .reduce((s, t) => s + t.amount, 0);

  const linkedTxCountByWallet = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of transactions) {
      map.set(t.walletId, (map.get(t.walletId) ?? 0) + 1);
      if (t.type === 'transfer' && t.targetWalletId) {
        map.set(t.targetWalletId, (map.get(t.targetWalletId) ?? 0) + 1);
      }
    }
    return map;
  }, [transactions]);

  const filteredTx = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...transactions]
      .sort((a, b) => b.txDate.localeCompare(a.txDate))
      .filter((t) => {
        if (txFilter !== 'semua' && t.type !== txFilter) return false;
        if (q) {
          const hay = `${t.description} ${t.category} ${t.walletName} ${t.rawInput}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      });
  }, [transactions, txFilter, searchQuery]);

  const chartColors = {
    grid: isDark ? '#26332E' : '#E8ECEA',
    tick: isDark ? '#A1B0A9' : '#52635B',
    tickStrong: isDark ? '#E9F0EC' : '#111C18',
    tooltipBg: isDark ? '#141C19' : '#FFFFFF',
    tooltipBorder: isDark ? '#31423B' : '#E0E6E3',
    tooltipText: isDark ? '#E9F0EC' : '#111C18',
  };
  const catColors = isDark ? SPEND_CAT_COLORS_DARK : SPEND_CAT_COLORS_LIGHT;

  const todayBarColor =
    spending.todayStatus === 'melebihi'
      ? '#991B1B'
      : spending.todayStatus === 'mendekati'
      ? '#B45309'
      : '#0F5132';

  const todayStatusLabel =
    spending.todayStatus === 'melebihi'
      ? 'Melebihi batas harian'
      : spending.todayStatus === 'mendekati'
      ? 'Mendekati batas harian'
      : 'Masih aman';

  const commitTransactions = async (
    payloads: Omit<TransactionRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[],
    successLabel?: string,
  ) => {
    if (payloads.length === 0) return;
    if (onAddTransactionsBatch) {
      await onAddTransactionsBatch(payloads, successLabel);
    } else {
      for (const tx of payloads) {
        await onAddTransaction(tx);
      }
    }
  };

  const handleChatSubmit = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (savingTx || wallets.length === 0) return;

    if (isMultiLineMode) {
      if (validMultiLines.length === 0) return;
      setSavingTx(true);
      try {
        const payloads = validMultiLines.map((item) => ({
          type: item.type,
          amount: item.amount,
          category: item.category,
          walletId: item.walletId,
          walletName: item.walletName,
          targetWalletId: item.type === 'transfer' ? item.targetWalletId : '',
          description: item.description,
          rawInput: item.rawInput.slice(0, 240),
          txDate: item.txDate,
        }));
        await commitTransactions(
          payloads,
          `${payloads.length} transaksi dari chat berhasil dicatat.`,
        );
        setChatInput('');
        setManualType('');
        setManualWalletId('');
      } finally {
        setSavingTx(false);
      }
      return;
    }

    if (!parsed.valid || !effectiveWallet) return;
    setSavingTx(true);
    try {
      await onAddTransaction({
        type: effectiveType,
        amount: parsed.amount,
        category: parsed.category,
        walletId: effectiveWallet.id,
        walletName: effectiveWallet.name,
        targetWalletId: effectiveType === 'transfer' ? parsed.targetWalletId : '',
        description: parsed.description,
        rawInput: chatInput.trim().slice(0, 240),
        txDate: parsed.txDate,
      });
      setChatInput('');
      setManualType('');
      setManualWalletId('');
    } finally {
      setSavingTx(false);
    }
  };

  const handleChatKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !isMultiLineMode) {
      e.preventDefault();
      void handleChatSubmit();
    }
  };

  const handleAddRecurringTemplate = (e: FormEvent) => {
    e.preventDefault();
    if (!recTitle.trim() || recAmount <= 0 || !recWalletId) return;
    const next: RecurringTransactionTemplate = {
      id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: recTitle.trim(),
      type: recType,
      amount: Math.round(recAmount),
      category: recCategory.trim() || (recType === 'pemasukan' ? 'Gaji' : 'Tagihan'),
      walletId: recWalletId,
      dayOfMonth: Math.min(31, Math.max(1, recDay)),
      enabled: true,
      lastRecordedPeriod: '',
    };
    setRecurringList((prev) => [next, ...prev]);
    setRecTitle('');
    setRecAmount(0);
  };

  const handleRecordRecurring = async (templates: RecurringTransactionTemplate[]) => {
    if (savingRecurring || templates.length === 0) return;
    const payloads = templates
      .map((tpl) => ({
        tplId: tpl.id,
        payload: buildRecurringTransactionPayload(tpl, wallets),
      }))
      .filter(
        (x): x is { tplId: string; payload: NonNullable<typeof x.payload> } =>
          Boolean(x.payload),
      );
    if (payloads.length === 0) return;

    setSavingRecurring(true);
    try {
      await commitTransactions(
        payloads.map((p) => p.payload),
        payloads.length === 1
          ? `Transaksi rutin "${payloads[0].payload.description}" dicatat.`
          : `${payloads.length} transaksi rutin bulan ini dicatat.`,
      );
      const recordedIds = new Set(payloads.map((p) => p.tplId));
      setRecurringList((prev) =>
        prev.map((item) =>
          recordedIds.has(item.id)
            ? { ...item, lastRecordedPeriod: currentPeriodKey }
            : item,
        ),
      );
    } finally {
      setSavingRecurring(false);
    }
  };

  const handleCsvTextUpdate = (text: string) => {
    setCsvRawText(text);
    const parsedTable = parseCsvText(text);
    if (parsedTable.headers.length > 0) {
      setCsvMapping(guessCsvMapping(parsedTable.headers));
    }
  };

  const handleCsvFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    handleCsvTextUpdate(text);
    e.target.value = '';
  };

  const handleImportCsvRows = async () => {
    const targetWallet = wallets.find((w) => w.id === csvWalletId) ?? wallets[0];
    if (!targetWallet || csvPreviewRows.length === 0 || importingCsv) return;
    setImportingCsv(true);
    try {
      const payloads = toCsvTransactionPayloads(
        csvPreviewRows,
        targetWallet.id,
        targetWallet.name,
      );
      await commitTransactions(
        payloads,
        `${payloads.length} mutasi CSV berhasil diimpor ke ${targetWallet.name}.`,
      );
      setCsvModalOpen(false);
      setCsvRawText('');
    } finally {
      setImportingCsv(false);
    }
  };

  const openAddWallet = () => {
    setEditingWallet(null);
    setWName('');
    setWType('bank');
    setWBalance(0);
    setWHint('');
    setWDefault(wallets.length === 0);
    setWYieldRate('');
    setWTaxRate('20');
    setWError('');
    setWalletModalOpen(true);
  };

  const openEditWallet = (wallet: WalletItem) => {
    setEditingWallet(wallet);
    setWName(wallet.name);
    setWType(wallet.type);
    setWBalance(Math.round(wallet.balance));
    setWHint(wallet.accountHint);
    setWDefault(wallet.isDefault);
    setWYieldRate((wallet.annualYieldRate ?? 0) > 0 ? String(wallet.annualYieldRate) : '');
    setWTaxRate(String(wallet.interestTaxRate ?? 20));
    setWError('');
    setWalletModalOpen(true);
  };

  const handleWalletSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!wName.trim()) {
      setWError('Nama dompet wajib diisi.');
      return;
    }
    const bal = Math.max(0, Math.round(wBalance));
    const parsedYield = Number(wYieldRate.replace(',', '.'));
    const safeYield = Number.isFinite(parsedYield) ? Math.min(50, Math.max(0, parsedYield)) : 0;
    const parsedTax = Number(wTaxRate.replace(',', '.'));
    const safeTax = Number.isFinite(parsedTax) ? Math.min(50, Math.max(0, parsedTax)) : 20;
    await onSaveWallet(
      {
        id: editingWallet?.id ?? '',
        name: wName.trim(),
        type: wType,
        balance: bal,
        accountHint: wHint.trim(),
        isDefault: wDefault,
        annualYieldRate: wType === 'bank' ? safeYield : 0,
        interestTaxRate: wType === 'bank' ? safeTax : 20,
        lastInterestDate: editingWallet?.lastInterestDate ?? '',
      },
      Boolean(editingWallet),
    );
    setWalletModalOpen(false);
  };

  const openEditTx = (tx: TransactionRecord) => {
    setEditingTx(tx);
    setTxAmount(Math.round(tx.amount));
    setTxCategory(tx.category);
    setTxDesc(tx.description);
    setTxDate(tx.txDate);
    setTxError('');
  };

  const handleEditTxSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;
    const amount = Math.round(txAmount);
    if (amount <= 0) {
      setTxError('Nominal transaksi harus lebih dari Rp 0.');
      return;
    }
    if (!txDesc.trim()) {
      setTxError('Deskripsi transaksi wajib diisi.');
      return;
    }
    setSavingEditTx(true);
    setTxError('');
    try {
      await onEditTransaction(editingTx, {
        amount,
        category: txCategory.trim() || 'Lainnya',
        description: txDesc.trim(),
        txDate: txDate || editingTx.txDate,
      });
      setEditingTx(null);
    } catch {
      setTxError('Gagal menyimpan perubahan transaksi.');
    } finally {
      setSavingEditTx(false);
    }
  };

  const WalletIcon = ({ type }: { type: WalletType }) => {
    if (type === 'bank') return <Building2 className="w-4 h-4 text-[#0F5132]" />;
    if (type === 'ewallet') return <Smartphone className="w-4 h-4 text-[#0F5132]" />;
    return <Banknote className="w-4 h-4 text-[#0F5132]" />;
  };

  const deletingWalletTxCount = deletingWallet
    ? linkedTxCountByWallet.get(deletingWallet.id) ?? 0
    : 0;

  return (
    <div className="space-y-6">
      {/* Total Saldo Dompet Summary */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-1.5">
            <p className="text-sm text-[#52635B]">
              Total saldo dompet aktif · {wallets.length} akun
            </p>
            <h2
              data-testid="total-wallet-balance"
              className="text-4xl font-bold tabular-nums tracking-tight text-[#111C18]"
            >
              {formatIDR(totalLiquid)}
            </h2>
            <p className="text-xs text-[#52635B]">
              Pemasukan tercatat{' '}
              <span className="tabular-nums font-semibold text-[#0F5132]">
                {formatIDR(totalIn)}
              </span>{' '}
              · Pengeluaran tercatat{' '}
              <span className="tabular-nums font-semibold text-[#991B1B]">
                {formatIDR(totalOut)}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
            <button
              type="button"
              data-testid="open-csv-import-btn"
              onClick={() => setCsvModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Impor Mutasi CSV
            </button>
            <button
              type="button"
              onClick={openAddWallet}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Tambah Dompet
            </button>
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-[#EEF2F0] grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#E6F2EC] flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4 text-[#0F5132]" />
            </div>
            <div>
              <p className="text-xs text-[#52635B]">Rekening Bank</p>
              <p className="text-lg font-semibold tabular-nums text-[#111C18]">
                {formatIDR(totalBank)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#E6F2EC] flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4 text-[#0F5132]" />
            </div>
            <div>
              <p className="text-xs text-[#52635B]">E-Wallet</p>
              <p className="text-lg font-semibold tabular-nums text-[#111C18]">
                {formatIDR(totalEwallet)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#E6F2EC] flex items-center justify-center shrink-0">
              <Banknote className="w-4 h-4 text-[#0F5132]" />
            </div>
            <div>
              <p className="text-xs text-[#52635B]">Uang Tunai (Cash)</p>
              <p className="text-lg font-semibold tabular-nums text-[#111C18]">
                {formatIDR(totalCash)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Pemasukan Bunga Harian (SeaBank & Bank Digital) */}
      <DailyInterestCard
        wallets={wallets}
        transactions={transactions}
        onRecordInterest={async (tx, markInterestDate) => {
          await onAddTransaction(tx, { markInterestDate });
        }}
        onOpenEditWallet={openEditWallet}
      />

      {/* Progres Budget Harian & Ringkasan Kategori Bulan Ini */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-5 bg-white border border-[#E0E6E3] rounded-xl p-6 flex flex-col justify-between gap-5">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-[#111C18]">
              Progres Budget Hari Ini
            </h3>
            <p className="text-xs text-[#52635B]">
              Perbandingan pengeluaran aktual hari ini dengan batas budget harian sehat.
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <span
                data-testid="today-expense-value"
                className="text-2xl font-bold font-mono tabular-nums text-[#111C18]"
              >
                {formatIDR(spending.todayExpense)}
              </span>
              <span className="text-xs text-[#52635B] font-mono tabular-nums">
                dari {formatIDR(spending.dailyBudgetLimit)}
              </span>
            </div>

            <div className="w-full h-2.5 bg-[#EEF2F0] rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, spending.todayUsagePercent)}%`,
                  backgroundColor: todayBarColor,
                }}
              />
            </div>

            <div className="flex items-center justify-between text-xs">
              <span
                className={`font-medium ${
                  spending.todayStatus === 'melebihi'
                    ? 'text-[#991B1B]'
                    : spending.todayStatus === 'mendekati'
                    ? 'text-[#92400E]'
                    : 'text-[#0F5132]'
                }`}
              >
                {todayStatusLabel} ({spending.todayUsagePercent}%)
              </span>
              <span className="font-mono tabular-nums text-[#52635B]">
                {spending.todayRemaining >= 0
                  ? `Sisa ${formatIDR(spending.todayRemaining)}`
                  : `Lewat ${formatIDR(Math.abs(spending.todayRemaining))}`}
              </span>
            </div>
          </div>

          <div className="pt-4 border-t border-[#EEF2F0] grid grid-cols-2 gap-4 text-xs">
            <div>
              <p className="text-[#52635B]">Masuk Bulan Ini</p>
              <p className="text-sm font-mono font-semibold tabular-nums text-[#0F5132] mt-0.5">
                {formatIDR(spending.monthIncome)}
              </p>
            </div>
            <div>
              <p className="text-[#52635B]">Keluar Bulan Ini</p>
              <p className="text-sm font-mono font-semibold tabular-nums text-[#991B1B] mt-0.5">
                {formatIDR(spending.monthExpense)}
              </p>
            </div>
          </div>
        </div>

        <div className="xl:col-span-7 bg-white border border-[#E0E6E3] rounded-xl p-6 flex flex-col">
          <div className="mb-3">
            <h3 className="text-base font-semibold text-[#111C18]">
              Pengeluaran Bulan Ini per Kategori
            </h3>
            <p className="text-xs text-[#52635B] mt-0.5">
              Membantu memantau pos terbesar agar arus kas tetap sehat.
            </p>
          </div>

          {spending.expenseByCategory.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-8 text-xs text-[#73847C]">
              Belum ada catatan pengeluaran pada bulan ini.
            </div>
          ) : (
            <div className="flex-1 min-h-[190px] w-full">
              <ResponsiveContainer width="100%" height={Math.max(180, spending.expenseByCategory.slice(0, 6).length * 36)}>
                <BarChart
                  data={spending.expenseByCategory.slice(0, 6)}
                  layout="vertical"
                  margin={{ top: 4, right: 32, left: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} horizontal={false} />
                  <XAxis
                    type="number"
                    tickFormatter={(v) => formatAxisIDR(Number(v))}
                    tick={{ fontSize: 11, fill: chartColors.tick, fontFamily: 'IBM Plex Mono' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="category"
                    tick={{ fontSize: 12, fill: chartColors.tickStrong }}
                    axisLine={false}
                    tickLine={false}
                    width={105}
                  />
                  <Tooltip
                    formatter={(value: unknown) => [formatIDR(Number(value ?? 0)), 'Pengeluaran']}
                    contentStyle={{
                      borderRadius: 10,
                      border: `1px solid ${chartColors.tooltipBorder}`,
                      fontSize: 12,
                      backgroundColor: chartColors.tooltipBg,
                      color: chartColors.tooltipText,
                    }}
                    labelStyle={{ color: chartColors.tooltipText }}
                    itemStyle={{ color: chartColors.tooltipText }}
                  />
                  <Bar dataKey="amount" radius={[0, 6, 6, 0]} barSize={18} isAnimationActive={false}>
                    {spending.expenseByCategory.slice(0, 6).map((entry, idx) => (
                      <Cell key={entry.category} fill={catColors[idx % catColors.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Catat via Chat (Single & Multi-Line Autodetect) */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#111C18]">
              Catat Cepat via Chat
            </h3>
            <p className="text-xs text-[#52635B] mt-0.5">
              Ketik satu atau beberapa baris transaksi sekaligus (Shift+Enter / tempel teks). Nominal, jenis, kategori, dan dompet terdeteksi otomatis.
            </p>
          </div>
          <span className="text-xs text-[#52635B] whitespace-nowrap">
            Hari ini: <strong className="text-[#111C18]">{todayCount}</strong> catatan
          </span>
        </div>

        <form onSubmit={handleChatSubmit} className="space-y-3">
          <div className="flex items-start gap-2">
            <div className="relative flex-1 min-w-0">
              <textarea
                rows={isMultiLineMode ? Math.min(6, Math.max(2, parsedMulti.length + 1)) : 2}
                aria-label="Ketik transaksi seperti chat"
                data-testid="chat-input-box"
                value={chatInput}
                onKeyDown={handleChatKeyDown}
                onChange={(e) => {
                  setChatInput(e.target.value);
                  setManualType('');
                  setManualWalletId('');
                }}
                placeholder='Contoh: "kopi 25ribu pake gopay" atau tempel beberapa baris sekaligus'
                className="w-full pl-4 pr-9 py-2.5 text-sm border border-[#D4DCD8] rounded-lg bg-[#F9FBFA] focus:bg-white text-[#111C18] focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132] resize-y"
              />
              {chatInput && (
                <button
                  type="button"
                  onClick={() => {
                    setChatInput('');
                    setManualType('');
                    setManualWalletId('');
                  }}
                  aria-label="Bersihkan teks chat"
                  className="p-1 text-[#73847C] hover:text-[#111C18] absolute right-2.5 top-2.5 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              data-testid="chat-submit-btn"
              disabled={
                savingTx ||
                wallets.length === 0 ||
                (isMultiLineMode ? validMultiLines.length === 0 : !parsed.valid)
              }
              aria-label="Simpan transaksi dari chat"
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">
                {savingTx
                  ? 'Menyimpan...'
                  : isMultiLineMode
                  ? `Catat (${validMultiLines.length})`
                  : 'Catat'}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {EXAMPLE_PROMPTS.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => {
                  setChatInput(ex);
                  setManualType('');
                  setManualWalletId('');
                }}
                className="px-2.5 py-1 text-xs text-[#52635B] bg-[#F6F8F7] hover:bg-[#EEF2F0] hover:text-[#111C18] rounded-md transition-colors text-left"
              >
                {ex.includes('\n') ? 'Contoh multi-baris (2 transaksi)' : ex}
              </button>
            ))}
          </div>

          {/* Multi-Line Live Preview */}
          {isMultiLineMode && chatInput.trim().length >= 3 && (
            <div
              data-testid="chat-multiline-preview"
              className="mt-2 p-4 bg-[#F6F8F7] rounded-lg space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#111C18]">
                  Pratinjau Multi-Baris ({validMultiLines.length}/{parsedMulti.length} valid)
                </span>
                <span className="font-mono tabular-nums text-[#0F5132] font-semibold">
                  Total {formatIDR(validMultiLines.reduce((s, r) => s + r.amount, 0))}
                </span>
              </div>
              <div className="divide-y divide-[#E0E6E3] border border-[#E0E6E3] bg-white rounded-lg overflow-hidden">
                {parsedMulti.map((row, idx) => (
                  <div
                    key={`${row.rawInput}-${idx}`}
                    className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      {row.valid ? (
                        <>
                          <p className="font-medium text-[#111C18] truncate">{row.description}</p>
                          <p className="text-[11px] text-[#73847C]">
                            {TX_TYPE_LABELS[row.type]} · {row.category} · {row.walletName}
                          </p>
                        </>
                      ) : (
                        <p className="text-[#92400E] truncate">
                          Baris {idx + 1}: {row.reason || 'Format tidak terbaca'} ({row.rawInput})
                        </p>
                      )}
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-[#111C18] shrink-0">
                      {row.valid ? formatIDR(row.amount) : '—'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Single-Line Live Detection Preview */}
          {!isMultiLineMode && chatInput.trim().length >= 3 && (
            <div className="mt-2 p-4 bg-[#F6F8F7] rounded-lg">
              {parsed.valid ? (
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs text-[#52635B]">
                      Terdeteksi otomatis ·{' '}
                      <span
                        className={`font-semibold ${
                          effectiveType === 'pemasukan'
                            ? 'text-[#0F5132]'
                            : effectiveType === 'transfer'
                            ? 'text-[#1D4ED8]'
                            : 'text-[#991B1B]'
                        }`}
                      >
                        {TX_TYPE_LABELS[effectiveType]}
                      </span>
                      {' · '}
                      <span>{parsed.category}</span>
                      {' · '}
                      <span>{parsed.txDate}</span>
                    </p>
                    <p className="text-sm font-medium text-[#111C18]">
                      {parsed.description}
                      {effectiveType === 'transfer' && parsed.targetWalletName
                        ? ` (${effectiveWallet?.name} → ${parsed.targetWalletName})`
                        : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      aria-label="Ubah jenis transaksi"
                      value={effectiveType}
                      onChange={(e) => setManualType(e.target.value as TransactionType)}
                      className="px-2.5 py-1.5 text-xs bg-white border border-[#D4DCD8] rounded-md text-[#111C18]"
                    >
                      <option value="pengeluaran">Pengeluaran</option>
                      <option value="pemasukan">Pemasukan</option>
                      {wallets.length >= 2 && parsed.targetWalletId && (
                        <option value="transfer">Transfer</option>
                      )}
                    </select>

                    <select
                      aria-label="Ubah dompet transaksi"
                      value={effectiveWalletId}
                      onChange={(e) => setManualWalletId(e.target.value)}
                      className="px-2.5 py-1.5 text-xs bg-white border border-[#D4DCD8] rounded-md text-[#111C18]"
                    >
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>

                    <span
                      data-testid="chat-parsed-amount"
                      className="text-base font-mono font-bold tabular-nums text-[#111C18]"
                    >
                      {formatIDR(parsed.amount)}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#92400E]">{parsed.reason}</p>
              )}
            </div>
          )}
        </form>
      </section>

      {/* Jadwal Rutin Bulanan (Recurring Income/Expense Templates) */}
      <section
        data-testid="recurring-transactions-card"
        className="bg-white border border-[#E0E6E3] rounded-xl overflow-hidden"
      >
        <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setShowRecurring((prev) => !prev)}
            className="flex items-center gap-2.5 text-left"
            aria-expanded={showRecurring}
          >
            <CalendarClock className="w-4 h-4 text-[#0F5132] shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-[#111C18]">
                Jadwal Transaksi Rutin Bulanan
              </h3>
              <p className="text-xs text-[#52635B]">
                {recurringList.length === 0
                  ? 'Simpan Gaji, Kos, WiFi, atau Listrik agar cukup 1-klik catat setiap bulan.'
                  : `${recurringList.length} jadwal tersimpan${dueRecurring.length > 0 ? ` · ${dueRecurring.length} jatuh tempo bulan ini` : ' · bulan ini beres'}`}
              </p>
            </div>
            {showRecurring ? (
              <ChevronUp className="w-4 h-4 text-[#52635B] ml-1" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#52635B] ml-1" />
            )}
          </button>

          <div className="flex items-center gap-2">
            {dueRecurring.length > 0 && (
              <button
                type="button"
                data-testid="recurring-record-all-due"
                disabled={savingRecurring}
                onClick={() => handleRecordRecurring(dueRecurring.map((d) => d.template))}
                className="px-3 py-1.5 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                {savingRecurring ? 'Mencatat...' : `Catat Semua Jatuh Tempo (${dueRecurring.length})`}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowRecurring((prev) => !prev)}
              className="px-3 py-1.5 text-xs font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg whitespace-nowrap"
            >
              {showRecurring ? 'Tutup' : 'Kelola Rutin'}
            </button>
          </div>
        </div>

        {showRecurring && (
          <div className="px-6 pb-6 pt-4 border-t border-[#EEF2F0] space-y-4">
            <form
              onSubmit={handleAddRecurringTemplate}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-[#F9FBFA] border border-[#E0E6E3] rounded-lg p-3.5"
            >
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-[#52635B] mb-1">
                  Nama Rutin
                </label>
                <input
                  type="text"
                  value={recTitle}
                  onChange={(e) => setRecTitle(e.target.value)}
                  placeholder="Mis. Kos / WiFi / Gaji"
                  className="w-full px-3 py-2 text-xs bg-white border border-[#D4DCD8] rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#52635B] mb-1">
                  Jenis
                </label>
                <select
                  value={recType}
                  onChange={(e) => setRecType(e.target.value as 'pengeluaran' | 'pemasukan')}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#D4DCD8] rounded-lg"
                >
                  <option value="pengeluaran">Pengeluaran</option>
                  <option value="pemasukan">Pemasukan</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#52635B] mb-1">
                  Nominal (Rp)
                </label>
                <RupiahInput
                  value={recAmount}
                  onChange={setRecAmount}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-[#D4DCD8] rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#52635B] mb-1">
                  Dompet
                </label>
                <select
                  value={recWalletId}
                  onChange={(e) => setRecWalletId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#D4DCD8] rounded-lg"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-1">
                <label className="block text-[11px] font-medium text-[#52635B] mb-1">
                  Tgl
                </label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={recDay}
                  onChange={(e) => setRecDay(Math.min(31, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-full px-2 py-2 text-xs font-mono tabular-nums bg-white border border-[#D4DCD8] rounded-lg text-center"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={!recTitle.trim() || recAmount <= 0 || !recWalletId}
                  className="w-full px-3 py-2 text-xs font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-45 rounded-lg whitespace-nowrap"
                >
                  + Tambah Jadwal
                </button>
              </div>
            </form>

            {recurringStatuses.length > 0 && (
              <div className="divide-y divide-[#EEF2F0] border border-[#E0E6E3] rounded-lg">
                {recurringStatuses.map(({ template, dueState, daysUntilDue }) => {
                  const walletName = wallets.find((w) => w.id === template.walletId)?.name || 'Dompet';
                  return (
                    <div
                      key={template.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#111C18]">
                          {template.title} ·{' '}
                          <span className="font-mono tabular-nums">{formatIDR(template.amount)}</span>
                        </p>
                        <p className="text-[11px] text-[#73847C]">
                          {template.type === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran'} · {walletName} · Tiap tgl {template.dayOfMonth}
                          {' · '}
                          <span
                            className={
                              dueState === 'sudah_dicatat'
                                ? 'text-[#0F5132] font-medium'
                                : dueState === 'jatuh_tempo'
                                ? 'text-[#92400E] font-medium'
                                : ''
                            }
                          >
                            {dueState === 'sudah_dicatat'
                              ? 'Sudah dicatat bulan ini'
                              : dueState === 'jatuh_tempo'
                              ? 'Jatuh tempo bulan ini'
                              : `${daysUntilDue} hari lagi`}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={dueState === 'sudah_dicatat' || savingRecurring}
                          onClick={() => handleRecordRecurring([template])}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                            dueState === 'sudah_dicatat'
                              ? 'bg-[#E6F2EC] text-[#0F5132] cursor-default'
                              : 'bg-[#0F5132] hover:bg-[#0B3E26] text-white'
                          }`}
                        >
                          {dueState === 'sudah_dicatat' ? 'Tercatat' : 'Catat Sekarang'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Hapus rutin ${template.title}`}
                          onClick={() =>
                            setRecurringList((prev) => prev.filter((r) => r.id !== template.id))
                          }
                          className="p-1.5 text-[#73847C] hover:text-[#991B1B] hover:bg-[#FEE2E2] rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Wallet Accounts Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {wallets.map((w) => (
          <div
            key={w.id}
            className="bg-white border border-[#E0E6E3] rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <WalletIcon type={w.type} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111C18] truncate">{w.name}</p>
                  <p className="text-xs text-[#73847C]">
                    {WALLET_TYPE_LABELS[w.type]}
                    {w.accountHint ? ` · ${w.accountHint}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditWallet(w)}
                  aria-label={`Ubah dompet ${w.name}`}
                  className="p-1.5 text-[#52635B] hover:text-[#111C18] hover:bg-[#EEF2F0] rounded-lg"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeletingWallet(w)}
                  aria-label={`Hapus dompet ${w.name}`}
                  className="p-1.5 text-[#52635B] hover:text-[#991B1B] hover:bg-[#FEE2E2] rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-end justify-between gap-2">
              <div>
                <p className="text-xl font-semibold tabular-nums tracking-tight text-[#111C18]">
                  {formatIDR(w.balance)}
                </p>
                {(w.annualYieldRate ?? 0) > 0 && (
                  <p className="text-[11px] text-[#0F5132] font-mono tabular-nums mt-0.5">
                    {w.annualYieldRate}% p.a. · ~{formatIDR(calculateDailyInterestBreakdown(w.balance, w.annualYieldRate ?? 0, w.interestTaxRate ?? 20).netDaily)}/hari
                  </p>
                )}
              </div>
              {w.isDefault && (
                <span className="text-[11px] font-medium text-[#0F5132]">Utama</span>
              )}
            </div>
          </div>
        ))}
      </section>

      {/* Transaction History */}
      <section className="bg-white border border-[#E0E6E3] rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#E0E6E3] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#73847C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari catatan transaksi..."
              aria-label="Cari transaksi"
              className="w-full pl-9 pr-3 py-2 text-sm border border-[#D4DCD8] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F5132]/20 focus:border-[#0F5132]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EEF2F0] rounded-lg self-start sm:self-auto">
            {(
              [
                ['semua', 'Semua'],
                ['pemasukan', 'Pemasukan'],
                ['pengeluaran', 'Pengeluaran'],
                ['transfer', 'Transfer'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setTxFilter(val)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  txFilter === val
                    ? 'bg-white text-[#111C18] shadow-sm'
                    : 'text-[#52635B] hover:text-[#111C18]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredTx.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-[#52635B]">
              Belum ada transaksi tercatat sesuai filter ini. Coba ketik di kolom chat di atas.
            </p>
            {(txFilter !== 'semua' || searchQuery.trim().length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setTxFilter('semua');
                  setSearchQuery('');
                }}
                className="px-4 py-2 text-xs font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg"
              >
                Reset Filter
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-[#EEF2F0]">
            {filteredTx.map((tx) => (
              <div
                key={tx.id}
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F9FBFA] transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#111C18] truncate">
                    {tx.description}
                  </p>
                  <p className="text-xs text-[#73847C] mt-0.5">
                    {tx.category} · {tx.walletName} · {tx.txDate}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <span
                    className={`text-sm font-mono font-semibold tabular-nums mr-1 ${
                      tx.type === 'pemasukan'
                        ? 'text-[#0F5132]'
                        : tx.type === 'transfer'
                        ? 'text-[#52635B]'
                        : 'text-[#991B1B]'
                    }`}
                  >
                    {tx.type === 'pemasukan' ? '+' : tx.type === 'transfer' ? '' : '-'}
                    {tx.type === 'transfer' && (
                      <ArrowLeftRight className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                    )}
                    {formatIDR(tx.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => openEditTx(tx)}
                    aria-label={`Ubah transaksi ${tx.description}`}
                    className="p-1.5 text-[#73847C] hover:text-[#111C18] hover:bg-[#EEF2F0] rounded-lg transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteTransaction(tx)}
                    aria-label={`Hapus transaksi ${tx.description}`}
                    className="p-1.5 text-[#73847C] hover:text-[#991B1B] hover:bg-[#FEE2E2] rounded-lg transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Wallet Add/Edit Modal */}
      {walletModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wallet-modal-title"
          {...walletModalBackdrop}
        >
          <div className="w-full max-w-md bg-white border border-[#E0E6E3] rounded-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E0E6E3]">
              <h2 id="wallet-modal-title" className="text-base font-semibold text-[#111C18]">
                {editingWallet ? 'Ubah Dompet' : 'Tambah Dompet Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setWalletModalOpen(false)}
                aria-label="Tutup dialog dompet"
                className="p-2 text-[#52635B] hover:text-[#111C18] rounded-lg hover:bg-[#EEF2F0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleWalletSubmit} className="p-6 space-y-4">
              {wError && (
                <div role="alert" className="px-3.5 py-2.5 text-xs text-[#991B1B] bg-[#FEE2E2] rounded-lg">
                  {wError}
                </div>
              )}
              <div>
                <label htmlFor="w-name" className="block text-sm font-medium text-[#111C18] mb-1.5">
                  Nama Dompet / Rekening
                </label>
                <input
                  id="w-name"
                  type="text"
                  maxLength={60}
                  value={wName}
                  onChange={(e) => setWName(e.target.value)}
                  placeholder="Contoh: BCA Utama, OVO, Dompet Tunai"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D4DCD8] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="w-type" className="block text-sm font-medium text-[#111C18] mb-1.5">
                    Jenis
                  </label>
                  <select
                    id="w-type"
                    value={wType}
                    onChange={(e) => setWType(e.target.value as WalletType)}
                    className="w-full px-3 py-2.5 text-sm border border-[#D4DCD8] rounded-lg bg-white"
                  >
                    <option value="bank">Rekening Bank</option>
                    <option value="ewallet">E-Wallet</option>
                    <option value="cash">Uang Tunai</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="w-balance" className="block text-sm font-medium text-[#111C18] mb-1.5">
                    Saldo (Rp)
                  </label>
                  <RupiahInput
                    id="w-balance"
                    value={wBalance}
                    onChange={setWBalance}
                    placeholder="0"
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="w-hint" className="block text-sm font-medium text-[#111C18] mb-1.5">
                  Keterangan Singkat (opsional)
                </label>
                <input
                  id="w-hint"
                  type="text"
                  maxLength={40}
                  value={wHint}
                  onChange={(e) => setWHint(e.target.value)}
                  placeholder="Contoh: Rekening gaji / QRIS harian"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D4DCD8] rounded-lg"
                />
              </div>
              {wType === 'bank' && (
                <div className="rounded-lg border border-[#E0E6E3] bg-[#F6F8F7] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-medium text-[#111C18]">
                      Bunga Harian Tabungan (opsional)
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {BANK_YIELD_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setWYieldRate(String(preset.annualYieldRate));
                            setWTaxRate(String(preset.defaultTaxRate));
                          }}
                          className="px-2 py-0.5 text-[10px] font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="w-yield" className="block text-[11px] text-[#52635B] mb-1">
                        Bunga / Tahun (% p.a.)
                      </label>
                      <input
                        id="w-yield"
                        type="text"
                        inputMode="decimal"
                        value={wYieldRate}
                        onChange={(e) => setWYieldRate(e.target.value.replace(/[^\d.,]/g, ''))}
                        placeholder="Mis. 3.5"
                        className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D4DCD8] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="w-tax" className="block text-[11px] text-[#52635B] mb-1">
                        Pajak Bunga (%)
                      </label>
                      <input
                        id="w-tax"
                        type="text"
                        inputMode="decimal"
                        value={wTaxRate}
                        onChange={(e) => setWTaxRate(e.target.value.replace(/[^\d.,]/g, ''))}
                        placeholder="20"
                        className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D4DCD8] rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              )}
              <label className="flex items-center gap-2 text-sm text-[#111C18] cursor-pointer">
                <input
                  type="checkbox"
                  checked={wDefault}
                  onChange={(e) => setWDefault(e.target.checked)}
                  className="accent-[#0F5132]"
                />
                Jadikan dompet utama untuk input chat otomatis
              </label>
              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#EEF2F0]">
                <button
                  type="button"
                  onClick={() => setWalletModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-[#52635B] hover:bg-[#EEF2F0] rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg"
                >
                  Simpan Dompet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Wallet Delete Confirmation with Linked History Warning */}
      {deletingWallet && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wallet-delete-title"
          {...deleteWalletBackdrop}
        >
          <div className="w-full max-w-sm bg-white border border-[#E0E6E3] rounded-xl p-6 space-y-4">
            <h2 id="wallet-delete-title" className="text-base font-semibold text-[#111C18]">
              Hapus dompet?
            </h2>
            <p className="text-sm text-[#52635B] leading-relaxed">
              Dompet <strong>{deletingWallet.name}</strong> akan dihapus dari daftar akun Anda.
            </p>
            {deletingWalletTxCount > 0 && (
              <div className="px-3.5 py-2.5 text-xs text-[#92400E] bg-[#FEF3C7] rounded-lg">
                Dompet ini terhubung dengan <strong>{deletingWalletTxCount} transaksi</strong>. Riwayat transaksi tidak ikut dihapus, namun tidak bisa lagi menyinkronkan saldo ke dompet ini.
              </div>
            )}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingWallet(null)}
                className="px-4 py-2 text-sm font-medium text-[#52635B] hover:bg-[#EEF2F0] rounded-lg"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = deletingWallet;
                  setDeletingWallet(null);
                  await onDeleteWallet(target);
                }}
                className="px-4 py-2 text-sm font-medium text-white bg-[#991B1B] hover:bg-[#7F1D1D] rounded-lg"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transaction Edit Modal */}
      {editingTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tx-edit-title"
          {...editTxBackdrop}
        >
          <div className="w-full max-w-md bg-white border border-[#E0E6E3] rounded-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E0E6E3]">
              <h2 id="tx-edit-title" className="text-base font-semibold text-[#111C18]">
                Ubah Transaksi
              </h2>
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                aria-label="Tutup dialog ubah transaksi"
                className="p-2 text-[#52635B] hover:text-[#111C18] rounded-lg hover:bg-[#EEF2F0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleEditTxSubmit} className="p-6 space-y-4">
              {txError && (
                <div role="alert" className="px-3.5 py-2.5 text-xs text-[#991B1B] bg-[#FEE2E2] rounded-lg">
                  {txError}
                </div>
              )}
              <p className="text-xs text-[#52635B]">
                {TX_TYPE_LABELS[editingTx.type]} · {editingTx.walletName}. Perubahan nominal akan otomatis menyesuaikan saldo dompet.
              </p>
              <div>
                <label htmlFor="tx-edit-desc" className="block text-sm font-medium text-[#111C18] mb-1.5">
                  Deskripsi
                </label>
                <input
                  id="tx-edit-desc"
                  type="text"
                  maxLength={120}
                  value={txDesc}
                  onChange={(e) => setTxDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D4DCD8] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="tx-edit-amount" className="block text-sm font-medium text-[#111C18] mb-1.5">
                    Nominal (Rp)
                  </label>
                  <RupiahInput
                    id="tx-edit-amount"
                    value={txAmount}
                    onChange={setTxAmount}
                    className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-[#D4DCD8] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="tx-edit-date" className="block text-sm font-medium text-[#111C18] mb-1.5">
                    Tanggal
                  </label>
                  <input
                    id="tx-edit-date"
                    type="date"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-[#D4DCD8] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="tx-edit-cat" className="block text-sm font-medium text-[#111C18] mb-1.5">
                  Kategori
                </label>
                <input
                  id="tx-edit-cat"
                  type="text"
                  maxLength={40}
                  value={txCategory}
                  onChange={(e) => setTxCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D4DCD8] rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#EEF2F0]">
                <button
                  type="button"
                  onClick={() => setEditingTx(null)}
                  className="px-4 py-2 text-sm font-medium text-[#52635B] hover:bg-[#EEF2F0] rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEditTx}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-50 rounded-lg"
                >
                  {savingEditTx ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV Bank / E-Wallet Mutation Import Modal */}
      {csvModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="csv-modal-title"
          {...csvModalBackdrop}
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white border border-[#E0E6E3] rounded-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E0E6E3]">
              <div>
                <h2 id="csv-modal-title" className="text-base font-semibold text-[#111C18]">
                  Impor Mutasi Rekening / E-Wallet (CSV)
                </h2>
                <p className="text-xs text-[#52635B] mt-0.5">
                  Mendukung CSV ekspor BCA, Mandiri, SeaBank, GoPay, dan bank umum pemisah koma (,) atau titik koma (;).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                aria-label="Tutup dialog impor CSV"
                className="p-2 text-[#52635B] hover:text-[#111C18] rounded-lg hover:bg-[#EEF2F0]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg cursor-pointer whitespace-nowrap self-start">
                  <Upload className="w-3.5 h-3.5" />
                  Pilih File .CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvFileUpload}
                    className="hidden"
                  />
                </label>

                <div className="flex items-center gap-2">
                  <label htmlFor="csv-wallet" className="text-xs text-[#52635B] shrink-0">
                    Dompet tujuan:
                  </label>
                  <select
                    id="csv-wallet"
                    value={csvWalletId}
                    onChange={(e) => setCsvWalletId(e.target.value)}
                    className="px-3 py-1.5 text-xs bg-white border border-[#D4DCD8] rounded-lg text-[#111C18]"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({formatIDRCompact(w.balance)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="csv-paste-area" className="block text-xs font-medium text-[#111C18] mb-1.5">
                  Atau tempel langsung isi file CSV mutasi di bawah ini:
                </label>
                <textarea
                  id="csv-paste-area"
                  rows={4}
                  data-testid="csv-textarea"
                  value={csvRawText}
                  onChange={(e) => handleCsvTextUpdate(e.target.value)}
                  placeholder={'Tanggal;Keterangan;Debit;Kredit\n25/12/2026;Gaji Bulanan;0;11000000\n26/12/2026;Kopi Kenangan;35000;0'}
                  className="w-full px-3 py-2 text-xs font-mono border border-[#D4DCD8] rounded-lg bg-[#F9FBFA] focus:bg-white"
                />
              </div>

              {parsedCsvTable.headers.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-[#F9FBFA] border border-[#E0E6E3] rounded-lg p-3 text-xs">
                  {(
                    [
                      ['dateCol', 'Kolom Tanggal'],
                      ['descCol', 'Keterangan'],
                      ['debitCol', 'Debit (Keluar)'],
                      ['creditCol', 'Kredit (Masuk)'],
                      ['amountCol', 'Nominal Tunggal'],
                    ] as const
                  ).map(([field, label]) => (
                    <div key={field}>
                      <label className="block text-[10px] text-[#73847C] mb-1">{label}</label>
                      <select
                        value={csvMapping[field]}
                        onChange={(e) =>
                          setCsvMapping((prev) => ({ ...prev, [field]: Number(e.target.value) }))
                        }
                        className="w-full px-2 py-1 text-[11px] bg-white border border-[#D4DCD8] rounded"
                      >
                        <option value={-1}>(Tidak ada)</option>
                        {parsedCsvTable.headers.map((h, i) => (
                          <option key={`${h}-${i}`} value={i}>
                            {h || `Kolom ${i + 1}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}

              {csvPreviewRows.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#111C18]">
                      Pratinjau {csvPreviewRows.length} mutasi terdeteksi
                    </span>
                    <span className="text-[11px] text-[#73847C]">Maks. 100 baris per impor</span>
                  </div>
                  <div className="max-h-56 overflow-y-auto border border-[#E0E6E3] rounded-lg divide-y divide-[#EEF2F0]">
                    {csvPreviewRows.slice(0, 20).map((row) => (
                      <div
                        key={row.rowIndex}
                        className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#111C18] truncate">{row.description}</p>
                          <p className="text-[11px] text-[#73847C]">
                            {row.txDate} · {row.category} · {TX_TYPE_LABELS[row.type]}
                          </p>
                        </div>
                        <span
                          className={`font-mono tabular-nums font-semibold shrink-0 ${
                            row.type === 'pemasukan' ? 'text-[#0F5132]' : 'text-[#991B1B]'
                          }`}
                        >
                          {row.type === 'pemasukan' ? '+' : '-'}
                          {formatIDR(row.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#EEF2F0]">
                <button
                  type="button"
                  onClick={() => setCsvModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-[#52635B] hover:bg-[#EEF2F0] rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="button"
                  data-testid="csv-import-commit-btn"
                  disabled={csvPreviewRows.length === 0 || importingCsv || wallets.length === 0}
                  onClick={handleImportCsvRows}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#0F5132] hover:bg-[#0B3E26] disabled:opacity-45 rounded-lg whitespace-nowrap"
                >
                  {importingCsv
                    ? 'Mengimpor...'
                    : `Impor ${csvPreviewRows.length} Mutasi`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
