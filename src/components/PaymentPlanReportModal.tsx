import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Printer, X } from 'lucide-react';
import { DEBT_CATEGORY_LABELS, DebtItem, UserSettings } from '../types';
import { formatDurationID, formatIDR, getTenorRangeLabel } from '../utils/debtMath';
import { useBackdropClose } from '../hooks/useBackdropClose';
import {
  buildPaymentPlanCsv,
  buildPaymentPlanHtmlDocument,
  buildPaymentPlanReportData,
} from '../utils/paymentPlanReport';

interface PaymentPlanReportModalProps {
  open: boolean;
  debts: DebtItem[];
  settings: UserSettings;
  onClose: () => void;
}

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function PaymentPlanReportModal({
  open,
  debts,
  settings,
  onClose,
}: PaymentPlanReportModalProps) {
  const [selectedDebtId, setSelectedDebtId] = useState<string>('all');
  const [includeProfile, setIncludeProfile] = useState(true);
  const [customNote, setCustomNote] = useState('');
  const backdropClose = useBackdropClose(onClose);

  const activeDebts = useMemo(
    () => debts.filter((d) => d.status === 'aktif' && d.principalRemaining > 0),
    [debts],
  );

  const report = useMemo(
    () =>
      buildPaymentPlanReportData({
        debts,
        settings,
        selectedDebtId,
        includeProfile,
        customNote,
      }),
    [debts, settings, selectedDebtId, includeProfile, customNote],
  );

  if (!open) return null;

  const slug = new Date().toISOString().slice(0, 10);

  const handleDownloadHtml = () => {
    const html = buildPaymentPlanHtmlDocument(report);
    downloadBlob(html, `rencana-pembayaran-lunasi-${slug}.html`, 'text/html;charset=utf-8');
  };

  const handleDownloadCsv = () => {
    const csv = buildPaymentPlanCsv(report);
    downloadBlob(csv, `jadwal-pelunasan-lunasi-${slug}.csv`, 'text/csv;charset=utf-8');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 print:static print:block print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      {...backdropClose}
    >
      <div className="w-full max-w-3xl max-h-[90vh] bg-white border border-[#E0E6E3] rounded-2xl flex flex-col overflow-hidden print:max-w-none print:w-full print:max-h-none print:border-0 print:rounded-none">
        {/* Header (hidden when printing) */}
        <div className="px-6 py-4 border-b border-[#E0E6E3] flex items-center justify-between gap-4 print:hidden">
          <div>
            <h2 id="report-modal-title" className="text-lg font-semibold text-[#111C18]">
              Laporan Rencana Pembayaran Kreditur
            </h2>
            <p className="text-xs text-[#52635B] mt-0.5">
              Dapat dilampirkan saat berdiskusi dengan bank atau kreditur untuk keringanan / restrukturisasi.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup laporan"
            className="p-2 text-[#52635B] hover:text-[#111C18] rounded-lg hover:bg-[#EEF2F0]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls (hidden when printing) */}
        <div className="px-6 py-4 bg-[#F6F8F7] border-b border-[#E0E6E3] space-y-3 print:hidden">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rpt-scope" className="block text-xs font-medium text-[#111C18] mb-1">
                Cakupan Lampiran
              </label>
              <select
                id="rpt-scope"
                value={selectedDebtId}
                onChange={(e) => setSelectedDebtId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#D4DCD8] rounded-lg text-[#111C18]"
              >
                <option value="all">Semua hutang aktif ({activeDebts.length})</option>
                {activeDebts.map((d) => (
                  <option key={d.id} value={d.id}>
                    Khusus: {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end">
              <label className="flex items-center gap-2 text-xs text-[#111C18] cursor-pointer py-2">
                <input
                  type="checkbox"
                  checked={includeProfile}
                  onChange={(e) => setIncludeProfile(e.target.checked)}
                  className="accent-[#0F5132]"
                />
                Sertakan profil singkat (nama, usia, pekerjaan)
              </label>
            </div>
          </div>

          <div>
            <label htmlFor="rpt-note" className="block text-xs font-medium text-[#111C18] mb-1">
              Catatan Permohonan / Penjelasan (opsional, bisa diedit)
            </label>
            <textarea
              id="rpt-note"
              rows={2}
              maxLength={600}
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="Kosongkan untuk memakai kalimat pengantar sopan otomatis..."
              className="w-full px-3 py-2 text-xs bg-white border border-[#D4DCD8] rounded-lg text-[#111C18]"
            />
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm print:overflow-visible">
          <div className="space-y-1 border-b border-[#EEF2F0] pb-4">
            <h3 className="text-lg font-bold text-[#0F5132]">
              Lampiran Rencana Pembayaran &amp; Kemampuan Bayar
            </h3>
            <p className="text-xs text-[#52635B]">
              Tanggal: {report.generatedAtLabel} · Pemohon: <strong>{report.applicantName}</strong>
              {report.applicantMeta ? ` (${report.applicantMeta})` : ''} · Cakupan: {report.scopeLabel}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-[#F9FBFA] border border-[#E0E6E3] rounded-xl p-3.5">
              <p className="text-[11px] text-[#52635B]">Penghasilan / Bulan</p>
              <p className="text-base font-mono font-semibold tabular-nums text-[#111C18] mt-0.5">
                {formatIDR(report.monthlyIncomeTotal)}
              </p>
              {settings.additionalIncome > 0 && (
                <p className="text-[10px] text-[#73847C] mt-0.5">
                  Tambahan masuk tgl {report.additionalIncomeDay}
                </p>
              )}
            </div>
            <div className="bg-[#F9FBFA] border border-[#E0E6E3] rounded-xl p-3.5">
              <p className="text-[11px] text-[#52635B]">Kebutuhan Pokok &amp; Cadangan</p>
              <p className="text-base font-mono font-semibold tabular-nums text-[#111C18] mt-0.5">
                {formatIDR(report.livingExpenses + report.emergencySavings)}
              </p>
            </div>
            <div className="bg-[#E6F2EC] rounded-xl p-3.5">
              <p className="text-[11px] text-[#0F5132]">Kapasitas Bayar Realistis</p>
              <p className="text-base font-mono font-semibold tabular-nums text-[#0F5132] mt-0.5">
                {formatIDR(report.realisticPaymentCapacity)}
              </p>
              <p className="text-[10px] text-[#52635B] mt-0.5">
                Rasio cicilan (DSR): {report.dtiRatioPercent}%
              </p>
            </div>
          </div>

          <div className="bg-[#F6F8F7] border-l-4 border-[#0F5132] rounded-r-lg p-4 text-xs text-[#111C18] leading-relaxed">
            {report.statementNote}
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#52635B]">
              Daftar Kewajiban ({report.primaryDebts.length + report.deferredDebts.length})
            </h4>
            <div className="overflow-x-auto border border-[#E0E6E3] rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-[#F9FBFA] text-[#52635B] border-b border-[#E0E6E3]">
                  <tr>
                    <th className="py-2 px-3 text-left font-medium">Kewajiban</th>
                    <th className="py-2 px-3 text-left font-medium">Prioritas</th>
                    <th className="py-2 px-3 text-right font-medium">Cicilan / Bln</th>
                    <th className="py-2 px-3 text-right font-medium">Sisa Pokok</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F0]">
                  {[...report.primaryDebts, ...report.deferredDebts].map((d) => (
                    <tr key={d.id}>
                      <td className="py-2.5 px-3">
                        <p className="font-medium text-[#111C18]">{d.name}</p>
                        <p className="text-[10px] text-[#73847C]">
                          {DEBT_CATEGORY_LABELS[d.category]} · {d.annualInterestRate.toFixed(1)}%/thn
                          {getTenorRangeLabel(d) ? ` · ${getTenorRangeLabel(d)}` : ''}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-[#52635B]">
                        {d.paymentPriority === 'ditunda' ? 'Ditunda sementara' : 'Utama'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#111C18]">
                        {formatIDR(d.monthlyPayment)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-[#111C18]">
                        {formatIDR(d.principalRemaining)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#52635B]">
                Proyeksi Jadwal Pembayaran ({report.scheduleRows.length} Bulan Pertama)
              </h4>
              <span className="text-xs text-[#0F5132] font-medium">
                Estimasi selesai: {report.summary.payoffDateLabel} ({formatDurationID(report.summary.months)})
              </span>
            </div>
            <div className="overflow-x-auto border border-[#E0E6E3] rounded-xl max-h-56 overflow-y-auto print:max-h-none">
              <table className="w-full text-xs">
                <thead className="bg-[#F9FBFA] text-[#52635B] border-b border-[#E0E6E3] sticky top-0">
                  <tr>
                    <th className="py-2 px-3 text-left font-medium">Bln</th>
                    <th className="py-2 px-3 text-left font-medium">Periode</th>
                    <th className="py-2 px-3 text-right font-medium">Total Bayar</th>
                    <th className="py-2 px-3 text-right font-medium">Pokok</th>
                    <th className="py-2 px-3 text-right font-medium">Bunga</th>
                    <th className="py-2 px-3 text-right font-medium">Sisa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F0]">
                  {report.scheduleRows.map((row) => (
                    <tr key={row.monthIndex}>
                      <td className="py-2 px-3 font-mono text-[#73847C]">{row.monthIndex}</td>
                      <td className="py-2 px-3 text-[#111C18]">{row.label}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#111C18]">
                        {formatIDR(row.totalPayment)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#0F5132]">
                        {formatIDR(row.principalPaid)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#52635B]">
                        {formatIDR(row.interestPaid)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#111C18]">
                        {formatIDR(row.totalBalance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer Actions (hidden when printing) */}
        <div className="px-6 py-4 border-t border-[#E0E6E3] bg-white flex flex-wrap items-center justify-end gap-2.5 print:hidden">
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#111C18] bg-[#EEF2F0] hover:bg-[#E0E6E3] rounded-lg"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Unduh CSV
          </button>
          <button
            type="button"
            onClick={handleDownloadHtml}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F5132] bg-[#E6F2EC] hover:bg-[#D4E9DE] rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Laporan HTML
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F5132] hover:bg-[#0B3E26] rounded-lg"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak / Simpan PDF
          </button>
        </div>
      </div>
    </div>
  );
}
