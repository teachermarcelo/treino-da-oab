import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Eye,
  EyeOff,
  Filter,
  Lock,
  RotateCcw,
  Search,
  Sparkles,
  XCircle,
  AlertCircle,
} from 'lucide-react';
import { useOabData } from '../../context/OabDataContext';
import { OAB_DISCIPLINES } from '../../data/oabSeedData';
import type { Question } from '../../types/oab';
import { analyzeQuestionWithLupa } from '../../utils/lupaAnalyzer';
import { LupaHighlightedText } from './LupaTipsView';
import { LupaCommentaryCard } from './LupaCommentaryCard';

interface QuestionBankViewProps {
  initialDiscipline?: string;
  initialLupaEnabled?: boolean;
  onAskProfessor: (questionContext: string) => void;
  onOpenUpgrade: () => void;
}

export const QuestionBankView: React.FC<QuestionBankViewProps> = ({
  initialDiscipline = 'Todas',
  initialLupaEnabled = false,
  onAskProfessor,
  onOpenUpgrade,
}) => {
  const {
    questions,
    answers,
    favorites,
    isPremiumActive,
    recordAnswer,
    toggleFavorite,
    toggleErrorBook,
  } = useOabData();

  const [disciplineFilter, setDisciplineFilter] = useState(initialDiscipline);
  const [difficultyFilter, setDifficultyFilter] = useState<'todas' | 'facil' | 'media' | 'dificil'>('todas');
  const [statusFilter, setStatusFilter] = useState<
    'todas' | 'nao_respondidas' | 'respondidas' | 'erradas' | 'acertadas'
  >('todas');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMap, setSelectedMap] = useState<Record<string, 'A' | 'B' | 'C' | 'D'>>({});
  const [submittedMap, setSubmittedMap] = useState<Record<string, boolean>>({});
  const [sessionAnsweredMap, setSessionAnsweredMap] = useState<Record<string, boolean>>({});
  const [retryingMap, setRetryingMap] = useState<Record<string, boolean>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(30);
  const [lupaMode, setLupaMode] = useState(initialLupaEnabled);

  const answersByQuestion = useMemo(() => {
    const m = new Map<string, (typeof answers)[0]>();
    answers.forEach((a) => m.set(a.questionId, a));
    return m;
  }, [answers]);

  const completedInBankCount = useMemo(
    () => questions.filter((q) => answersByQuestion.has(q.id)).length,
    [answersByQuestion, questions],
  );

  const favoriteIds = useMemo(() => new Set(favorites.map((f) => f.questionId)), [favorites]);

  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (disciplineFilter !== 'Todas' && q.discipline !== disciplineFilter) return false;
      if (difficultyFilter !== 'todas' && q.difficulty !== difficultyFilter) return false;
      const ans = answersByQuestion.get(q.id);
      if (statusFilter === 'nao_respondidas' && ans && !sessionAnsweredMap[q.id]) return false;
      if (statusFilter === 'respondidas' && !ans) return false;
      if (statusFilter === 'erradas' && (!ans || ans.isCorrect)) return false;
      if (statusFilter === 'acertadas' && (!ans || !ans.isCorrect)) return false;
      if (searchTerm.trim()) {
        const s = searchTerm.toLowerCase();
        const hay = `${q.discipline} ${q.subject} ${q.subsubject || ''} ${q.statement} ${q.lawArticle}`.toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });
  }, [answersByQuestion, difficultyFilter, disciplineFilter, questions, searchTerm, sessionAnsweredMap, statusFilter]);

  const hidingCompleted = statusFilter === 'nao_respondidas';
  const reviewingCompleted = statusFilter === 'respondidas';

  const handleConfirmAnswer = async (q: Question) => {
    const chosen = selectedMap[q.id];
    if (!chosen) return;
    setSavingId(q.id);
    // Keep question visible in the current session even if "Ocultar questões realizadas" is active
    setSessionAnsweredMap((prev) => ({ ...prev, [q.id]: true }));
    try {
      await recordAnswer(q, chosen);
      setRetryingMap((prev) => ({ ...prev, [q.id]: false }));
      setSubmittedMap((prev) => ({ ...prev, [q.id]: true }));
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">
            Banco de Questões OAB
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Filtre por disciplina, assunto ou dificuldade e receba correção imediata com fundamento legal atualizado.
          </p>
        </div>
        <p className="text-xs font-mono text-slate-500 tabular-nums">
          {filteredQuestions.length} questões encontradas
        </p>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por assunto, lei ou termo..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1B3A]"
            />
          </div>

          <select
            value={disciplineFilter}
            onChange={(e) => setDisciplineFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0B1B3A]"
          >
            <option value="Todas">Todas as disciplinas</option>
            {OAB_DISCIPLINES.map((d) => (
              <option key={d.name} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={difficultyFilter}
            onChange={(e) => setDifficultyFilter(e.target.value as typeof difficultyFilter)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0B1B3A]"
          >
            <option value="todas">Qualquer dificuldade</option>
            <option value="facil">Nível Fácil</option>
            <option value="media">Nível Médio</option>
            <option value="dificil">Nível Difícil</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as typeof statusFilter);
              setSessionAnsweredMap({});
              setVisibleCount(30);
            }}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0B1B3A]"
          >
            <option value="todas">Todos os status</option>
            <option value="nao_respondidas">Não respondidas</option>
            <option value="respondidas">Já realizadas (rever)</option>
            <option value="erradas">Respondidas com erro</option>
            <option value="acertadas">Já acertadas</option>
          </select>
        </div>

        {/* Quick Action Buttons: Ocultar realizadas / Rever realizadas */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setStatusFilter(hidingCompleted ? 'todas' : 'nao_respondidas');
                setSessionAnsweredMap({});
                setVisibleCount(30);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                hidingCompleted
                  ? 'bg-[#0B1B3A] border-[#0B1B3A] text-white'
                  : 'bg-white border-slate-300 text-[#0B1B3A] hover:bg-slate-50'
              }`}
            >
              {hidingCompleted ? <Eye className="w-3.5 h-3.5 text-[#EAB308]" /> : <EyeOff className="w-3.5 h-3.5" />}
              {hidingCompleted
                ? `Mostrar questões realizadas (${completedInBankCount})`
                : `Ocultar questões realizadas (${completedInBankCount})`}
            </button>

            <button
              type="button"
              onClick={() => {
                setStatusFilter(reviewingCompleted ? 'todas' : 'respondidas');
                setSessionAnsweredMap({});
                setVisibleCount(30);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                reviewingCompleted
                  ? 'bg-[#FEFCE8] border-[#EAB308] text-[#0B1B3A]'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {reviewingCompleted
                ? 'Sair da revisão (ver todas)'
                : `Rever realizadas (${completedInBankCount})`}
            </button>

            <button
              type="button"
              onClick={() => setLupaMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                lupaMode
                  ? 'bg-[#EAB308] border-[#CA8A04] text-[#0B1B3A] shadow-xs'
                  : 'bg-white border-amber-300 text-[#0B1B3A] hover:bg-amber-50'
              }`}
              title="Ativa o Método LUPA: destaca comando (L), armadilhas (U), ruído para anular (P) e palavras prioritárias (A)"
            >
              <Search className="w-3.5 h-3.5" />
              {lupaMode ? 'Modo LUPA Ativo' : 'Ativar Modo LUPA'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <div className="flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5" />
              <span>
                {isPremiumActive
                  ? 'Plano Premium ativo'
                  : 'Plano Gratuito · R$ 9,90/mês libera todo o banco'}
              </span>
            </div>
            {(disciplineFilter !== 'Todas' || difficultyFilter !== 'todas' || statusFilter !== 'todas' || searchTerm) && (
              <button
                type="button"
                onClick={() => {
                  setDisciplineFilter('Todas');
                  setDifficultyFilter('todas');
                  setStatusFilter('todas');
                  setSessionAnsweredMap({});
                  setSearchTerm('');
                  setVisibleCount(30);
                }}
                className="text-[#0B1B3A] font-semibold hover:underline cursor-pointer"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>

        {lupaMode && (
          <div className="rounded-lg bg-[#FFFDF5] border border-[#EAB308]/50 px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-700">
            <span className="font-bold text-[#0B1B3A]">Legenda Método LUPA:</span>
            <span className="inline-flex items-center gap-1">
              <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-950 font-semibold border-b border-blue-500">L</span>
              Comando
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-900 font-bold underline decoration-red-600">U</span>
              Armadilhas
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-400 line-through">P</span>
              Ruído (anular)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-950 font-semibold">A</span>
              Palavras prioritárias
            </span>
          </div>
        )}
      </div>

      {/* Question Cards */}
      {filteredQuestions.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-base font-semibold text-[#0B1B3A]">Nenhuma questão encontrada para esses filtros</p>
          <p className="text-sm text-slate-500">Tente ampliar a disciplina ou remover o termo de busca.</p>
        </div>
      ) : (
        <div className="space-y-5">
          {filteredQuestions.slice(0, visibleCount).map((q, index) => {
            const locked = !q.isFree && !isPremiumActive;
            const existingAns = answersByQuestion.get(q.id);
            const isRetrying = Boolean(retryingMap[q.id]);
            const isRevealed = !isRetrying && Boolean(submittedMap[q.id] || existingAns);
            const chosenOption = isRetrying
              ? selectedMap[q.id]
              : selectedMap[q.id] || existingAns?.selectedOption;
            const isFav = favoriteIds.has(q.id);
            const inErrorBook = existingAns?.inErrorBook ?? false;

            return (
              <article key={q.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span className="font-mono font-semibold text-[#0B1B3A]">#{String(index + 1).padStart(2, '0')}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#0B1B3A]">{q.discipline}</span>
                    <span aria-hidden="true">·</span>
                    <span>{q.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span>{q.board} ({q.year})</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {q.difficulty === 'facil' ? 'Fácil' : q.difficulty === 'media' ? 'Média' : 'Difícil'}
                    </span>
                    {q.isDemo && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-500">Questão Demonstrativa Autoral</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {hidingCompleted && sessionAnsweredMap[q.id] && isRevealed && (
                      <button
                        type="button"
                        onClick={() => {
                          setSessionAnsweredMap((prev) => {
                            const next = { ...prev };
                            delete next[q.id];
                            return next;
                          });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                        title="Ocultar esta questão da lista após ler o comentário"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        Ocultar esta
                      </button>
                    )}
                    {!locked && existingAns && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isRetrying) {
                            setRetryingMap((prev) => ({ ...prev, [q.id]: false }));
                          } else {
                            setRetryingMap((prev) => ({ ...prev, [q.id]: true }));
                            setSubmittedMap((prev) => ({ ...prev, [q.id]: false }));
                            setSelectedMap((prev) => {
                              const next = { ...prev };
                              delete next[q.id];
                              return next;
                            });
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {isRetrying ? 'Ver resposta anterior' : 'Refazer questão'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleFavorite(q)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                        isFav
                          ? 'bg-[#FEFCE8] border-[#EAB308] text-[#0B1B3A]'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${isFav ? 'fill-[#EAB308] text-[#B8860B]' : ''}`} />
                      {isFav ? 'Favoritada' : 'Favoritar'}
                    </button>
                  </div>
                </div>

                {locked ? (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 text-[#0B1B3A] font-semibold text-sm">
                        <Lock className="w-4 h-4 text-[#B8860B]" />
                        <span>Questão exclusiva do Plano Premium</span>
                      </div>
                      <p className="text-xs text-slate-600 max-w-xl">
                        {q.statement.slice(0, 145)}... Assine o Plano Premium por R$ 9,90/mês para resolver esta questão com comentário completo, análise de cada alternativa e jurisprudência.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenUpgrade}
                      className="px-4 py-2.5 rounded-lg bg-[#EAB308] text-[#0B1B3A] text-xs font-semibold hover:bg-[#FACC15] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Liberar por R$ 9,90/mês
                    </button>
                  </div>
                ) : (
                  <>
                    {lupaMode && (() => {
                      const lupaInfo = analyzeQuestionWithLupa(
                        q.statement,
                        q.alternatives.map((a) => a.text),
                      );
                      return (
                        <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2 text-[11px] flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700">
                          <span>
                            <strong className="text-blue-900">L · Comando:</strong>{' '}
                            {lupaInfo.commandType === 'incorreta' ? (
                              <span className="font-bold text-red-700">Atenção — pede a INCORRETA / EXCEÇÃO</span>
                            ) : (
                              <span>{lupaInfo.commandSentence || 'Leia a frase final primeiro'}</span>
                            )}
                          </span>
                          {lupaInfo.trapsFound.length > 0 && (
                            <span>
                              <strong className="text-red-800">U · Armadilhas ({lupaInfo.trapsFound.length}):</strong>{' '}
                              {lupaInfo.trapsFound.slice(0, 5).join(', ')}
                            </span>
                          )}
                        </div>
                      );
                    })()}

                    <p className="text-[15px] text-slate-800 leading-relaxed">
                      {lupaMode ? <LupaHighlightedText text={q.statement} /> : q.statement}
                    </p>

                    <div className="space-y-2.5">
                      {q.alternatives.map((alt) => {
                        const isPicked = chosenOption === alt.letter;
                        const isCorrectOpt = alt.letter === q.correctOption;
                        let optClass = 'bg-white border-slate-200 hover:border-[#0B1B3A]/50 text-slate-800';
                        if (isRevealed) {
                          if (isCorrectOpt) optClass = 'bg-emerald-50 border-emerald-600 text-emerald-950';
                          else if (isPicked) optClass = 'bg-red-50 border-red-600 text-red-950';
                        } else if (isPicked) {
                          optClass = 'bg-[#0B1B3A]/5 border-[#0B1B3A] text-[#0B1B3A]';
                        }

                        return (
                          <button
                            key={alt.letter}
                            type="button"
                            onClick={() => {
                              setSelectedMap((prev) => ({ ...prev, [q.id]: alt.letter }));
                              if (isRevealed) {
                                setSubmittedMap((prev) => ({ ...prev, [q.id]: false }));
                              }
                            }}
                            className={`w-full text-left p-3.5 rounded-lg border transition-colors flex items-start gap-3 cursor-pointer ${optClass}`}
                          >
                            <span
                              className={`font-mono text-xs font-semibold w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5 ${
                                isRevealed && isCorrectOpt
                                  ? 'bg-emerald-700 text-white'
                                  : isRevealed && isPicked && !isCorrectOpt
                                  ? 'bg-red-700 text-white'
                                  : isPicked
                                  ? 'bg-[#0B1B3A] text-[#EAB308]'
                                  : 'bg-slate-100 text-[#0B1B3A]'
                              }`}
                            >
                              {alt.letter}
                            </span>
                            <span className="text-sm leading-relaxed">
                              {lupaMode ? (
                                <LupaHighlightedText
                                  text={alt.text}
                                  options={{ showCommand: false, showNoise: false, showTraps: true, showPriority: true }}
                                />
                              ) : (
                                alt.text
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <button
                        type="button"
                        disabled={!selectedMap[q.id] || savingId === q.id}
                        onClick={() => handleConfirmAnswer(q)}
                        className="px-5 py-2.5 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        {savingId === q.id ? 'Corrigindo...' : isRevealed ? 'Responder novamente' : 'Responder questão'}
                      </button>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleErrorBook(q)}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                            inErrorBook
                              ? 'bg-red-50 border-red-200 text-red-800'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <AlertCircle className="w-3.5 h-3.5" />
                          {inErrorBook ? 'No Caderno de Erros' : 'Adicionar aos Erros'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onAskProfessor(
                              `Disciplina: ${q.discipline} (${q.subject})\nEnunciado: ${q.statement}\nGabarito: ${q.correctOption}\nFundamento: ${q.lawArticle}`,
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#EAB308]/60 bg-[#FEFCE8] text-[#0B1B3A] text-xs font-semibold hover:bg-[#FEF9C3] transition-colors cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#B8860B]" />
                          Tirar dúvida com Professor OAB
                        </button>
                      </div>
                    </div>

                    {/* Detailed Post-Answer Explanation */}
                    {isRevealed && (
                      <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-5 space-y-3.5">
                        <div className="flex items-center gap-2">
                          {chosenOption === q.correctOption ? (
                            <>
                              <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                              <span className="text-sm font-semibold text-emerald-800">
                                Você acertou! Alternativa correta: {q.correctOption}
                              </span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-5 h-5 text-red-700" />
                              <span className="text-sm font-semibold text-red-800">
                                Você marcou {chosenOption}. Gabarito oficial: {q.correctOption} (salva automaticamente no Caderno de Erros)
                              </span>
                            </>
                          )}
                        </div>

                        <div className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
                          <LupaCommentaryCard
                            explanation={q.explanation}
                            headerLabel={`${q.discipline} · Método LUPA`}
                            answerBadge={`Gabarito: ${q.correctOption}`}
                            fallbackLabel="Explicação:"
                          />
                          <p>
                            <strong className="text-[#0B1B3A]">Artigo de lei relacionado:</strong> {q.lawArticle} ({q.legalBasis})
                          </p>
                        </div>

                        {isPremiumActive ? (
                          <div className="space-y-2.5 pt-2 border-t border-slate-200 text-sm text-slate-700">
                            {q.wrongAlternativesAnalysis && (
                              <p>
                                <strong className="text-[#0B1B3A]">Por que as outras estão incorretas:</strong>{' '}
                                {q.wrongAlternativesAnalysis}
                              </p>
                            )}
                            {q.jurisprudence && (
                              <p>
                                <strong className="text-[#0B1B3A]">Jurisprudência pertinente:</strong> {q.jurisprudence}
                              </p>
                            )}
                            {q.memoryTip && (
                              <div className="bg-[#FEFCE8] border border-[#EAB308]/50 rounded-lg p-3 text-xs text-[#0B1B3A]">
                                <strong>Dica para memorizar:</strong> {q.memoryTip}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
                            <span>
                              No Plano Premium você visualiza a análise de cada alternativa errada, jurisprudência STF/STJ e dicas de memorização.
                            </span>
                            <button
                              type="button"
                              onClick={onOpenUpgrade}
                              className="font-semibold text-[#0B1B3A] underline decoration-[#EAB308] whitespace-nowrap cursor-pointer"
                            >
                              Conhecer Premium (R$ 9,90)
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </article>
            );
          })}

          {filteredQuestions.length > visibleCount && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((n) => n + 30)}
                className="px-5 py-2.5 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] transition-colors cursor-pointer"
              >
                Carregar mais questões ({visibleCount} de {filteredQuestions.length})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
