import { ParsedChatTransaction, TransactionType, WalletItem } from '../types';
import { getTodayDateStr } from './debtMath';

const INCOME_KEYWORDS = [
  'gajian',
  'gaji',
  'pemasukan',
  'masuk',
  'dapat',
  'terima',
  'diterima',
  'bonus',
  'thr',
  'freelance',
  'transfer masuk',
  'untung',
  'profit',
  'penjualan',
  'omzet',
  'komisi',
  'cashback',
  'refund',
  'reimburse',
  'dividen',
  'bunga',
  'bunga harian',
  'bunga tabungan',
  'upah',
  'honor',
];

const EXPENSE_KEYWORDS = [
  'beli',
  'bayar',
  'jajan',
  'makan',
  'minum',
  'ngopi',
  'belanja',
  'pengeluaran',
  'keluar',
  'ongkir',
  'bensin',
  'parkir',
  'tol',
  'grab',
  'gojek',
  'langganan',
  'tagihan',
  'listrik',
  'air',
  'internet',
  'wifi',
  'pulsa',
  'kuota',
  'sewa',
  'kos',
  'obat',
  'dokter',
  'service',
  'servis',
  'top up',
  'topup',
  'transfer keluar',
  'cicilan',
];

const CATEGORY_RULES: { category: string; keywords: string[] }[] = [
  {
    category: 'Gaji',
    keywords: ['gajian', 'gaji', 'upah', 'honor', 'salary'],
  },
  {
    category: 'Bunga Harian',
    keywords: ['bunga harian', 'bunga tabungan', 'bunga seabank', 'bunga bank', 'bunga deposito', 'bunga'],
  },
  {
    category: 'Bonus / Sampingan',
    keywords: ['bonus', 'thr', 'freelance', 'komisi', 'proyek', 'penjualan', 'profit', 'untung', 'omzet'],
  },
  {
    category: 'Makanan',
    keywords: [
      'makan',
      'makanan',
      'nasi',
      'sarapan',
      'makan siang',
      'makan malam',
      'kopi',
      'ngopi',
      'minum',
      'minuman',
      'teh',
      'boba',
      'snack',
      'jajan',
      'cemilan',
      'warung',
      'resto',
      'cafe',
      'bakso',
      'mie',
      'ayam',
      'roti',
      'gofood',
      'grabfood',
    ],
  },
  {
    category: 'Transportasi',
    keywords: [
      'bensin',
      'pertalite',
      'pertamax',
      'solar',
      'parkir',
      'tol',
      'gojek',
      'goride',
      'gocar',
      'grab',
      'grabcar',
      'grabbike',
      'ojol',
      'mrt',
      'krl',
      'kereta',
      'transjakarta',
      'bus',
      'tiket',
      'servis',
      'service',
      'oli',
      'cuci motor',
      'cuci mobil',
    ],
  },
  {
    category: 'Tagihan',
    keywords: [
      'listrik',
      'pln',
      'token',
      'pdam',
      'air',
      'internet',
      'wifi',
      'indihome',
      'pulsa',
      'kuota',
      'paket data',
      'sewa',
      'kos',
      'kontrakan',
      'iuran',
      'bpjs',
      'asuransi',
    ],
  },
  {
    category: 'Belanja',
    keywords: [
      'belanja',
      'shopee',
      'tokopedia',
      'lazada',
      'indomaret',
      'alfamart',
      'supermarket',
      'baju',
      'sepatu',
      'skincare',
      'sabun',
      'galon',
      'gas',
      'elpi',
      'kebutuhan',
    ],
  },
  {
    category: 'Kesehatan',
    keywords: ['obat', 'apotek', 'dokter', 'klinik', 'rumah sakit', 'vitamin', 'gym', 'olahraga'],
  },
  {
    category: 'Hiburan',
    keywords: ['nonton', 'bioskop', 'netflix', 'spotify', 'game', 'topup', 'liburan', 'hotel', 'konser'],
  },
  {
    category: 'Cicilan / Hutang',
    keywords: ['cicilan', 'hutang', 'utang', 'kpr', 'paylater', 'kartu kredit', 'pinjaman'],
  },
];

export function extractIndonesianAmount(text: string): number {
  const clean = text.toLowerCase().replace(/rp\.?\s*/g, ' ');

  // Match number + unit like "50ribu", "1,5 juta", "25rb", "100k", "1.2 jt"
  const unitRegex = /(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(miliar|milyar|juta|jt|ribu|rb|k)\b/gi;
  let best = 0;
  let match: RegExpExecArray | null;
  while ((match = unitRegex.exec(clean)) !== null) {
    const numRaw = match[1];
    const unit = match[2].toLowerCase();
    let parsed = 0;
    if (/^\d{1,3}(?:\.\d{3})+$/.test(numRaw)) {
      parsed = Number(numRaw.replace(/\./g, ''));
    } else if (/^\d{1,3}(?:,\d{3})+$/.test(numRaw)) {
      parsed = Number(numRaw.replace(/,/g, ''));
    } else {
      parsed = Number(numRaw.replace(',', '.'));
    }
    if (!Number.isFinite(parsed) || parsed <= 0) continue;

    let mult = 1;
    if (unit === 'ribu' || unit === 'rb' || unit === 'k') mult = 1_000;
    else if (unit === 'juta' || unit === 'jt') mult = 1_000_000;
    else if (unit === 'miliar' || unit === 'milyar') mult = 1_000_000_000;

    const candidate = Math.round(parsed * mult);
    if (candidate > best) best = candidate;
  }
  if (best > 0) return best;

  // Fallback: match plain rupiah format like 50.000, 12.500.000, 100000
  const plainRegex = /\b(\d{1,3}(?:[.,]\d{3})+|\d{4,12})\b/g;
  while ((match = plainRegex.exec(clean)) !== null) {
    const raw = match[1].replace(/[.,]/g, '');
    const candidate = Number(raw);
    if (Number.isFinite(candidate) && candidate >= 100 && candidate > best) {
      best = candidate;
    }
  }
  return best;
}

function findWalletMatch(text: string, wallets: WalletItem[]): WalletItem | undefined {
  const lower = text.toLowerCase();
  // 1. Exact name substring match
  const exact = wallets.find((w) => lower.includes(w.name.toLowerCase()));
  if (exact) return exact;

  // 2. First word match (e.g., "bca" matches "BCA Utama")
  const byToken = wallets.find((w) => {
    const firstWord = w.name.toLowerCase().split(/\s+/)[0];
    return firstWord.length >= 3 && new RegExp(`\\b${firstWord}\\b`, 'i').test(lower);
  });
  if (byToken) return byToken;

  // 3. Type aliases
  if (/\b(cash|tunai|uang fisik|dompet)\b/i.test(lower)) {
    return wallets.find((w) => w.type === 'cash');
  }
  if (/\b(gopay|ovo|dana|shopeepay|spay|linkaja|qris|e-wallet|ewallet|dompet digital)\b/i.test(lower)) {
    return wallets.find((w) => w.type === 'ewallet');
  }
  if (/\b(bca|mandiri|bri|bni|cimb|permata|jago|seabank|blu|rekening|bank|atm|debit|transfer)\b/i.test(lower)) {
    return wallets.find((w) => w.type === 'bank');
  }
  return undefined;
}

function detectTransactionDate(text: string, today = new Date()): string {
  const lower = text.toLowerCase();
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (/\bkemarin\b/.test(lower)) {
    d.setDate(d.getDate() - 1);
    return getTodayDateStr(d);
  }
  if (/\blusa lalu\b|\b2 hari lalu\b/.test(lower)) {
    d.setDate(d.getDate() - 2);
    return getTodayDateStr(d);
  }
  return getTodayDateStr(d);
}

function cleanDescription(raw: string, type: TransactionType): string {
  let text = raw
    .trim()
    .replace(/^(aku|saya|gue|gw|barusan|baru saja|baru)\s+/i, '')
    .replace(/^(aku|saya|gue|gw)\s+(baru|barusan)\s+/i, '')
    .replace(/\b(seharga|senilai|sebesar|sejumlah|total|harga)\b/gi, '')
    .replace(/rp\.?\s*/gi, '')
    .replace(/\b(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)\s*(miliar|milyar|juta|jt|ribu|rb|k)?\b/gi, '')
    .replace(/\b(pake|pakai|via|dari|ke|masuk|lewat|dengan|di|kemarin|hari ini)\s*$/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (text.length < 3) {
    return type === 'pemasukan'
      ? 'Pemasukan tercatat'
      : type === 'transfer'
      ? 'Transfer antar dompet'
      : 'Pengeluaran tercatat';
  }
  return text.charAt(0).toUpperCase() + text.slice(1).slice(0, 150);
}

export function parseIndonesianChatTransaction(
  rawInput: string,
  wallets: WalletItem[],
  today = new Date(),
): ParsedChatTransaction {
  const raw = rawInput.trim();
  const lower = raw.toLowerCase();
  const defaultWallet = wallets.find((w) => w.isDefault) ?? wallets[0];
  const txDate = detectTransactionDate(raw, today);

  if (!raw || raw.length < 3) {
    return {
      valid: false,
      type: 'pengeluaran',
      amount: 0,
      category: 'Lainnya',
      walletId: defaultWallet?.id ?? '',
      walletName: defaultWallet?.name ?? 'Dompet',
      targetWalletId: '',
      targetWalletName: '',
      description: '',
      confidence: 'rendah',
      txDate,
      rawInput: raw,
      reason: 'Ketik contoh seperti "aku baru beli makanan seharga 50ribu".',
    };
  }

  const amount = extractIndonesianAmount(raw);
  if (amount <= 0) {
    return {
      valid: false,
      type: 'pengeluaran',
      amount: 0,
      category: 'Lainnya',
      walletId: defaultWallet?.id ?? '',
      walletName: defaultWallet?.name ?? 'Dompet',
      targetWalletId: '',
      targetWalletName: '',
      description: '',
      confidence: 'rendah',
      txDate,
      rawInput: raw,
      reason: 'Nominal rupiah belum terdeteksi. Contoh: 50ribu, 25rb, atau 10 juta.',
    };
  }

  // Detect transfer "dari X ke Y"
  const transferMatch = lower.match(/\bdari\s+([a-z0-9\s]+?)\s+ke\s+([a-z0-9\s]+)/i);
  const isTransfer =
    (/\b(transfer|pindah|pindahin|top\s?up|isi saldo|tarik tunai)\b/i.test(lower) &&
      (Boolean(transferMatch) || /\bke\s+/.test(lower))) &&
    wallets.length >= 2;

  if (isTransfer) {
    const sourceText = transferMatch?.[1] ?? lower.split(/\bke\b/)[0] ?? '';
    const targetText = transferMatch?.[2] ?? lower.split(/\bke\b/)[1] ?? '';
    const srcWallet = findWalletMatch(sourceText, wallets) ?? defaultWallet;
    const tgtWallet =
      findWalletMatch(targetText, wallets.filter((w) => w.id !== srcWallet?.id)) ??
      wallets.find((w) => w.id !== srcWallet?.id);

    if (srcWallet && tgtWallet && srcWallet.id !== tgtWallet.id) {
      return {
        valid: true,
        type: 'transfer',
        amount,
        category: 'Transfer',
        walletId: srcWallet.id,
        walletName: srcWallet.name,
        targetWalletId: tgtWallet.id,
        targetWalletName: tgtWallet.name,
        description: `Transfer ${srcWallet.name} ke ${tgtWallet.name}`,
        confidence: 'tinggi',
        txDate,
        rawInput: raw,
      };
    }
  }

  // Detect income vs expense
  let incomeScore = 0;
  let expenseScore = 0;
  for (const kw of INCOME_KEYWORDS) {
    if (lower.includes(kw)) incomeScore += kw === 'gajian' || kw === 'gaji' ? 3 : 2;
  }
  for (const kw of EXPENSE_KEYWORDS) {
    if (lower.includes(kw)) expenseScore += kw === 'beli' || kw === 'bayar' ? 2.5 : 2;
  }

  const type: TransactionType = incomeScore > expenseScore ? 'pemasukan' : 'pengeluaran';
  const confidence: ParsedChatTransaction['confidence'] =
    incomeScore !== expenseScore && Math.max(incomeScore, expenseScore) >= 2
      ? 'tinggi'
      : 'sedang';

  // Detect category
  let category = type === 'pemasukan' ? 'Pemasukan Lain' : 'Lainnya';
  for (const rule of CATEGORY_RULES) {
    if (type === 'pemasukan' && !['Gaji', 'Bunga Harian', 'Bonus / Sampingan'].includes(rule.category)) {
      continue;
    }
    if (type === 'pengeluaran' && ['Gaji', 'Bunga Harian', 'Bonus / Sampingan'].includes(rule.category)) {
      continue;
    }
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      category = rule.category;
      break;
    }
  }

  // Match wallet
  const matchedWallet = findWalletMatch(raw, wallets) ?? defaultWallet;

  return {
    valid: Boolean(matchedWallet),
    type,
    amount,
    category,
    walletId: matchedWallet?.id ?? '',
    walletName: matchedWallet?.name ?? 'Dompet',
    targetWalletId: '',
    targetWalletName: '',
    description: cleanDescription(raw, type),
    confidence,
    txDate,
    rawInput: raw,
  };
}

export function parseMultiLineChatTransactions(
  rawText: string,
  wallets: WalletItem[],
  today = new Date(),
): ParsedChatTransaction[] {
  const lines = rawText
    .split(/\r?\n|;\s*/)
    .map((line) => line.replace(/^[-•*\d.)\s]+(?=[a-zA-Z0-9])/, '').trim())
    .filter((line) => line.length > 0);
  return lines.slice(0, 30).map((line) => parseIndonesianChatTransaction(line, wallets, today));
}

