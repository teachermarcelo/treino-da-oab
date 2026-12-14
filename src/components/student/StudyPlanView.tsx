import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Circle,
  Lock,
  Play,
  RefreshCw,
  Scale,
  Shuffle,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useOabData } from '../../context/OabDataContext';
import { OAB_DISCIPLINES } from '../../data/oabSeedData';
import type { Question, StudyTask } from '../../types/oab';
import { formatBrDate } from '../../utils/oabCalendarParser';
import { LupaCommentaryCard } from './LupaCommentaryCard';

interface StudyPlanViewProps {
  onOpenUpgrade: () => void;
}

const CORE_DISCIPLINES = [
  'Ética Profissional',
  'Direito Constitucional',
  'Direito Civil',
  'Processo Civil',
  'Direito Penal',
  'Processo Penal',
  'Direito Administrativo',
  'Direito do Trabalho',
  'Direito Tributário',
  'Direito Empresarial',
];

const HIGH_YIELD_TIPS: Record<string, string[]> = {
  'Ética Profissional': [
    'Prerrogativas do advogado (art. 7º do EAOAB) e direitos da advogada gestante (art. 7º-A).',
    'Honorários advocatícios: prescrição de 5 anos (art. 25), natureza alimentar (SV 47) e quota litis.',
    'Incompatibilidades (art. 28 — proibição total) vs. Impedimentos (art. 30 — proibição parcial).',
    'Infrações disciplinares e quórum de 2/3 para exclusão (arts. 34 a 43).',
  ],
  'Direito Constitucional': [
    'Direitos e garantias fundamentais (art. 5º) e remédios constitucionais (MS, HC, HD, MI, Ação Popular).',
    'Controle de constitucionalidade concentrado (ADI, ADC, ADPF) e legitimados do art. 103.',
    'Organização do Estado: repartição de competências legislativas (arts. 22 a 24).',
    'Processo legislativo: Medidas Provisórias (art. 62) e emendas constitucionais (art. 60).',
  ],
  'Direito Civil': [
    'Negócio jurídico: defeitos (erro, dolo, coação, fraude contra credores) e nulidades.',
    'Obrigações, contratos em espécie, inadimplemento e responsabilidade civil objetiva/subjetiva.',
    'Direito das coisas: posse, usucapião e condomínio edilício.',
    'Direito de família e sucessões: regimes de bens, união estável e ordem de vocação hereditária.',
  ],
  'Processo Civil': [
    'Tutelas provisórias (urgência cautelar/antecipada e evidência — arts. 294 a 311 CPC).',
    'Intervenção de terceiros (chamamento ao processo, denunciação da lide, IDPJ) e litisconsórcio.',
    'Recursos: prazos uniformes de 15 dias úteis (exceto embargos de declaração: 5 dias) e agravo de instrumento (art. 1.015).',
    'Cumprimento de sentença, impugnação e impenhorabilidades.',
  ],
  'Direito Penal': [
    'Teoria do crime: iter criminis, desistência voluntária, arrependimento eficaz e erro de tipo/proibição.',
    'Excludentes de ilicitude (legítima defesa, estado de necessidade) e concurso de pessoas.',
    'Aplicação da pena (sistema trifásico), prescrição e livramento condicional.',
    'Crimes contra a pessoa, contra o patrimônio e contra a Administração Pública.',
  ],
  'Processo Penal': [
    'Inquérito policial, arquivamento, ação penal pública/privada e Acordo de Não Persecução Penal (ANPP — art. 28-A).',
    'Prisões cautelares (flagrante, preventiva, temporária) e medidas cautelares diversas.',
    'Procedimento do Tribunal do Júri (pronúncia, impronúncia, absolvição sumária).',
    'Recursos: RESE (5 dias), Apelação (5 dias) e Revisão Criminal.',
  ],
};

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

interface ActiveStudySession {
  title: string;
  subtitle: string;
  discipline: string;
  legislation: string;
  theoryTopic: string;
  reviewTopic?: string;
  task?: StudyTask;
  questions: Question[];
  isRandomMix: boolean;
}

export const StudyPlanView: React.FC<StudyPlanViewProps> = ({ onOpenUpgrade }) => {
  const {
    isPremiumActive,
    featuredEdition,
    studyPlan,
    studyTasks,
    questions,
    generateStudyPlan,
    toggleStudyTask,
    recalculateDelayedTasks,
    recordAnswer,
  } = useOabData();

  const [modality, setModality] = useState<45 | 90 | 120>(studyPlan?.modality || 90);
  const [hoursPerDay, setHoursPerDay] = useState<number>(studyPlan?.hoursPerDay || 3);
  const [examDate, setExamDate] = useState<string>(studyPlan?.examDate || featuredEdition.firstPhaseDate);
  const [generating, setGenerating] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Interactive Day / Random Ready Plan Session
  const [activeSession, setActiveSession] = useState<ActiveStudySession | null>(null);
  const [sessionIndex, setSessionIndex] = useState(0);
  const [sessionSelections, setSessionSelections] = useState<Record<string, 'A' | 'B' | 'C' | 'D'>>({});
  const [sessionRevealed, setSessionRevealed] = useState<Record<string, boolean>>({});

  const todayISO = new Date().toISOString().slice(0, 10);
  const delayedCount = studyTasks.filter((t) => !t.completed && t.scheduledDate < todayISO).length;
  const completedCount = studyTasks.filter((t) => t.completed).length;
  const pct = studyTasks.length > 0 ? Math.round((completedCount / studyTasks.length) * 100) : 0;

  // Build a randomized ready-to-study question set prioritizing a focus discipline + top core OAB subjects
  const buildRandomQuestionSet = (focusDiscipline?: string, count = 8): Question[] => {
    const pool = questions.length > 0 ? questions : [];
    const primary = focusDiscipline
      ? shuffleArray(pool.filter((q) => q.discipline === focusDiscipline))
      : [];
    const core = shuffleArray(
      pool.filter((q) => q.discipline !== focusDiscipline && CORE_DISCIPLINES.includes(q.discipline)),
    );
    const others = shuffleArray(
      pool.filter((q) => q.discipline !== focusDiscipline && !CORE_DISCIPLINES.includes(q.discipline)),
    );

    const combined: Question[] = [];
    const seen = new Set<string>();
    // Include up to half from the focus discipline + randomized mix of core OAB disciplines
    const takePrimary = focusDiscipline ? primary.slice(0, Math.ceil(count / 2)) : [];
    for (const q of [...takePrimary, ...core, ...primary, ...others]) {
      if (seen.has(q.id)) continue;
      seen.add(q.id);
      combined.push(q);
      if (combined.length >= count) break;
    }
    return combined;
  };

  const openDaySession = (task: StudyTask) => {
    const isMix = task.discipline.toLowerCase().includes('simulado');
    const sessionQuestions = buildRandomQuestionSet(isMix ? 'Ética Profissional' : task.discipline, 8);
    setActiveSession({
      title: `Dia ${task.dayNumber} — ${task.discipline}`,
      subtitle: `${formatBrDate(task.scheduledDate)} · Plano Pronto + Bateria Aleatória das Principais Matérias`,
      discipline: isMix ? 'Ética Profissional' : task.discipline,
      legislation: task.legislationReading,
      theoryTopic: task.theoryTopic,
      reviewTopic: task.reviewTopic,
      task,
      questions: sessionQuestions,
      isRandomMix: isMix,
    });
    setSessionIndex(0);
    setSessionSelections({});
    setSessionRevealed({});
  };

  const openRandomReadyPlan = () => {
    const coreDiscs = OAB_DISCIPLINES.filter((d) => d.group === 'Núcleo Ouro');
    const picked = coreDiscs[Math.floor(Math.random() * coreDiscs.length)] || OAB_DISCIPLINES[0];
    const sessionQuestions = buildRandomQuestionSet(picked.name, 10);
    setActiveSession({
      title: `Plano Pronto Aleatório — Principais Matérias da OAB`,
      subtitle: `Foco sorteado: ${picked.name} + Núcleo Ouro (Ética, Constitucional, Civil, Penal e Processos)`,
      discipline: picked.name,
      legislation: picked.keyLegislation,
      theoryTopic: `Revisão dirigida em ${picked.name} combinada com questões sorteadas das matérias de maior peso no edital FGV.`,
      reviewTopic: 'Núcleo Ouro (38 das 80 questões da 1ª Fase) + Núcleo Intermediário (24 questões).',
      questions: sessionQuestions,
      isRandomMix: true,
    });
    setSessionIndex(0);
    setSessionSelections({});
    setSessionRevealed({});
  };

  const handleGenerate = async () => {
    if (!isPremiumActive) {
      onOpenUpgrade();
      return;
    }
    setGenerating(true);
    setFeedback(null);
    try {
      await generateStudyPlan(modality, hoursPerDay, examDate);
      setFeedback(`Plano inteligente de ${modality} dias gerado e salvo considerando pesos do edital e seus erros.`);
    } finally {
      setGenerating(false);
    }
  };

  const handleRecalculate = async () => {
    setRecalculating(true);
    setFeedback(null);
    try {
      await recalculateDelayedTasks();
      setFeedback('Cronograma recalculado a partir de hoje sem perder nenhuma disciplina pendente.');
    } finally {
      setRecalculating(false);
    }
  };

  const activeQuestion = activeSession?.questions[sessionIndex];
  const sessionStats = useMemo(() => {
    if (!activeSession) return { answered: 0, correct: 0 };
    let answered = 0;
    let correct = 0;
    activeSession.questions.forEach((q) => {
      if (sessionRevealed[q.id]) {
        answered++;
        if (sessionSelections[q.id] === q.correctOption) correct++;
      }
    });
    return { answered, correct };
  }, [activeSession, sessionRevealed, sessionSelections]);

  // Interactive Study Session View (when clicking any day card or "Plano Pronto Aleatório")
  if (activeSession) {
    const tips =
      HIGH_YIELD_TIPS[activeSession.discipline] || [
        `Priorize os artigos-chave de ${activeSession.discipline} cobrados nos últimos exames FGV.`,
        'Resolva a bateria aleatória abaixo marcando as palavras-chave do caso concreto.',
        'Ao errar uma questão, revise o fundamento legal e adicione ao seu Caderno de Erros.',
      ];

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveSession(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0B1B3A] hover:bg-slate-50 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar ao Cronograma
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openRandomReadyPlan}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0B1B3A] hover:bg-slate-50 cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5 text-[#D4A017]" />
              Sortear Novo Plano Aleatório
            </button>
            {activeSession.task && (
              <button
                type="button"
                onClick={async () => {
                  if (activeSession.task && !activeSession.task.completed) {
                    await toggleStudyTask(activeSession.task);
                  }
                  setActiveSession(null);
                  setFeedback(`Dia ${activeSession.task?.dayNumber} marcado como concluído!`);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {activeSession.task.completed ? 'Dia já concluído' : 'Concluir Dia de Estudo'}
              </button>
            )}
          </div>
        </div>

        {/* Session Header & Study Guide */}
        <div className="bg-[#0B1B3A] text-white rounded-xl p-6 space-y-4 border border-[#E5B84B]/30">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#F5C443] uppercase tracking-wider">
                Plano Pronto de Estudo · Principais Matérias
              </p>
              <h2 className="font-editorial text-2xl font-bold mt-1">{activeSession.title}</h2>
              <p className="text-xs text-slate-300 mt-1">{activeSession.subtitle}</p>
            </div>
            <div className="rounded-lg bg-white/10 border border-white/15 px-4 py-2.5 text-right">
              <p className="text-[11px] text-slate-300">Desempenho nesta sessão</p>
              <p className="font-mono text-lg font-bold text-[#F5C443] tabular-nums">
                {sessionStats.correct}/{sessionStats.answered} acertos
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg bg-white/5 border border-white/10 p-3.5 space-y-1.5">
              <p className="font-semibold text-[#F5C443] flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" />
                1. Roteiro Teórico & Pontos de Alta Incidência
              </p>
              <p className="text-slate-200">{activeSession.theoryTopic}</p>
              <ul className="space-y-1 pt-1 text-slate-300 list-disc list-inside">
                {tips.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg bg-white/5 border border-white/10 p-3.5 space-y-2">
              <p className="font-semibold text-[#F5C443] flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5" />
                2. Lei Seca Obrigatória & Revisão
              </p>
              <p className="text-slate-200">{activeSession.legislation}</p>
              {activeSession.reviewTopic && (
                <p className="text-slate-300 pt-1 border-t border-white/10">
                  <strong className="text-white">Revisão espaçada:</strong> {activeSession.reviewTopic}
                </p>
              )}
              <div className="pt-1 flex flex-wrap gap-1.5">
                {Array.from(new Set(activeSession.questions.map((q) => q.discipline))).map((disc) => (
                  <span
                    key={disc}
                    className="px-2 py-0.5 rounded bg-white/10 text-[11px] font-medium text-slate-200"
                  >
                    {disc}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Randomized Interactive Practice Battery */}
        {activeQuestion ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono font-bold text-[#0B1B3A] bg-[#FEFCE8] border border-amber-200 px-2.5 py-1 rounded-md">
                  Questão {sessionIndex + 1} de {activeSession.questions.length}
                </span>
                <span className="font-semibold text-[#0B1B3A]">{activeQuestion.discipline}</span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-600">{activeQuestion.subject}</span>
                <span className="text-slate-400">·</span>
                <span className="font-mono text-slate-500">{activeQuestion.year}</span>
              </div>

              <div className="flex items-center gap-1.5">
                {activeSession.questions.map((q, idx) => {
                  const done = sessionRevealed[q.id];
                  const ok = done && sessionSelections[q.id] === q.correctOption;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setSessionIndex(idx)}
                      className={`w-7 h-7 rounded-md text-xs font-mono font-bold transition-colors cursor-pointer ${
                        idx === sessionIndex
                          ? 'bg-[#0B1B3A] text-white'
                          : done
                          ? ok
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-800'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="text-sm sm:text-base text-slate-800 leading-relaxed whitespace-pre-line">
              {activeQuestion.statement}
            </p>

            <div className="space-y-2.5">
              {activeQuestion.alternatives.map((alt) => {
                const chosen = sessionSelections[activeQuestion.id] === alt.letter;
                const revealed = Boolean(sessionRevealed[activeQuestion.id]);
                const isCorrect = alt.letter === activeQuestion.correctOption;

                let cls = 'border-slate-200 bg-white hover:border-[#0B1B3A]/50 text-slate-800';
                if (revealed && isCorrect) {
                  cls = 'border-emerald-500 bg-emerald-50 text-emerald-950 font-medium';
                } else if (revealed && chosen && !isCorrect) {
                  cls = 'border-red-400 bg-red-50 text-red-950';
                } else if (chosen) {
                  cls = 'border-[#0B1B3A] bg-slate-50 text-[#0B1B3A] font-medium';
                }

                return (
                  <button
                    key={alt.letter}
                    type="button"
                    disabled={revealed}
                    onClick={() =>
                      setSessionSelections((prev) => ({ ...prev, [activeQuestion.id]: alt.letter }))
                    }
                    className={`w-full text-left rounded-xl border p-3.5 text-sm transition-colors flex items-start gap-3 cursor-pointer disabled:cursor-default ${cls}`}
                  >
                    <span className="w-6 h-6 rounded-md bg-slate-100 text-[#0B1B3A] font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {alt.letter}
                    </span>
                    <span className="leading-relaxed flex-1">{alt.text}</span>
                    {revealed && isCorrect && <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />}
                    {revealed && chosen && !isCorrect && <XCircle className="w-5 h-5 text-red-600 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {sessionRevealed[activeQuestion.id] && (
              <div className="rounded-xl bg-[#FEFCE8] border border-amber-200 p-4 space-y-2.5 text-xs text-slate-800">
                <p className="font-bold text-[#0B1B3A]">
                  Gabarito: Alternativa {activeQuestion.correctOption} · {activeQuestion.lawArticle}
                </p>
                <LupaCommentaryCard
                  explanation={activeQuestion.explanation}
                  headerLabel={`${activeQuestion.discipline} · Método LUPA`}
                  answerBadge={`Gabarito: ${activeQuestion.correctOption}`}
                  compact
                />
                <p className="text-slate-600">
                  <strong>Base legal:</strong> {activeQuestion.legalBasis}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={sessionIndex === 0}
                onClick={() => setSessionIndex((i) => Math.max(0, i - 1))}
                className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                Anterior
              </button>

              <div className="flex items-center gap-2">
                {!sessionRevealed[activeQuestion.id] ? (
                  <button
                    type="button"
                    disabled={!sessionSelections[activeQuestion.id]}
                    onClick={async () => {
                      const picked = sessionSelections[activeQuestion.id];
                      if (!picked) return;
                      setSessionRevealed((prev) => ({ ...prev, [activeQuestion.id]: true }));
                      await recordAnswer(activeQuestion, picked);
                    }}
                    className="px-5 py-2.5 rounded-lg bg-[#EAB308] hover:bg-[#FACC15] text-[#0B1B3A] text-xs font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Responder e Ver Comentário
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (sessionIndex + 1 < activeSession.questions.length) {
                        setSessionIndex((i) => i + 1);
                      } else {
                        openRandomReadyPlan();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#0B1B3A] hover:bg-[#132952] text-white text-xs font-bold cursor-pointer"
                  >
                    {sessionIndex + 1 < activeSession.questions.length
                      ? 'Próxima Questão'
                      : 'Sortear Nova Bateria Aleatória'}
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
            Nenhuma questão disponível no banco para esta combinação.
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#B8860B]">MEU PLANO DE APROVAÇÃO</p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">
            Plano de Estudos Inteligente (45, 90 ou 120 dias)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Clique em qualquer dia do cronograma para abrir o roteiro pronto com questões comentadas, ou inicie um plano pronto aleatório agora.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={openRandomReadyPlan}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#EAB308] hover:bg-[#FACC15] text-[#0B1B3A] text-xs font-bold shadow-xs cursor-pointer"
          >
            <Shuffle className="w-4 h-4" />
            Plano Pronto Aleatório (Principais Matérias)
          </button>
          {studyTasks.length > 0 && (
            <div className="font-mono text-xs text-slate-600 tabular-nums">
              Progresso: <strong className="text-[#0B1B3A]">{completedCount}/{studyTasks.length} dias ({pct}%)</strong>
            </div>
          )}
        </div>
      </div>

      {/* Modality Selector */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {(
          [
            {
              days: 45 as const,
              title: 'Plano 45 Dias',
              subtitle: 'Preparação intensiva',
              desc: 'Foco máximo no Núcleo Ouro (Ética, Constitucional, Civil, Penal e Processos) e revisão acelerada.',
            },
            {
              days: 90 as const,
              title: 'Plano 90 Dias',
              subtitle: 'Preparação intermediária',
              desc: 'Equilíbrio ideal entre teoria dirigida, leitura da legislação, baterias de questões e simulados.',
            },
            {
              days: 120 as const,
              title: 'Plano 120 Dias',
              subtitle: 'Preparação completa',
              desc: 'Construção sólida de base jurídica nas 20 disciplinas, revisões espaçadas e treinos integrais.',
            },
          ] as const
        ).map((opt) => (
          <button
            key={opt.days}
            type="button"
            onClick={() => setModality(opt.days)}
            className={`text-left p-5 rounded-xl border transition-colors cursor-pointer ${
              modality === opt.days
                ? 'bg-[#0B1B3A] text-white border-[#0B1B3A]'
                : 'bg-white text-[#0F172A] border-slate-200 hover:border-[#0B1B3A]/50'
            }`}
          >
            <p className={`text-xs font-semibold ${modality === opt.days ? 'text-[#EAB308]' : 'text-[#B8860B]'}`}>
              {opt.subtitle}
            </p>
            <h3 className="font-editorial text-xl font-semibold mt-1">{opt.title}</h3>
            <p className={`text-xs mt-2 leading-relaxed ${modality === opt.days ? 'text-slate-300' : 'text-slate-600'}`}>
              {opt.desc}
            </p>
          </button>
        ))}
      </div>

      {/* Configuration Form */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Tempo disponível por dia ({hoursPerDay}h/dia)
            </label>
            <input
              type="range"
              min={1}
              max={10}
              value={hoursPerDay}
              onChange={(e) => setHoursPerDay(Number(e.target.value))}
              className="w-full accent-[#0B1B3A]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Data oficial da prova (Calendário OAB)
            </label>
            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerate}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {isPremiumActive ? <Sparkles className="w-4 h-4 text-[#EAB308]" /> : <Lock className="w-4 h-4 text-[#EAB308]" />}
              {generating ? 'Gerando cronograma...' : studyPlan ? 'Regerar meu plano' : 'Gerar cronograma'}
            </button>
            {studyTasks.length > 0 && (
              <button
                type="button"
                disabled={recalculating}
                onClick={handleRecalculate}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-slate-300 text-xs font-semibold text-[#0B1B3A] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${recalculating ? 'animate-spin' : ''}`} />
                Recalcular atrasos {delayedCount > 0 ? `(${delayedCount})` : ''}
              </button>
            )}
          </div>
        </div>

        {feedback && (
          <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5">
            {feedback}
          </p>
        )}
      </div>

      {/* Visual Schedule List — Every Day Card is Clickable */}
      {studyTasks.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
          <Calendar className="w-8 h-8 text-[#B8860B] mx-auto" />
          <h3 className="text-base font-semibold text-[#0B1B3A]">Nenhum cronograma ativo ainda</h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Selecione a modalidade acima (45, 90 ou 120 dias) para gerar seu cronograma, ou comece agora com um treino pronto aleatório das matérias principais.
          </p>
          <button
            type="button"
            onClick={openRandomReadyPlan}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B1B3A] hover:bg-[#132952] text-white text-xs font-bold cursor-pointer"
          >
            <Shuffle className="w-4 h-4 text-[#F5C443]" />
            Iniciar Plano Pronto Aleatório Agora
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {studyTasks.map((task) => {
            const isOverdue = !task.completed && task.scheduledDate < todayISO;
            return (
              <div
                key={task.id}
                className={`bg-white border rounded-xl p-5 transition-all hover:shadow-sm ${
                  task.completed
                    ? 'border-emerald-200 bg-emerald-50/30'
                    : isOverdue
                    ? 'border-amber-300 hover:border-amber-400'
                    : 'border-slate-200 hover:border-[#0B1B3A]/40'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  {/* Left: Check toggle */}
                  <button
                    type="button"
                    onClick={() => void toggleStudyTask(task)}
                    title={task.completed ? 'Desmarcar dia concluído' : 'Marcar dia como concluído'}
                    className="shrink-0 mt-0.5 cursor-pointer"
                    aria-label={task.completed ? 'Desmarcar dia' : 'Marcar dia concluído'}
                  >
                    {task.completed ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                    ) : (
                      <Circle className="w-5 h-5 text-slate-400 hover:text-[#0B1B3A]" />
                    )}
                  </button>

                  {/* Center: Clickable Day Card opening the ready-to-study random training */}
                  <button
                    type="button"
                    onClick={() => openDaySession(task)}
                    className="flex-1 text-left space-y-2 cursor-pointer group"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-[#0B1B3A]">Dia {task.dayNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{formatBrDate(task.scheduledDate)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#0B1B3A] group-hover:text-[#B45309] transition-colors">
                          {task.discipline}
                        </span>
                        {isOverdue && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 font-semibold">Pendente em atraso</span>
                          </>
                        )}
                      </div>

                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0B1B3A] group-hover:bg-[#132952] text-white text-[11px] font-semibold transition-colors">
                        <Play className="w-3 h-3 text-[#F5C443]" />
                        Abrir Treino Pronto
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs text-slate-700">
                      <div>
                        <span className="font-semibold text-[#0B1B3A]">1. Teoria:</span> {task.theoryTopic}
                      </div>
                      <div>
                        <span className="font-semibold text-[#0B1B3A]">2. Legislação:</span> {task.legislationReading}
                      </div>
                      <div>
                        <span className="font-semibold text-[#0B1B3A]">3. Meta de questões:</span>{' '}
                        <span className="font-mono">{task.questionsTarget} questões</span>
                      </div>
                      {task.reviewTopic && (
                        <div>
                          <span className="font-semibold text-[#0B1B3A]">4. Revisão:</span> {task.reviewTopic}
                        </div>
                      )}
                      {task.practicalActivity && (
                        <div className="md:col-span-2">
                          <span className="font-semibold text-[#0B1B3A]">5. Atividade prática:</span>{' '}
                          {task.practicalActivity}
                        </div>
                      )}
                    </div>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
