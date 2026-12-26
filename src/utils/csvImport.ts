import { TransactionRecord, TransactionType, VALIDATION_LIMITS } from '../types';
import { getTodayDateStr } from './debtMath';

export interface ParsedCsvTable {
  delimiter: ',' | ';';
  headers: string[];
  rows: string[][];
}

export interface CsvColumnMapping {
  dateCol: number;
  descCol: number;
  amountCol: number;
  typeCol: number; // -1 if none
  debitCol: number; // -1 if single amountCol is used
  creditCol: number; // -1 if single amountCol is used
}

export interface NormalizedCsvTxRow {
  rowIndex: number;
  txDate: string;
  description: string;
  type: TransactionType;
  amount: number;
  category: string;
}

const MONTH_MAP: Record<string, string> = {
  jan: '01', januari: '01', january: '01',
  feb: '02', februari: '02', february: '02',
  mar: '03', maret: '03', march: '03',
  apr: '04', april: '04',
  mei: '05', may: '05',
  jun: '06', juni: '06', june: '06',
  jul: '07', juli: '07', july: '07',
  agu: '08', ags: '08', agustus: '08', aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  okt: '10', oktober: '10', oct: '10', october: '10',
  nov: '11', november: '11',
  des: '12', desember: '12', dec: '12', december: '12',
};

function parseCsvLine(line: string, delimiter: ',' | ';'): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function detectCsvDelimiter(text: string): ',' | ';' {
  const firstLines = text.split(/\r?\n/).slice(0, 5).join('\n');
  const semicolons = (firstLines.match(/;/g) || []).length;
  const commas = (firstLines.match(/,/g) || []).length;
  return semicolons > commas ? ';' : ',';
}

export function parseCsvText(rawText: string): ParsedCsvTable {
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return { delimiter: ',', headers: [], rows: [] };
  }
  const delimiter = detectCsvDelimiter(lines.slice(0, 5).join('\n'));
  const headers = parseCsvLine(lines[0], delimiter);
  const rows = lines.slice(1).map((l) => parseCsvLine(l, delimiter));
  return { delimiter, headers, rows };
}

export function guessCsvMapping(headers: string[]): CsvColumnMapping {
  const lower = headers.map((h) => h.toLowerCase().trim());
  const findCol = (patterns: RegExp[]) =>
    lower.findIndex((h) => patterns.some((re) => re.test(h)));

  const dateCol = findCol([/tanggal/, /\btgl\b/, /\bdate\b/, /waktu/]);
  const descCol = findCol([/keterangan/, /deskripsi/, /uraian/, /catatan/, /merchant/, /desc/, /memo/, /detail/]);
  const debitCol = findCol([/\bdebit\b/, /\bdb\b/, /keluar/, /pengeluaran/]);
  const creditCol = findCol([/\bkredit\b/, /\bcredit\b/, /\bcr\b/, /masuk/, /pemasukan/]);
  const amountCol = findCol([/nominal/, /jumlah/, /amount/, /nilai/, /mutasi/, /total/]);
  const typeCol = findCol([/tipe/, /jenis/, /\btype\b/, /dk/, /mutasi/, /arus/]);

  return {
    dateCol: dateCol >= 0 ? dateCol : 0,
    descCol: descCol >= 0 ? descCol : Math.min(1, Math.max(0, headers.length - 1)),
    amountCol: amountCol >= 0 ? amountCol : Math.min(2, Math.max(0, headers.length - 1)),
    typeCol: typeCol >= 0 && typeCol !== amountCol ? typeCol : -1,
    debitCol,
    creditCol,
  };
}

export function normalizeCsvDate(raw: string, fallbackDate = getTodayDateStr()): string {
  const s = raw.trim().split(/\s+/)[0] ?? '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = raw.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    const iso = `${year}-${month}-${day}`;
    if (VALIDATION_LIMITS.datePattern.test(iso)) return iso;
  }

  // DD MMM YYYY (e.g. 25 Des 2026)
  const textMonth = raw.trim().toLowerCase().match(/^(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
  if (textMonth && MONTH_MAP[textMonth[2]]) {
    const iso = `${textMonth[3]}-${MONTH_MAP[textMonth[2]]}-${textMonth[1].padStart(2, '0')}`;
    if (VALIDATION_LIMITS.datePattern.test(iso)) return iso;
  }

  return fallbackDate;
}

export function parseCsvMonetaryAmount(raw: string): { value: number; isNegativeHint: boolean; crDbHint: 'cr' | 'db' | null } {
  const s = raw.trim();
  if (!s) return { value: 0, isNegativeHint: false, crDbHint: null };

  const isNegativeHint = s.startsWith('-') || (s.startsWith('(') && s.endsWith(')'));
  const crDbHint = /\bcr\b|\bkredit\b/i.test(s)
    ? 'cr'
    : /\bdb\b|\bdebit\b/i.test(s)
    ? 'db'
    : null;

  let cleaned = s.replace(/[^0-9.,]/g, '');
  if (!cleaned) return { value: 0, isNegativeHint, crDbHint };

  // Handle decimal ending like .00 or ,00
  if (/[.,]\d{2}$/.test(cleaned) && cleaned.length > 3) {
    const sep = cleaned[cleaned.length - 3];
    const otherSep = sep === '.' ? ',' : '.';
    if (!cleaned.slice(0, -3).includes(sep) || cleaned.slice(0, -3).includes(otherSep)) {
      cleaned = cleaned.slice(0, -3);
    }
  }

  const digits = cleaned.replace(/[.,]/g, '');
  const num = Number(digits);
  return {
    value: Number.isFinite(num) && num > 0 ? Math.round(num) : 0,
    isNegativeHint,
    crDbHint,
  };
}

function guessCategoryFromDesc(desc: string, type: TransactionType): string {
  const lower = desc.toLowerCase();
  if (type === 'pemasukan') {
    if (/\bgaji\b|\bsalary\b|\bpayroll\b/.test(lower)) return 'Gaji';
    if (/\bbunga\b|\byield\b|\binterest\b/.test(lower)) return 'Bunga Harian';
    if (/\bbonus\b|\bthr\b|\bcashback\b|\brefund\b/.test(lower)) return 'Bonus / Sampingan';
    return 'Pemasukan Lain';
  }
  if (/makan|kopi|gofood|grabfood|resto|warung|cafe|bakery/.test(lower)) return 'Makanan';
  if (/bensin|spbu|pertamina|parkir|tol|grab|gojek|ojol|mrt|krl/.test(lower)) return 'Transportasi';
  if (/listrik|pln|pdam|wifi|indihome|pulsa|kuota|bpjs|kos|sewa/.test(lower)) return 'Tagihan';
  if (/shopee|tokopedia|indomaret|alfamart|supermarket|belanja|qris/.test(lower)) return 'Belanja';
  if (/cicilan|pinjam|kredivo|spinjam|kpr|kartu kredit/.test(lower)) return 'Cicilan / Hutang';
  return 'Lainnya';
}

export function buildCsvImportPreview(
  table: ParsedCsvTable,
  mapping: CsvColumnMapping,
  fallbackDate = getTodayDateStr(),
): NormalizedCsvTxRow[] {
  const results: NormalizedCsvTxRow[] = [];

  table.rows.forEach((cols, idx) => {
    const rawDate = cols[mapping.dateCol] ?? '';
    const rawDesc = (cols[mapping.descCol] ?? '').trim();
    let type: TransactionType = 'pengeluaran';
    let amount = 0;

    if (mapping.debitCol >= 0 || mapping.creditCol >= 0) {
      const deb = mapping.debitCol >= 0 ? parseCsvMonetaryAmount(cols[mapping.debitCol] ?? '').value : 0;
      const cre = mapping.creditCol >= 0 ? parseCsvMonetaryAmount(cols[mapping.creditCol] ?? '').value : 0;
      if (cre > 0 && deb === 0) {
        type = 'pemasukan';
        amount = cre;
      } else if (deb > 0) {
        type = 'pengeluaran';
        amount = deb;
      }
    }

    if (amount === 0 && mapping.amountCol >= 0) {
      const parsed = parseCsvMonetaryAmount(cols[mapping.amountCol] ?? '');
      amount = parsed.value;
      const rawType = mapping.typeCol >= 0 ? (cols[mapping.typeCol] ?? '').toLowerCase() : '';
      if (
        parsed.crDbHint === 'cr' ||
        /\b(cr|kredit|credit|masuk|pemasukan|in)\b/.test(rawType) ||
        (!parsed.isNegativeHint && /\b(gaji|bunga|refund|cashback|masuk)\b/i.test(rawDesc) && !/\b(db|debit|keluar)\b/.test(rawType))
      ) {
        type = 'pemasukan';
      } else {
        type = 'pengeluaran';
      }
    }

    if (amount <= 0) return;

    const description = (rawDesc || 'Mutasi rekening').slice(0, VALIDATION_LIMITS.maxTxDescriptionLength);
    results.push({
      rowIndex: idx + 1,
      txDate: normalizeCsvDate(rawDate, fallbackDate),
      description,
      type,
      amount: Math.min(VALIDATION_LIMITS.maxPrincipal, amount),
      category: guessCategoryFromDesc(description, type),
    });
  });

  return results.slice(0, 100);
}

export function toCsvTransactionPayloads(
  rows: NormalizedCsvTxRow[],
  walletId: string,
  walletName: string,
): Omit<TransactionRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[] {
  return rows.map((r) => ({
    type: r.type,
    amount: r.amount,
    category: r.category,
    walletId,
    walletName,
    targetWalletId: '',
    description: r.description,
    rawInput: `CSV #${r.rowIndex}`,
    txDate: r.txDate,
  }));
}
