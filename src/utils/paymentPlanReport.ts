import {
  DEBT_CATEGORY_LABELS,
  DebtItem,
  MARITAL_LABELS,
  OCCUPATION_LABELS,
  PayoffSummary,
  UserSettings,
} from '../types';
import { formatDurationID, formatIDR, getTenorRangeLabel, simulatePayoff } from './debtMath';

export interface PaymentPlanReportOptions {
  debts: DebtItem[];
  settings: UserSettings;
  selectedDebtId?: string | 'all';
  includeProfile?: boolean;
  customNote?: string;
  generatedDate?: Date;
}

export interface PaymentPlanReportData {
  generatedAtLabel: string;
  applicantName: string;
  applicantMeta: string;
  scopeLabel: string;
  monthlyIncomeTotal: number;
  additionalIncomeDay: number;
  livingExpenses: number;
  emergencySavings: number;
  realisticPaymentCapacity: number;
  dtiRatioPercent: number;
  primaryDebts: DebtItem[];
  deferredDebts: DebtItem[];
  summary: PayoffSummary;
  scheduleRows: PayoffSummary['monthlySeries'];
  statementNote: string;
}

function escapeHtml(raw: string | number | undefined | null): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeCsvCell(value: string | number | undefined | null): string {
  const str = String(value ?? '');
  const formulaSafe = /^[\s]*[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

export function buildPaymentPlanReportData({
  debts,
  settings,
  selectedDebtId = 'all',
  includeProfile = true,
  customNote,
  generatedDate = new Date(),
}: PaymentPlanReportOptions): PaymentPlanReportData {
  const activeDebts = debts.filter((d) => d.status === 'aktif' && d.principalRemaining > 0);
  const scopedDebts =
    selectedDebtId === 'all'
      ? activeDebts
      : activeDebts.filter((d) => d.id === selectedDebtId);

  const primaryDebts = scopedDebts.filter((d) => d.paymentPriority !== 'ditunda');
  const deferredDebts = scopedDebts.filter((d) => d.paymentPriority === 'ditunda');

  const monthlyIncomeTotal = Math.max(0, settings.monthlySalary + settings.additionalIncome);
  const additionalIncomeDay = settings.additionalIncomeDay ?? settings.paydayDay ?? 25;
  const realisticPaymentCapacity = Math.max(
    0,
    monthlyIncomeTotal - settings.livingExpenses - settings.emergencySavings,
  );
  const totalScopedMin = primaryDebts.reduce((s, d) => s + d.monthlyPayment, 0);
  const dtiRatioPercent =
    monthlyIncomeTotal > 0 ? Math.round((totalScopedMin / monthlyIncomeTotal) * 100) : 0;

  const summary = simulatePayoff({
    debts: scopedDebts,
    extraMonthlyPayment: selectedDebtId === 'all' ? settings.extraMonthlyBudget : 0,
    strategy: settings.strategy,
    startDate: generatedDate,
  });

  const scheduleRows = summary.monthlySeries.slice(1, 37); // up to 36 months for readable creditor annex

  const dateFmt = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(generatedDate);

  const applicantName =
    includeProfile && settings.displayName?.trim() ? settings.displayName.trim() : 'Pemohon';
  const metaParts: string[] = [];
  if (includeProfile) {
    if (settings.age && settings.age > 0) metaParts.push(`Usia ${settings.age} tahun`);
    if (settings.occupationStatus) metaParts.push(OCCUPATION_LABELS[settings.occupationStatus]);
    if (settings.maritalStatus) metaParts.push(MARITAL_LABELS[settings.maritalStatus]);
  }

  const scopeLabel =
    selectedDebtId === 'all'
      ? 'Seluruh Kewajiban Aktif'
      : scopedDebts[0]?.name ?? 'Kewajiban Terpilih';

  const defaultNote =
    selectedDebtId === 'all'
      ? `Dengan penuh itikad baik, saya menyampaikan rincian kemampuan bayar dan rencana pelunasan bertahap di atas agar seluruh kewajiban dapat diselesaikan secara konsisten tanpa mengganggu kebutuhan pokok keluarga. Mohon pertimbangan keringanan atau penyesuaian jadwal apabila diperlukan.`
      : `Dengan penuh itikad baik, saya melampirkan rencana pembayaran untuk ${scopeLabel} berdasarkan kapasitas arus kas bulanan saya saat ini. Besar harapan saya agar dapat diberikan penyesuaian jadwal, bunga, atau restrukturisasi sehingga kewajiban tetap dapat dilunasi secara tertib.`;

  return {
    generatedAtLabel: dateFmt,
    applicantName,
    applicantMeta: metaParts.join(' · '),
    scopeLabel,
    monthlyIncomeTotal,
    additionalIncomeDay,
    livingExpenses: settings.livingExpenses,
    emergencySavings: settings.emergencySavings,
    realisticPaymentCapacity,
    dtiRatioPercent,
    primaryDebts,
    deferredDebts,
    summary,
    scheduleRows,
    statementNote: customNote?.trim() || defaultNote,
  };
}

export function buildPaymentPlanCsv(report: PaymentPlanReportData): string {
  const header = [
    'Bulan Ke',
    'Periode',
    'Total Pembayaran (Rp)',
    'Pokok Terbayar (Rp)',
    'Bunga & Admin (Rp)',
    'Sisa Pokok (Rp)',
  ]
    .map(escapeCsvCell)
    .join(',');

  const rows = report.scheduleRows.map((row) =>
    [
      row.monthIndex,
      row.label,
      row.totalPayment,
      row.principalPaid,
      row.interestPaid,
      row.totalBalance,
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return [header, ...rows].join('\r\n');
}

export function buildPaymentPlanHtmlDocument(report: PaymentPlanReportData): string {
  const debtRowsHtml = [...report.primaryDebts, ...report.deferredDebts]
    .map((d) => {
      const priorityLabel =
        d.paymentPriority === 'ditunda' ? 'Ditunda sementara' : 'Utama';
      const note =
        d.paymentPriority === 'ditunda' && d.deferredReason
          ? ` (${d.deferredReason})`
          : '';
      const tenorText = getTenorRangeLabel(d);
      return `<tr>
        <td>${escapeHtml(d.name)}${escapeHtml(note)}${tenorText ? `<div style="font-size:10px;color:#52635B;margin-top:2px">Tenor: ${escapeHtml(tenorText)}</div>` : ''}</td>
        <td>${escapeHtml(DEBT_CATEGORY_LABELS[d.category])}</td>
        <td>${escapeHtml(priorityLabel)}</td>
        <td style="text-align:right">${escapeHtml(d.annualInterestRate.toFixed(1))}% / thn</td>
        <td style="text-align:right">${escapeHtml(formatIDR(d.monthlyPayment))}</td>
        <td style="text-align:right"><strong>${escapeHtml(formatIDR(d.principalRemaining))}</strong></td>
      </tr>`;
    })
    .join('\n');

  const scheduleRowsHtml = report.scheduleRows
    .map(
      (r) => `<tr>
        <td>${escapeHtml(r.monthIndex)}</td>
        <td>${escapeHtml(r.label)}</td>
        <td style="text-align:right">${escapeHtml(formatIDR(r.totalPayment))}</td>
        <td style="text-align:right">${escapeHtml(formatIDR(r.principalPaid))}</td>
        <td style="text-align:right">${escapeHtml(formatIDR(r.interestPaid))}</td>
        <td style="text-align:right">${escapeHtml(formatIDR(r.totalBalance))}</td>
      </tr>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Lampiran Rencana Pembayaran — ${escapeHtml(report.scopeLabel)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #1f2933; margin: 32px; line-height: 1.5; font-size: 13px; }
    h1 { font-size: 20px; margin: 0 0 4px; color: #0F5132; }
    h2 { font-size: 14px; margin: 22px 0 8px; border-bottom: 1px solid #d4dcd8; padding-bottom: 4px; }
    .meta { color: #52635B; font-size: 12px; margin-bottom: 20px; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 12px 0; }
    .card { border: 1px solid #d4dcd8; border-radius: 8px; padding: 10px 12px; }
    .label { font-size: 11px; color: #52635B; }
    .value { font-size: 15px; font-weight: 700; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
    th, td { border-bottom: 1px solid #e6ebe8; padding: 6px 8px; text-align: left; }
    th { background: #f6f8f7; color: #36453e; font-weight: 600; }
    .note { background: #f6f8f7; border-left: 3px solid #0F5132; padding: 12px 14px; border-radius: 4px; margin-top: 12px; }
    .footer { margin-top: 28px; font-size: 11px; color: #64748b; }
    @media print { body { margin: 16px; } }
  </style>
</head>
<body>
  <h1>Lampiran Rencana Pembayaran &amp; Kemampuan Bayar</h1>
  <div class="meta">
    Dibuat: ${escapeHtml(report.generatedAtLabel)} · Pemohon: ${escapeHtml(report.applicantName)}${report.applicantMeta ? ` (${escapeHtml(report.applicantMeta)})` : ''} · Cakupan: ${escapeHtml(report.scopeLabel)}
  </div>

  <div class="grid">
    <div class="card">
      <div class="label">Total Penghasilan / Bulan</div>
      <div class="value">${escapeHtml(formatIDR(report.monthlyIncomeTotal))}</div>
    </div>
    <div class="card">
      <div class="label">Kebutuhan Pokok &amp; Dana Darurat</div>
      <div class="value">${escapeHtml(formatIDR(report.livingExpenses + report.emergencySavings))}</div>
    </div>
    <div class="card">
      <div class="label">Kapasitas Bayar Realistis / Bulan</div>
      <div class="value">${escapeHtml(formatIDR(report.realisticPaymentCapacity))}</div>
    </div>
  </div>

  <div class="note">${escapeHtml(report.statementNote)}</div>

  <h2>Rincian Kewajiban yang Dijadwalkan</h2>
  <table>
    <thead>
      <tr>
        <th>Nama Kewajiban</th>
        <th>Kategori</th>
        <th>Prioritas</th>
        <th style="text-align:right">Bunga</th>
        <th style="text-align:right">Cicilan / Bln</th>
        <th style="text-align:right">Sisa Pokok</th>
      </tr>
    </thead>
    <tbody>${debtRowsHtml}</tbody>
  </table>

  <h2>Ringkasan Estimasi Pelunasan</h2>
  <p>
    Estimasi selesai: <strong>${escapeHtml(report.summary.payoffDateLabel)}</strong> (${escapeHtml(formatDurationID(report.summary.months))}) ·
    Estimasi rasio cicilan terhadap penghasilan (DSR): <strong>${escapeHtml(report.dtiRatioPercent)}%</strong> ·
    Total proyeksi bunga/admin: <strong>${escapeHtml(formatIDR(report.summary.totalInterest))}</strong>.
  </p>

  <h2>Jadwal Simulasi Pembayaran Bulanan (${escapeHtml(report.scheduleRows.length)} Bulan Pertama)</h2>
  <table>
    <thead>
      <tr>
        <th>Bln</th>
        <th>Periode</th>
        <th style="text-align:right">Total Bayar</th>
        <th style="text-align:right">Pokok</th>
        <th style="text-align:right">Bunga &amp; Admin</th>
        <th style="text-align:right">Sisa Pokok</th>
      </tr>
    </thead>
    <tbody>${scheduleRowsHtml}</tbody>
  </table>

  <div class="footer">
    Dokumen ini dibuat sebagai bahan komunikasi &amp; lampiran rencana pembayaran secara sukarela. Angka proyeksi dihitung otomatis dari data arus kas dan kewajiban yang dimasukkan pemohon.
  </div>
</body>
</html>`;
}
