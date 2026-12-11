import React, { useState } from 'react';
import { ExternalLink, FileText, Lock, ShieldCheck } from 'lucide-react';
import { useOabData } from '../../context/OabDataContext';
import { SafeRichText } from '../SafeRichText';

interface CommentedExamsViewProps {
  onOpenUpgrade: () => void;
}

export const CommentedExamsView: React.FC<CommentedExamsViewProps> = ({ onOpenUpgrade }) => {
  const { commentedExams, isPremiumActive } = useOabData();
  const [expandedId, setExpandedId] = useState<string | null>(commentedExams[0]?.id || null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">
          Provas Anteriores Comentadas
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Edições oficiais organizadas por Exame de Ordem, ano, gabarito comentado e referências legais atualizadas.
        </p>
      </div>

      {!isPremiumActive && (
        <div className="bg-[#0B1B3A] text-white rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#EAB308] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" /> Recurso exclusivo do Plano Premium
            </p>
            <h2 className="text-lg font-semibold">Acesse cadernos organizados e comentários das provas anteriores</h2>
            <p className="text-xs text-slate-300">
              Assine o Plano Premium por R$ 9,90/mês via Mercado Pago para desbloquear todas as provas comentadas.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenUpgrade}
            className="px-5 py-2.5 rounded-lg bg-[#EAB308] text-[#0B1B3A] text-xs font-semibold hover:bg-[#FACC15] whitespace-nowrap cursor-pointer"
          >
            Liberar por R$ 9,90/mês
          </button>
        </div>
      )}

      <div className="space-y-4">
        {commentedExams.map((exam) => {
          const isOpen = expandedId === exam.id;
          return (
            <article key={exam.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-[#0B1B3A]">{exam.examEdition}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{exam.year}</span>
                    <span aria-hidden="true">·</span>
                    <span>{exam.examType}</span>
                    {exam.applicationDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">Aplicação: {exam.applicationDate}</span>
                      </>
                    )}
                  </div>
                  <h2 className="text-lg font-semibold text-[#0B1B3A]">{exam.title}</h2>
                  {exam.summary && <p className="text-sm text-slate-600 leading-relaxed">{exam.summary}</p>}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isPremiumActive ? (
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : exam.id)}
                      className="px-4 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] whitespace-nowrap cursor-pointer"
                    >
                      {isOpen ? 'Ocultar comentários' : 'Ler comentários'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenUpgrade}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#EAB308] bg-[#FEFCE8] text-[#0B1B3A] text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5 text-[#B8860B]" />
                      Premium
                    </button>
                  )}
                </div>
              </div>

              {isPremiumActive && isOpen && (
                <div className="pt-4 border-t border-slate-200 space-y-4">
                  {exam.gabaritoNotes && (
                    <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-5">
                      <p className="text-xs font-semibold text-[#0B1B3A] mb-2 flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-[#B8860B]" />
                        Destaques do Gabarito Comentado
                      </p>
                      <SafeRichText content={exam.gabaritoNotes} />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
                    <div className="space-y-1 max-w-2xl">
                      <p className="flex items-center gap-1.5 text-slate-700">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>{exam.sourceAttribution}</span>
                      </p>
                      {exam.licenseNote && <p>{exam.licenseNote}</p>}
                    </div>

                    {exam.pdfUrl && exam.pdfUrl.startsWith('https://') && (
                      <a
                        href={exam.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-[#0B1B3A] font-semibold hover:bg-slate-50 whitespace-nowrap"
                      >
                        Abrir portal oficial OAB/FGV
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
};
