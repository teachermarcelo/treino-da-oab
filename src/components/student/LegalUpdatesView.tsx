import React, { useMemo, useState } from 'react';
import { BookOpen, ExternalLink, Lock, Newspaper, ShieldCheck } from 'lucide-react';
import { useOabData } from '../../context/OabDataContext';
import type { LegalUpdate, LegalUpdateCategory } from '../../types/oab';
import { SafeRichText } from '../SafeRichText';

interface LegalUpdatesViewProps {
  onOpenUpgrade: () => void;
}

const CATEGORIES: Array<{ id: 'todas' | LegalUpdateCategory; label: string }> = [
  { id: 'todas', label: 'Todas' },
  { id: 'legislacao', label: 'Mudanças na Legislação' },
  { id: 'jurisprudencia', label: 'Jurisprudência' },
  { id: 'polemicos', label: 'Casos Polêmicos' },
  { id: 'artigos', label: 'Artigos Jurídicos' },
  { id: 'estatuto_oab', label: 'Estatuto da OAB' },
];

const STATUS_LABEL: Record<LegalUpdate['legalStatus'], { text: string; cls: string }> = {
  vigente: { text: 'Legislação / Entendimento vigente', cls: 'text-emerald-700' },
  provisoria: { text: 'Decisão provisória / Em julgamento', cls: 'text-amber-700' },
  superada: { text: 'Entendimento superado (referência histórica)', cls: 'text-red-700' },
};

function getSafeExternalUrl(url?: string): string | null {
  if (!url?.trim()) return null;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export const LegalUpdatesView: React.FC<LegalUpdatesViewProps> = ({ onOpenUpgrade }) => {
  const { legalUpdates, isPremiumActive } = useOabData();
  const [catFilter, setCatFilter] = useState<'todas' | LegalUpdateCategory>('todas');
  const [selectedUpdate, setSelectedUpdate] = useState<LegalUpdate | null>(null);

  const filtered = useMemo(() => {
    return legalUpdates.filter((u) => catFilter === 'todas' || u.category === catFilter);
  }, [catFilter, legalUpdates]);

  if (selectedUpdate) {
    const statusInfo = STATUS_LABEL[selectedUpdate.legalStatus];
    const safeSourceUrl = getSafeExternalUrl(selectedUpdate.sourceUrl);
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setSelectedUpdate(null)}
          className="text-xs font-semibold text-[#0B1B3A] hover:text-[#B8860B] cursor-pointer"
        >
          ← Voltar para Atualizações Jurídicas
        </button>

        <article className="bg-white border border-slate-200 rounded-xl p-6 sm:p-10 space-y-6 max-w-4xl">
          <div className="space-y-3 border-b border-slate-200 pb-5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className={`font-semibold ${statusInfo.cls}`}>{statusInfo.text}</span>
              {selectedUpdate.legalUpdatedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">Atualizado em {selectedUpdate.legalUpdatedAt}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>Versão editorial {selectedUpdate.version}</span>
            </div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">
              {selectedUpdate.title}
            </h1>
            <p className="text-base text-slate-600 leading-relaxed">{selectedUpdate.summary}</p>
          </div>

          <SafeRichText content={selectedUpdate.contentBody} />

          <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-5 space-y-3 text-xs text-slate-700">
            {selectedUpdate.legalBasis && (
              <p>
                <strong className="text-[#0B1B3A]">Fundamentação legal:</strong> {selectedUpdate.legalBasis}
              </p>
            )}
            {selectedUpdate.oabRelevance && (
              <p>
                <strong className="text-[#0B1B3A]">Relação com o Exame de Ordem:</strong> {selectedUpdate.oabRelevance}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="flex items-center gap-1.5 text-slate-600">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  <strong>Fonte oficial validada:</strong> {selectedUpdate.officialSource}
                </span>
              </p>
              {safeSourceUrl && (
                <a
                  href={safeSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] whitespace-nowrap"
                >
                  Acessar fonte oficial / link completo
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        </article>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">
          Notícias e Atualizações Jurídicas
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Conteúdo com validação editorial diferenciando legislação vigente, decisões provisórias e entendimentos superados — com fontes oficiais (Planalto, STF, STJ e CFOAB).
        </p>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-200/70 rounded-lg w-fit">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCatFilter(c.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              catFilter === c.id ? 'bg-white text-[#0B1B3A] shadow-xs' : 'text-slate-600 hover:text-[#0B1B3A]'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filtered.map((item) => {
          const locked = !item.isFree && !isPremiumActive;
          const statusInfo = STATUS_LABEL[item.legalStatus];
          const safeSourceUrl = getSafeExternalUrl(item.sourceUrl);
          return (
            <article
              key={item.id}
              onClick={() => (locked ? onOpenUpgrade() : setSelectedUpdate(item))}
              className="bg-white border border-slate-200 hover:border-[#0B1B3A]/40 rounded-xl p-6 flex flex-col justify-between space-y-4 cursor-pointer transition-colors"
            >
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className={`font-semibold ${statusInfo.cls}`}>{statusInfo.text}</span>
                  {item.legalUpdatedAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{item.legalUpdatedAt}</span>
                    </>
                  )}
                  {item.isImportant && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#B8860B]">Destaque OAB</span>
                    </>
                  )}
                </div>

                <h2 className="text-lg font-semibold text-[#0B1B3A] leading-snug">{item.title}</h2>
                <p className="text-sm text-slate-600 leading-relaxed">{item.summary}</p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>Fonte: {item.officialSource}</span>
                  {safeSourceUrl && (
                    <a
                      href={safeSourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 font-semibold text-[#0B1B3A] underline decoration-[#EAB308] hover:text-[#B8860B]"
                    >
                      Link oficial
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500">
                  {item.isFree ? 'Acesso aberto' : 'Exclusivo Premium'}
                </span>
                {locked ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenUpgrade();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FEFCE8] border border-[#EAB308] text-[#0B1B3A] text-xs font-semibold cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5 text-[#B8860B]" />
                    Desbloquear Premium
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedUpdate(item);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    Ler análise completa
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <Newspaper className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm text-slate-600">Nenhuma publicação nesta categoria ainda.</p>
        </div>
      )}
    </div>
  );
};
