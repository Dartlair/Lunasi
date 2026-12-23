import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { AppTab, FinancialTip, TipCategory } from '../types';

interface TipsViewProps {
  tips: FinancialTip[];
  onNavigate: (tab: AppTab) => void;
}

const CATEGORY_LABELS: Record<'semua' | TipCategory, string> = {
  semua: 'Semua',
  prioritas: 'Prioritas',
  strategi: 'Strategi',
  arus_kas: 'Arus Kas',
  kebiasaan: 'Kebiasaan',
};

export function TipsView({ tips, onNavigate }: TipsViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<'semua' | TipCategory>('semua');

  const filtered =
    selectedCategory === 'semua'
      ? tips
      : tips.filter((t) => t.category === selectedCategory);

  return (
    <div className="space-y-6">
      <section className="bg-white border border-[#E0E6E3] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#111C18]">
            Tips Keuangan Khusus untuk Anda
          </h2>
          <p className="text-sm text-[#52635B] mt-0.5">
            Rekomendasi dihitung otomatis dari rincian suku bunga, sisa hutang, dan gaji yang Anda masukkan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EEF2F0] rounded-lg self-start sm:self-auto">
          {(['semua', 'prioritas', 'strategi', 'arus_kas', 'kebiasaan'] as const).map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  selectedCategory === cat
                    ? 'bg-white text-[#111C18] shadow-sm'
                    : 'text-[#52635B] hover:text-[#111C18]'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ),
          )}
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((tip, index) => (
          <article
            key={tip.id}
            className="bg-white border border-[#E0E6E3] rounded-xl p-6 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2.5">
              <p className="text-xs text-[#73847C]">
                {String(index + 1).padStart(2, '0')} · {CATEGORY_LABELS[tip.category]}
              </p>
              <h3 className="text-base font-semibold text-[#111C18] leading-snug">
                {tip.title}
              </h3>
              <p className="text-sm text-[#52635B] leading-relaxed">
                {tip.summary}
              </p>
            </div>

            <div className="pt-4 border-t border-[#EEF2F0] flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#0F5132] font-medium">
                {tip.impactNote}
              </span>
              {tip.targetTab && (
                <button
                  type="button"
                  onClick={() => onNavigate(tip.targetTab!)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#111C18] hover:text-[#0F5132] whitespace-nowrap"
                >
                  {tip.actionLabel}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
