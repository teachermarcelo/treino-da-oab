import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useOabData } from '../../context/OabDataContext';
import { LupaCommentaryCard } from './LupaCommentaryCard';

interface ErrorBookAndFavoritesViewProps {
  mode: 'erros' | 'favoritos';
}

const STAGE_LABELS: Record<number, string> = {
  0: 'Nova',
  1: 'Revisão 1 dia',
  2: 'Revisão 7 dias',
  3: 'Revisão 15 dias',
  4: 'Revisão 30 dias',
  5: 'Dominada',
};

export const ErrorBookAndFavoritesView: React.FC<ErrorBookAndFavoritesViewProps> = ({ mode }) => {
  const {
    questions,
    answers,
    favorites,
    advanceReviewStage,
    toggleErrorBook,
    toggleFavorite,
    recordAnswer,
  } = useOabData();

  const [selectedDisc, setSelectedDisc] = useState('Todas');
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [retryChoice, setRetryChoice] = useState<'A' | 'B' | 'C' | 'D' | null>(null);

  const qMap = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);

  const errorAnswers = useMemo(() => {
    return answers.filter((a) => a.inErrorBook && qMap.has(a.questionId));
  }, [answers, qMap]);

  const recurringSubjects = useMemo(() => {
    const counts = new Map<string, number>();
    errorAnswers.forEach((a) => {
      const k = `${a.discipline} · ${a.subject}`;
      counts.set(k, (counts.get(k) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
  }, [errorAnswers]);

  const disciplinesPresent = useMemo(() => {
    const set = new Set<string>();
    if (mode === 'erros') errorAnswers.forEach((a) => set.add(a.discipline));
    else favorites.forEach((f) => set.add(f.discipline));
    return ['Todas', ...Array.from(set)];
  }, [errorAnswers, favorites, mode]);

  if (mode === 'favoritos') {
    const list = favorites.filter((f) => selectedDisc === 'Todas' || f.discipline === selectedDisc);
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">
              Questões Favoritas
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Sua curadoria pessoal de questões estratégicas para revisão pré-prova.
            </p>
          </div>
          <select
            value={selectedDisc}
            onChange={(e) => setSelectedDisc(e.target.value)}
            className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
          >
            {disciplinesPresent.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        {list.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <Bookmark className="w-8 h-8 text-[#B8860B] mx-auto" />
            <p className="text-base font-semibold text-[#0B1B3A]">Nenhuma questão favoritada ainda</p>
            <p className="text-sm text-slate-500">
              Clique em &ldquo;Favoritar&rdquo; em qualquer questão do banco para salvá-la aqui.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {list.map((fav) => {
              const q = qMap.get(fav.questionId);
              if (!q) return null;
              return (
                <div key={fav.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                  <div className="flex items-center justify-between gap-4 text-xs text-slate-500">
                    <span>
                      <strong className="text-[#0B1B3A]">{q.discipline}</strong> · {q.subject}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleFavorite(q)}
                      className="inline-flex items-center gap-1 text-red-700 hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remover
                    </button>
                  </div>
                  <p className="text-sm text-slate-800 leading-relaxed">{q.statement}</p>
                  <div className="bg-slate-50 rounded-lg p-3">
                    <LupaCommentaryCard
                      explanation={q.explanation}
                      headerLabel={`${q.discipline} · Método LUPA`}
                      answerBadge={`Gabarito: ${q.correctOption}`}
                      compact
                      fallbackLabel={`Gabarito ${q.correctOption}:`}
                      fallbackSuffix={q.lawArticle ? `(${q.lawArticle})` : undefined}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Error Book + Spaced Repetition (1, 7, 15, 30 days)
  const filteredErrors = errorAnswers.filter((a) => selectedDisc === 'Todas' || a.discipline === selectedDisc);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#B8860B]">MEUS ERROS · REPETIÇÃO ESPAÇADA (1, 7, 15 E 30 DIAS)</p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">
            Caderno de Erros e Revisão Programada
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Toda questão errada entra automaticamente aqui para revisão ativa até consolidação definitiva.
          </p>
        </div>

        <select
          value={selectedDisc}
          onChange={(e) => setSelectedDisc(e.target.value)}
          className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
        >
          {disciplinesPresent.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>

      {recurringSubjects.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <p className="text-xs font-semibold text-[#0B1B3A]">Assuntos recorrentes para priorizar revisão</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-600">
            {recurringSubjects.map(([subj, count]) => (
              <span key={subj}>
                {subj} <strong className="font-mono text-red-700">({count})</strong>
              </span>
            ))}
          </div>
        </div>
      )}

      {filteredErrors.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <AlertCircle className="w-8 h-8 text-emerald-700 mx-auto" />
          <p className="text-base font-semibold text-[#0B1B3A]">Caderno de erros zerado</p>
          <p className="text-sm text-slate-500">
            Quando você errar uma questão ou marcá-la manualmente, ela aparecerá aqui com agendamento automático de 1, 7, 15 e 30 dias.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredErrors.map((ans) => {
            const q = qMap.get(ans.questionId);
            if (!q) return null;
            const isRetrying = retryingId === ans.questionId;

            return (
              <div key={ans.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 border-b border-slate-100 pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#0B1B3A]">{q.discipline}</span>
                    <span aria-hidden="true">·</span>
                    <span>{q.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[#B8860B] font-semibold">
                      {STAGE_LABELS[ans.reviewStage] || 'Revisão 1 dia'}
                    </span>
                    {ans.nextReviewDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">Próx. revisão: {ans.nextReviewDate}</span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleErrorBook(q, false)}
                    className="text-slate-500 hover:text-red-700 text-xs font-medium cursor-pointer"
                  >
                    Remover dos erros
                  </button>
                </div>

                <p className="text-sm text-slate-800 leading-relaxed">{q.statement}</p>

                {isRetrying ? (
                  <div className="space-y-3 bg-slate-50 border border-slate-200 rounded-lg p-4">
                    <div className="space-y-2">
                      {q.alternatives.map((alt) => (
                        <button
                          key={alt.letter}
                          type="button"
                          onClick={async () => {
                            setRetryChoice(alt.letter);
                            const ok = await recordAnswer(q, alt.letter);
                            await advanceReviewStage(ans, ok);
                          }}
                          className={`w-full text-left p-3 rounded-lg border text-xs flex items-start gap-2.5 cursor-pointer ${
                            retryChoice === alt.letter
                              ? alt.letter === q.correctOption
                                ? 'bg-emerald-50 border-emerald-600 text-emerald-950'
                                : 'bg-red-50 border-red-600 text-red-950'
                              : 'bg-white border-slate-200 hover:border-[#0B1B3A]'
                          }`}
                        >
                          <span className="font-mono font-semibold">{alt.letter})</span>
                          <span>{alt.text}</span>
                        </button>
                      ))}
                    </div>
                    {retryChoice && (
                      <LupaCommentaryCard
                        explanation={q.explanation}
                        headerLabel={`${q.discipline} · Método LUPA`}
                        answerBadge={`Gabarito: ${q.correctOption}`}
                        compact
                        fallbackLabel={`Gabarito ${q.correctOption}:`}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRetryingId(null);
                        setRetryChoice(null);
                      }}
                      className="text-xs font-semibold text-[#0B1B3A] underline cursor-pointer"
                    >
                      Fechar modo refazer
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRetryingId(ans.questionId);
                          setRetryChoice(null);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Refazer questão
                      </button>
                      <button
                        type="button"
                        onClick={() => advanceReviewStage(ans, true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Lembrei (avançar ciclo)
                      </button>
                    </div>
                    <span className="text-xs text-slate-500">Fundamento: {q.lawArticle}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
