import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Lock,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useOabData } from '../../context/OabDataContext';
import { SafeRichText } from '../SafeRichText';
import { matchQuestionsForCommentedExam } from '../../utils/examMatching';
import type { Question, StudentAnswer } from '../../types/oab';
import { LupaCommentaryCard } from './LupaCommentaryCard';

type OptionLetter = Question['correctOption'];

interface CommentedExamsViewProps {
  onOpenUpgrade: () => void;
}

export const CommentedExamsView: React.FC<CommentedExamsViewProps> = ({ onOpenUpgrade }) => {
  const { commentedExams, questions, answers, recordAnswer, isPremiumActive } = useOabData();
  const [expandedId, setExpandedId] = useState<string | null>(commentedExams[0]?.id || null);
  const [selectedMap, setSelectedMap] = useState<Record<string, OptionLetter>>({});
  const [retryingMap, setRetryingMap] = useState<Record<string, boolean>>({});
  const [revealAllMap, setRevealAllMap] = useState<Record<string, boolean>>({});
  const [disciplineFilterMap, setDisciplineFilterMap] = useState<Record<string, string>>({});
  const [visibleCountMap, setVisibleCountMap] = useState<Record<string, number>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const answerByQuestionId = useMemo(() => {
    const map = new Map<string, StudentAnswer>();
    answers.forEach((a) => map.set(a.questionId, a));
    return map;
  }, [answers]);

  const linkedQuestionsByExam = useMemo(() => {
    const map = new Map<string, Question[]>();
    commentedExams.forEach((exam) => {
      map.set(exam.id, matchQuestionsForCommentedExam(exam, questions));
    });
    return map;
  }, [commentedExams, questions]);

  const handleToggleExam = (examId: string) => {
    if (!isPremiumActive) {
      onOpenUpgrade();
      return;
    }
    setExpandedId((prev) => (prev === examId ? null : examId));
  };

  const handleAnswer = async (question: Question, option: OptionLetter) => {
    setSubmittingId(question.id);
    try {
      await recordAnswer(question, option);
      setRetryingMap((prev) => ({ ...prev, [question.id]: false }));
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">
          Provas Anteriores Comentadas
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Clique em qualquer exame abaixo para abrir os destaques do gabarito e resolver ou revisar as questões comentadas daquela prova.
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
          const isOpen = isPremiumActive && expandedId === exam.id;
          const allLinked = linkedQuestionsByExam.get(exam.id) || [];
          const disciplines = Array.from(new Set(allLinked.map((q) => q.discipline))).sort((a, b) =>
            a.localeCompare(b),
          );
          const selectedDisc = disciplineFilterMap[exam.id] || 'Todas';
          const filteredLinked =
            selectedDisc === 'Todas'
              ? allLinked
              : allLinked.filter((q) => q.discipline === selectedDisc);
          const visibleCount = visibleCountMap[exam.id] || 20;
          const revealAll = Boolean(revealAllMap[exam.id]);

          return (
            <article
              key={exam.id}
              className={`bg-white border rounded-xl overflow-hidden transition-colors ${
                isOpen ? 'border-[#0B1B3A]/40 shadow-xs' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div
                role="button"
                tabIndex={0}
                onClick={() => handleToggleExam(exam.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleToggleExam(exam.id);
                  }
                }}
                className="p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4 cursor-pointer hover:bg-slate-50/60 transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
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
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0B1B3A]/10 text-[#0B1B3A] font-semibold">
                      <BookOpen className="w-3 h-3" />
                      {allLinked.length} questão(ões) comentada(s)
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold text-[#0B1B3A]">{exam.title}</h2>
                  {exam.summary && <p className="text-sm text-slate-600 leading-relaxed">{exam.summary}</p>}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isPremiumActive ? (
                    <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold whitespace-nowrap">
                      {isOpen ? (
                        <>
                          Fechar prova
                          <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          Abrir prova
                          <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#EAB308] bg-[#FEFCE8] text-[#0B1B3A] text-xs font-semibold whitespace-nowrap">
                      <Lock className="w-3.5 h-3.5 text-[#B8860B]" />
                      Premium
                    </span>
                  )}
                </div>
              </div>

              {isOpen && (
                <div className="px-6 pb-6 pt-4 border-t border-slate-200 space-y-5 bg-slate-50/40">
                  {exam.gabaritoNotes && (
                    <div className="bg-white border border-slate-200 rounded-lg p-5">
                      <p className="text-xs font-semibold text-[#0B1B3A] mb-2 flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-[#B8860B]" />
                        Destaques do Gabarito Comentado
                      </p>
                      <SafeRichText content={exam.gabaritoNotes} />
                    </div>
                  )}

                  {/* Questões comentadas da prova */}
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-[#0B1B3A]">
                          Questões Comentadas — {exam.examEdition} ({filteredLinked.length})
                        </h3>
                        <p className="text-xs text-slate-500">
                          Responda diretamente abaixo ou ative o modo de estudo para ver todos os gabaritos comentados.
                        </p>
                      </div>

                      {allLinked.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          {disciplines.length > 1 && (
                            <select
                              value={selectedDisc}
                              onChange={(e) => {
                                setDisciplineFilterMap((prev) => ({
                                  ...prev,
                                  [exam.id]: e.target.value,
                                }));
                                setVisibleCountMap((prev) => ({ ...prev, [exam.id]: 20 }));
                              }}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                            >
                              <option value="Todas">Todas as disciplinas ({allLinked.length})</option>
                              {disciplines.map((d) => (
                                <option key={d} value={d}>
                                  {d}
                                </option>
                              ))}
                            </select>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setRevealAllMap((prev) => ({ ...prev, [exam.id]: !prev[exam.id] }))
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                              revealAll
                                ? 'bg-[#0B1B3A] text-white border-[#0B1B3A]'
                                : 'bg-white text-[#0B1B3A] border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {revealAll ? (
                              <>
                                <EyeOff className="w-3.5 h-3.5" />
                                Ocultar gabaritos (modo treino)
                              </>
                            ) : (
                              <>
                                <Eye className="w-3.5 h-3.5" />
                                Mostrar todos os gabaritos
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>

                    {filteredLinked.length === 0 ? (
                      <div className="bg-white rounded-lg border border-dashed border-slate-200 p-5 text-xs text-slate-500">
                        As questões individuais desta edição ainda estão sendo vinculadas ao banco. Utilize os destaques
                        do gabarito acima ou acesse o caderno oficial.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {filteredLinked.slice(0, visibleCount).map((q, idx) => {
                          const saved = answerByQuestionId.get(q.id);
                          const isRetrying = Boolean(retryingMap[q.id]);
                          const showSolution = revealAll || (Boolean(saved) && !isRetrying);
                          const chosen = showSolution
                            ? saved?.selectedOption
                            : selectedMap[q.id];

                          return (
                            <div
                              key={q.id}
                              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                  <span className="font-mono font-bold text-[#0B1B3A]">
                                    #{String(idx + 1).padStart(2, '0')}
                                  </span>
                                  <span>·</span>
                                  <span className="font-semibold text-[#0B1B3A]">{q.discipline}</span>
                                  <span>·</span>
                                  <span>{q.subject}</span>
                                  {saved && (
                                    <span
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold ${
                                        saved.isCorrect
                                          ? 'bg-emerald-50 text-emerald-700'
                                          : 'bg-red-50 text-red-700'
                                      }`}
                                    >
                                      {saved.isCorrect ? (
                                        <CheckCircle2 className="w-3 h-3" />
                                      ) : (
                                        <XCircle className="w-3 h-3" />
                                      )}
                                      {saved.isCorrect ? 'Acertou' : 'Errou'}
                                    </span>
                                  )}
                                </div>

                                {saved && !revealAll && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRetryingMap((prev) => ({
                                        ...prev,
                                        [q.id]: !prev[q.id],
                                      }));
                                      setSelectedMap((prev) => {
                                        const next = { ...prev };
                                        delete next[q.id];
                                        return next;
                                      });
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 text-xs font-medium text-slate-600 hover:text-[#0B1B3A] hover:bg-slate-50 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    {isRetrying ? 'Ver resposta anterior' : 'Refazer questão'}
                                  </button>
                                )}
                              </div>

                              <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                                {q.statement}
                              </p>

                              <div className="space-y-2">
                                {q.alternatives.map((alt) => {
                                  const isSelected = chosen === alt.letter;
                                  const isCorrectOpt = alt.letter === q.correctOption;

                                  let style =
                                    'border-slate-200 bg-white hover:border-[#0B1B3A]/50 text-slate-800';
                                  if (showSolution) {
                                    if (isCorrectOpt) {
                                      style = 'border-emerald-500 bg-emerald-50 text-emerald-950 font-medium';
                                    } else if (isSelected && !isCorrectOpt) {
                                      style = 'border-red-400 bg-red-50 text-red-950';
                                    } else {
                                      style = 'border-slate-200 bg-slate-50/50 text-slate-500';
                                    }
                                  } else if (isSelected) {
                                    style = 'border-[#0B1B3A] bg-[#0B1B3A]/5 text-[#0B1B3A] font-medium';
                                  }

                                  return (
                                    <button
                                      key={alt.letter}
                                      type="button"
                                      disabled={showSolution}
                                      onClick={() =>
                                        setSelectedMap((prev) => ({ ...prev, [q.id]: alt.letter }))
                                      }
                                      className={`w-full text-left px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm flex items-start gap-2.5 transition-colors ${style} ${
                                        showSolution ? 'cursor-default' : 'cursor-pointer'
                                      }`}
                                    >
                                      <span
                                        className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                                          showSolution && isCorrectOpt
                                            ? 'bg-emerald-600 text-white'
                                            : showSolution && isSelected && !isCorrectOpt
                                              ? 'bg-red-600 text-white'
                                              : isSelected
                                                ? 'bg-[#0B1B3A] text-white'
                                                : 'bg-slate-100 text-slate-600'
                                        }`}
                                      >
                                        {alt.letter}
                                      </span>
                                      <span className="leading-relaxed">{alt.text}</span>
                                    </button>
                                  );
                                })}
                              </div>

                              {!showSolution && (
                                <div className="flex items-center justify-between gap-2 pt-1">
                                  <button
                                    type="button"
                                    disabled={!selectedMap[q.id] || submittingId === q.id}
                                    onClick={() =>
                                      selectedMap[q.id] && void handleAnswer(q, selectedMap[q.id])
                                    }
                                    className="px-4 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] disabled:opacity-40 cursor-pointer"
                                  >
                                    {submittingId === q.id ? 'Salvando...' : 'Responder e ver comentário'}
                                  </button>
                                </div>
                              )}

                              {showSolution && (
                                <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs text-slate-700">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-emerald-800">
                                      Gabarito oficial: Alternativa {q.correctOption}
                                    </span>
                                  </div>
                                  {q.explanation && (
                                    <LupaCommentaryCard
                                      explanation={q.explanation}
                                      headerLabel={`${q.discipline} · Método LUPA`}
                                      answerBadge={`Gabarito: ${q.correctOption}`}
                                      compact
                                    />
                                  )}
                                  {q.wrongAlternativesAnalysis && (
                                    <p className="leading-relaxed text-slate-600">
                                      <strong className="text-slate-800">Análise das demais:</strong>{' '}
                                      {q.wrongAlternativesAnalysis}
                                    </p>
                                  )}
                                  {(q.legalBasis || q.lawArticle) && (
                                    <p className="text-slate-600">
                                      <strong className="text-slate-800">Fundamento legal:</strong>{' '}
                                      {q.legalBasis} {q.lawArticle ? `— ${q.lawArticle}` : ''}
                                    </p>
                                  )}
                                  {q.memoryTip && (
                                    <p className="text-[#92400E] bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                                      <strong>Dica de prova:</strong> {q.memoryTip}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {filteredLinked.length > visibleCount && (
                          <div className="flex justify-center pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                setVisibleCountMap((prev) => ({
                                  ...prev,
                                  [exam.id]: (prev[exam.id] || 20) + 20,
                                }))
                              }
                              className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0B1B3A] hover:bg-slate-50 cursor-pointer"
                            >
                              Carregar mais questões ({filteredLinked.length - visibleCount} restantes)
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200 text-xs text-slate-500">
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
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-[#0B1B3A] font-semibold hover:bg-slate-50 whitespace-nowrap"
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
