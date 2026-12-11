import React, { useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Circle,
  Lock,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useOabData } from '../../context/OabDataContext';

interface StudyPlanViewProps {
  onOpenUpgrade: () => void;
}

export const StudyPlanView: React.FC<StudyPlanViewProps> = ({ onOpenUpgrade }) => {
  const {
    isPremiumActive,
    featuredEdition,
    studyPlan,
    studyTasks,
    generateStudyPlan,
    toggleStudyTask,
    recalculateDelayedTasks,
  } = useOabData();

  const [modality, setModality] = useState<45 | 90 | 120>(studyPlan?.modality || 90);
  const [hoursPerDay, setHoursPerDay] = useState<number>(studyPlan?.hoursPerDay || 3);
  const [examDate, setExamDate] = useState<string>(studyPlan?.examDate || featuredEdition.firstPhaseDate);
  const [generating, setGenerating] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const todayISO = new Date().toISOString().slice(0, 10);
  const delayedCount = studyTasks.filter((t) => !t.completed && t.scheduledDate < todayISO).length;
  const completedCount = studyTasks.filter((t) => t.completed).length;
  const pct = studyTasks.length > 0 ? Math.round((completedCount / studyTasks.length) * 100) : 0;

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#B8860B]">MEU PLANO DE APROVAÇÃO</p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">
            Plano de Estudos Inteligente (45, 90 ou 120 dias)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Cronograma automatizado pela data oficial da prova, peso no edital OAB/FGV e seu histórico de erros.
          </p>
        </div>
        {studyTasks.length > 0 && (
          <div className="font-mono text-xs text-slate-600 tabular-nums">
            Progresso: <strong className="text-[#0B1B3A]">{completedCount}/{studyTasks.length} dias ({pct}%)</strong>
          </div>
        )}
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

      {/* Visual Schedule List */}
      {studyTasks.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <Calendar className="w-8 h-8 text-[#B8860B] mx-auto" />
          <h3 className="text-base font-semibold text-[#0B1B3A]">Nenhum cronograma ativo ainda</h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Selecione a modalidade acima (45, 90 ou 120 dias) e clique em gerar para montar suas metas diárias de teoria, lei seca, questões e revisões.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {studyTasks.map((task) => {
            const isOverdue = !task.completed && task.scheduledDate < todayISO;
            return (
              <div
                key={task.id}
                className={`bg-white border rounded-xl p-5 transition-colors ${
                  task.completed
                    ? 'border-emerald-200 bg-emerald-50/30'
                    : isOverdue
                    ? 'border-amber-300'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => toggleStudyTask(task)}
                    className="flex items-start gap-3 text-left flex-1 cursor-pointer"
                  >
                    {task.completed ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-2 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-[#0B1B3A]">Dia {task.dayNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{task.scheduledDate}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#0B1B3A]">{task.discipline}</span>
                        {isOverdue && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 font-semibold">Pendente em atraso</span>
                          </>
                        )}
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
