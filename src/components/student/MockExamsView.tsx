import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Flag,
  Lock,
  Pause,
  Play,
  Save,
  SlidersHorizontal,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useOabData } from '../../context/OabDataContext';
import { OAB_DISCIPLINES } from '../../data/oabSeedData';
import type { MockExam, Question } from '../../types/oab';
import { LupaCommentaryCard } from './LupaCommentaryCard';

interface MockExamsViewProps {
  onOpenUpgrade: () => void;
}

const PAUSED_MOCK_STORAGE_KEY = 'oab_paused_mock_session_v1';

interface SavedMockSession {
  id: string;
  title: string;
  mode: string;
  itemIds: string[];
  totalSeconds: number;
  secondsLeft: number;
  currentIdx: number;
  pickedAnswers: Record<string, 'A' | 'B' | 'C' | 'D'>;
  flaggedIds: Record<string, boolean>;
  savedAt: string;
}

function readSavedMockSession(): SavedMockSession | null {
  try {
    const raw = window.localStorage.getItem(PAUSED_MOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedMockSession;
    if (!parsed || !parsed.id || !Array.isArray(parsed.itemIds) || parsed.itemIds.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeSavedMockSession(session: SavedMockSession | null): void {
  try {
    if (!session) {
      window.localStorage.removeItem(PAUSED_MOCK_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PAUSED_MOCK_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function formatTimer(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const MockExamsView: React.FC<MockExamsViewProps> = ({ onOpenUpgrade }) => {
  const {
    questions,
    mockExams,
    mockAttempts,
    isPremiumActive,
    saveMockAttempt,
    recordAnswersBatch,
  } = useOabData();

  const questionMap = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);

  const [subTab, setSubTab] = useState<'prontos' | 'personalizado' | 'historico'>('prontos');

  // Custom mock configuration
  const [customCount, setCustomCount] = useState(10);
  const [customMinutes, setCustomMinutes] = useState(40);
  const [customDifficulty, setCustomDifficulty] = useState<'todas' | 'facil' | 'media' | 'dificil'>('todas');
  const [customDisciplines, setCustomDisciplines] = useState<string[]>([
    'Ética Profissional',
    'Direito Constitucional',
    'Direito Civil',
    'Direito Penal',
  ]);

  // Active exam runner state
  const [activeMock, setActiveMock] = useState<{
    id: string;
    title: string;
    mode: string;
    items: Question[];
    totalSeconds: number;
  } | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [pickedAnswers, setPickedAnswers] = useState<Record<string, 'A' | 'B' | 'C' | 'D'>>({});
  const [flaggedIds, setFlaggedIds] = useState<Record<string, boolean>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [savedSession, setSavedSession] = useState<SavedMockSession | null>(() => readSavedMockSession());
  const [finishingMock, setFinishingMock] = useState(false);
  const [finishedReport, setFinishedReport] = useState<{
    title: string;
    items: Question[];
    picked: Record<string, 'A' | 'B' | 'C' | 'D'>;
    correct: number;
    wrong: number;
    unanswered: number;
    percent: number;
    elapsedSeconds: number;
    byDiscipline: Record<string, { total: number; correct: number }>;
  } | null>(null);

  // Countdown timer (freezes completely while isPaused is true)
  useEffect(() => {
    if (!activeMock || isPaused) return;
    if (secondsLeft <= 0) {
      handleFinishMock();
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMock, isPaused, secondsLeft]);

  // Persist active exam snapshot automatically so student can pause, leave, and resume later without losing time or answers
  useEffect(() => {
    if (!activeMock || secondsLeft <= 0) return;
    const snapshot: SavedMockSession = {
      id: activeMock.id,
      title: activeMock.title,
      mode: activeMock.mode,
      itemIds: activeMock.items.map((item) => item.id),
      totalSeconds: activeMock.totalSeconds,
      secondsLeft,
      currentIdx,
      pickedAnswers,
      flaggedIds,
      savedAt: new Date().toISOString(),
    };
    writeSavedMockSession(snapshot);
    setSavedSession(snapshot);
  }, [activeMock, currentIdx, pickedAnswers, flaggedIds, isPaused, secondsLeft]);

  const startPrebuiltMock = (mock: MockExam) => {
    if (!mock.isFree && !isPremiumActive) {
      onOpenUpgrade();
      return;
    }
    const resolved = mock.questionIds
      .map((id) => questionMap.get(id))
      .filter((q): q is Question => Boolean(q));
    if (resolved.length === 0) return;

    setFinishedReport(null);
    setPickedAnswers({});
    setFlaggedIds({});
    setCurrentIdx(0);
    setIsPaused(false);
    setSecondsLeft(mock.durationMinutes * 60);
    setActiveMock({
      id: mock.id,
      title: mock.title,
      mode: mock.category,
      items: resolved,
      totalSeconds: mock.durationMinutes * 60,
    });
  };

  const startCustomMock = () => {
    if (!isPremiumActive) {
      onOpenUpgrade();
      return;
    }
    const pool = questions.filter((q) => {
      if (customDisciplines.length > 0 && !customDisciplines.includes(q.discipline)) return false;
      if (customDifficulty !== 'todas' && q.difficulty !== customDifficulty) return false;
      return true;
    });
    const selected = pool.slice(0, Math.min(customCount, pool.length));
    if (selected.length === 0) return;

    setFinishedReport(null);
    setPickedAnswers({});
    setFlaggedIds({});
    setCurrentIdx(0);
    setIsPaused(false);
    setSecondsLeft(customMinutes * 60);
    setActiveMock({
      id: `custom_${Date.now()}`,
      title: `Simulado Personalizado (${selected.length} questões)`,
      mode: 'personalizado',
      items: selected,
      totalSeconds: customMinutes * 60,
    });
  };

  const handleResumeSavedSession = () => {
    if (!savedSession) return;
    const resolved = savedSession.itemIds
      .map((id) => questionMap.get(id))
      .filter((q): q is Question => Boolean(q));
    if (resolved.length === 0) {
      writeSavedMockSession(null);
      setSavedSession(null);
      return;
    }
    setFinishedReport(null);
    setPickedAnswers(savedSession.pickedAnswers || {});
    setFlaggedIds(savedSession.flaggedIds || {});
    setCurrentIdx(Math.min(savedSession.currentIdx || 0, resolved.length - 1));
    setSecondsLeft(Math.max(10, savedSession.secondsLeft));
    setIsPaused(false);
    setActiveMock({
      id: savedSession.id,
      title: savedSession.title,
      mode: savedSession.mode,
      items: resolved,
      totalSeconds: savedSession.totalSeconds,
    });
  };

  const handleSaveAndExitMock = () => {
    if (!activeMock) return;
    const snapshot: SavedMockSession = {
      id: activeMock.id,
      title: activeMock.title,
      mode: activeMock.mode,
      itemIds: activeMock.items.map((item) => item.id),
      totalSeconds: activeMock.totalSeconds,
      secondsLeft,
      currentIdx,
      pickedAnswers,
      flaggedIds,
      savedAt: new Date().toISOString(),
    };
    writeSavedMockSession(snapshot);
    setSavedSession(snapshot);
    setIsPaused(false);
    setActiveMock(null);
  };

  const handleFinishMock = async () => {
    if (!activeMock || finishingMock) return;
    setFinishingMock(true);
    try {
      const byDiscipline: Record<string, { total: number; correct: number }> = {};
      const answeredEntries: Array<{ question: Question; selectedOption: 'A' | 'B' | 'C' | 'D' }> = [];
      let correct = 0;
      let unanswered = 0;

      for (const q of activeMock.items) {
        const picked = pickedAnswers[q.id];
        const isRight = picked === q.correctOption;
        if (isRight) correct += 1;
        if (!picked) unanswered += 1;
        if (!byDiscipline[q.discipline]) byDiscipline[q.discipline] = { total: 0, correct: 0 };
        byDiscipline[q.discipline].total += 1;
        if (isRight) byDiscipline[q.discipline].correct += 1;
        if (picked) {
          answeredEntries.push({ question: q, selectedOption: picked });
        }
      }

      const total = activeMock.items.length;
      const wrong = total - correct;
      const percent = total > 0 ? Math.round((correct / total) * 100) : 0;
      const elapsedSeconds = Math.max(1, activeMock.totalSeconds - secondsLeft);

      if (answeredEntries.length > 0) {
        await recordAnswersBatch(answeredEntries);
      }

      await saveMockAttempt({
        mockId: activeMock.id,
        title: activeMock.title,
        mode: activeMock.mode,
        status: 'completed',
        totalQuestions: total,
        correctCount: correct,
        wrongCount: wrong,
        scorePercent: percent,
        durationSeconds: elapsedSeconds,
        disciplineStats: byDiscipline,
      });

      setFinishedReport({
        title: activeMock.title,
        items: activeMock.items,
        picked: pickedAnswers,
        correct,
        wrong,
        unanswered,
        percent,
        elapsedSeconds,
        byDiscipline,
      });
      writeSavedMockSession(null);
      setSavedSession(null);
      setIsPaused(false);
      setActiveMock(null);
    } finally {
      setFinishingMock(false);
    }
  };

  const chartData = useMemo(() => {
    return [...mockAttempts]
      .reverse()
      .map((a, idx) => ({
        name: `#${idx + 1}`,
        titulo: a.title,
        aproveitamento: a.scorePercent,
      }));
  }, [mockAttempts]);

  // Active Exam Runner View
  if (activeMock) {
    const q = activeMock.items[currentIdx];
    const answeredCount = Object.keys(pickedAnswers).length;
    const lowTimeWarning = secondsLeft > 0 && secondsLeft <= 300;

    return (
      <div className="space-y-6">
        <div className="bg-[#0B1B3A] text-white rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs text-[#EAB308]">
              {isPaused
                ? 'Prova pausada · Cronômetro congelado (retome quando estiver pronto)'
                : 'Simulado em andamento · Tempo real de prova com salvamento automático'}
            </p>
            <h2 className="font-editorial text-xl font-semibold text-white">{activeMock.title}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className={`px-4 py-2 rounded-lg border font-mono text-lg font-semibold tabular-nums flex items-center gap-2 ${
                isPaused
                  ? 'bg-amber-500/20 border-amber-300 text-amber-200'
                  : lowTimeWarning
                  ? 'bg-red-600/20 border-red-400 text-red-200'
                  : 'bg-white/10 border-white/15 text-[#EAB308]'
              }`}
            >
              <Clock className="w-4 h-4" />
              {formatTimer(secondsLeft)}
              {isPaused && <span className="text-[10px] font-sans uppercase tracking-wider bg-amber-400 text-[#0B1B3A] px-1.5 py-0.5 rounded font-bold">Pausado</span>}
            </div>
            <button
              type="button"
              disabled={finishingMock}
              onClick={() => setIsPaused((p) => !p)}
              className={`px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                isPaused
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-[#0B1B3A]'
                  : 'bg-white/15 hover:bg-white/25 text-white border border-white/20'
              }`}
            >
              {isPaused ? (
                <>
                  <Play className="w-3.5 h-3.5" />
                  Retomar tempo
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  Pausar tempo
                </>
              )}
            </button>
            <button
              type="button"
              disabled={finishingMock}
              onClick={handleSaveAndExitMock}
              className="px-3.5 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              Salvar e sair
            </button>
            <button
              type="button"
              disabled={finishingMock}
              onClick={() => void handleFinishMock()}
              className="px-4 py-2.5 rounded-lg bg-[#EAB308] text-[#0B1B3A] text-xs font-semibold hover:bg-[#FACC15] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {finishingMock ? 'Contabilizando...' : 'Finalizar simulado'}
            </button>
          </div>
        </div>

        {lowTimeWarning && !isPaused && (
          <div className="bg-red-50 border border-red-200 text-red-900 rounded-lg px-4 py-3 text-xs font-medium">
            Atenção: restam menos de 5 minutos para o encerramento automático do simulado. Revise as questões marcadas.
          </div>
        )}

        {isPaused ? (
          <div className="bg-white border-2 border-[#EAB308]/60 rounded-2xl p-8 sm:p-10 text-center max-w-2xl mx-auto space-y-5 shadow-sm">
            <div className="w-14 h-14 rounded-2xl bg-[#0B1B3A] text-[#EAB308] flex items-center justify-center mx-auto">
              <Pause className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h3 className="font-editorial text-2xl font-semibold text-[#0B1B3A]">
                Prova Pausada — Cronômetro Congelado
              </h3>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                O caderno de questões fica oculto durante a pausa para simular fielmente as condições reais da 1ª Fase da OAB. Seu tempo e suas respostas estão salvos com segurança.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-3 max-w-lg mx-auto text-left">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                <p className="text-[11px] text-slate-500">Tempo restante</p>
                <p className="font-mono text-lg font-bold text-[#0B1B3A] tabular-nums mt-0.5">
                  {formatTimer(secondsLeft)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                <p className="text-[11px] text-slate-500">Tempo decorrido</p>
                <p className="font-mono text-lg font-bold text-slate-700 tabular-nums mt-0.5">
                  {formatTimer(Math.max(0, activeMock.totalSeconds - secondsLeft))}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                <p className="text-[11px] text-slate-500">Progresso</p>
                <p className="font-mono text-lg font-bold text-emerald-700 tabular-nums mt-0.5">
                  {answeredCount}/{activeMock.items.length}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsPaused(false)}
                className="px-6 py-3 rounded-lg bg-[#0B1B3A] hover:bg-[#132952] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 text-[#EAB308]" />
                Retomar Prova e Cronômetro
              </button>
              <button
                type="button"
                onClick={handleSaveAndExitMock}
                className="px-5 py-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#0B1B3A] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Salvar e voltar depois
              </button>
            </div>
          </div>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="text-xs text-slate-600">
                <span className="font-mono font-semibold text-[#0B1B3A]">
                  Questão {currentIdx + 1} de {activeMock.items.length}
                </span>
                <span className="mx-2">·</span>
                <span className="font-semibold text-[#0B1B3A]">{q.discipline}</span>
                <span className="mx-2">·</span>
                <span>{q.subject}</span>
              </div>
              <button
                type="button"
                onClick={() => setFlaggedIds((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer ${
                  flaggedIds[q.id]
                    ? 'bg-amber-50 border-amber-400 text-amber-900'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Flag className="w-3.5 h-3.5" />
                {flaggedIds[q.id] ? 'Marcada p/ revisão' : 'Marcar p/ revisão'}
              </button>
            </div>

            <p className="text-[15px] text-slate-800 leading-relaxed">{q.statement}</p>

            <div className="space-y-2.5">
              {q.alternatives.map((alt) => {
                const selected = pickedAnswers[q.id] === alt.letter;
                return (
                  <button
                    key={alt.letter}
                    type="button"
                    onClick={() => setPickedAnswers((prev) => ({ ...prev, [q.id]: alt.letter }))}
                    className={`w-full text-left p-3.5 rounded-lg border transition-colors flex items-start gap-3 cursor-pointer ${
                      selected
                        ? 'bg-[#0B1B3A]/5 border-[#0B1B3A] text-[#0B1B3A]'
                        : 'bg-white border-slate-200 hover:border-slate-400 text-slate-800'
                    }`}
                  >
                    <span
                      className={`font-mono text-xs font-semibold w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5 ${
                        selected ? 'bg-[#0B1B3A] text-[#EAB308]' : 'bg-slate-100 text-[#0B1B3A]'
                      }`}
                    >
                      {alt.letter}
                    </span>
                    <span className="text-sm leading-relaxed">{alt.text}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-[#0B1B3A] disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={currentIdx === activeMock.items.length - 1}
                onClick={() => setCurrentIdx((i) => Math.min(activeMock.items.length - 1, i + 1))}
                className="px-4 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold disabled:opacity-40 hover:bg-[#132952] cursor-pointer"
              >
                Próxima questão
              </button>
            </div>
          </div>

          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#0B1B3A]">Cartão de Respostas</span>
              <span className="font-mono text-slate-500 tabular-nums">
                {answeredCount}/{activeMock.items.length} respondidas
              </span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {activeMock.items.map((item, i) => {
                const answered = Boolean(pickedAnswers[item.id]);
                const flagged = Boolean(flaggedIds[item.id]);
                const active = i === currentIdx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCurrentIdx(i)}
                    className={`h-10 rounded-lg font-mono text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'border-[#0B1B3A] ring-2 ring-[#EAB308] bg-[#0B1B3A] text-white'
                        : flagged
                        ? 'border-amber-400 bg-amber-50 text-amber-900'
                        : answered
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
            <div className="text-[11px] text-slate-500 space-y-1 pt-2 border-t border-slate-100">
              <p>Verde: respondida · Amarelo: marcada para revisão · Cinza: em branco</p>
            </div>
          </div>
        </div>
        )}
      </div>
    );
  }

  // Post-Exam Detailed Diagnostic Report
  if (finishedReport) {
    const projected = Math.round((finishedReport.percent / 100) * 80);
    const passed = finishedReport.percent >= 50;

    return (
      <div className="space-y-6">
        <div className="bg-[#0B1B3A] text-white rounded-xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <p className="text-xs text-[#EAB308] font-semibold">Resultado oficial do simulado</p>
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">{finishedReport.title}</h2>
            <p className="text-sm text-slate-300">
              {passed
                ? 'Desempenho acima da linha de corte de 50% (projeção compatível com 40+ acertos em 80 questões).'
                : 'Abaixo da nota de corte de 50%. As questões incorretas já foram registradas no seu Caderno de Erros.'}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="bg-white/10 border border-white/15 rounded-lg px-5 py-3 text-center">
              <p className="text-xs text-slate-300">Aproveitamento</p>
              <p className="font-mono text-3xl font-semibold text-[#EAB308] tabular-nums">
                {finishedReport.percent}%
              </p>
            </div>
            <button
              type="button"
              onClick={() => setFinishedReport(null)}
              className="px-4 py-2.5 rounded-lg bg-white text-[#0B1B3A] text-xs font-semibold hover:bg-slate-100 cursor-pointer"
            >
              Voltar aos simulados
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Acertos</p>
            <p className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums mt-1">
              {finishedReport.correct}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Erros / em branco</p>
            <p className="font-mono text-2xl font-semibold text-red-700 tabular-nums mt-1">
              {finishedReport.wrong}
            </p>
            {finishedReport.unanswered > 0 && (
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {finishedReport.wrong - finishedReport.unanswered} errada(s) · {finishedReport.unanswered} em branco
              </p>
            )}
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Projeção na prova (80q)</p>
            <p className="font-mono text-2xl font-semibold text-[#0B1B3A] tabular-nums mt-1">{projected} pts</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs text-slate-500">Tempo utilizado</p>
            <p className="font-mono text-2xl font-semibold text-[#0B1B3A] tabular-nums mt-1">
              {formatTimer(finishedReport.elapsedSeconds)}
            </p>
          </div>
        </div>

        {/* Discipline Breakdown */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#0B1B3A]">Resultado por disciplina</h3>
          <div className="divide-y divide-slate-100">
            {Object.entries(finishedReport.byDiscipline).map(([disc, st]) => {
              const pct = Math.round((st.correct / st.total) * 100);
              return (
                <div key={disc} className="py-3 flex items-center justify-between gap-4">
                  <span className="text-sm font-medium text-[#0B1B3A]">{disc}</span>
                  <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
                    <span className="text-slate-600">
                      {st.correct}/{st.total} acertos
                    </span>
                    <span
                      className={`font-semibold ${
                        pct >= 65 ? 'text-emerald-700' : pct >= 50 ? 'text-amber-700' : 'text-red-700'
                      }`}
                    >
                      {pct}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Gabarito Comentado */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#0B1B3A]">Gabarito comentado completo</h3>
          <div className="space-y-4">
            {finishedReport.items.map((q, idx) => {
              const p = finishedReport.picked[q.id];
              const ok = p === q.correctOption;
              return (
                <div key={q.id} className="border border-slate-200 rounded-lg p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#0B1B3A]">
                      Q{idx + 1} · {q.discipline} — {q.subject}
                    </span>
                    <span className={`inline-flex items-center gap-1 font-semibold ${ok ? 'text-emerald-700' : 'text-red-700'}`}>
                      {ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                      Marcou: {p || 'Em branco'} · Gabarito: {q.correctOption}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{q.statement}</p>
                  <div className="bg-slate-50 rounded-md p-2.5">
                    <LupaCommentaryCard
                      explanation={q.explanation}
                      headerLabel={`Q${idx + 1} · ${q.discipline} · Método LUPA`}
                      answerBadge={`Gabarito: ${q.correctOption}`}
                      compact
                      fallbackLabel="Comentário:"
                      fallbackSuffix={q.lawArticle ? `(${q.lawArticle})` : undefined}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">
            Sistema de Simulados
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Treine com simulados oficiais, inéditos, personalizados e acompanhe sua evolução rumo aos 40 acertos.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          {(
            [
              ['prontos', 'Simulados Prontos'],
              ['personalizado', 'Personalizado'],
              ['historico', 'Histórico'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                subTab === id ? 'bg-white text-[#0B1B3A] shadow-xs' : 'text-slate-600 hover:text-[#0B1B3A]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {savedSession && (
        <div className="rounded-xl border-2 border-[#EAB308]/70 bg-[#FFFDF5] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-bold text-[#B8860B] uppercase tracking-wider flex items-center gap-1.5">
              <Pause className="w-3.5 h-3.5" />
              Simulado pausado salvo no seu navegador
            </p>
            <h3 className="text-base font-bold text-[#0B1B3A]">{savedSession.title}</h3>
            <p className="text-xs text-slate-600 font-mono tabular-nums">
              {Object.keys(savedSession.pickedAnswers || {}).length}/{savedSession.itemIds.length} respondidas · Tempo restante:{' '}
              <strong className="text-[#0B1B3A]">{formatTimer(savedSession.secondsLeft)}</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResumeSavedSession}
              className="px-4 py-2.5 rounded-lg bg-[#0B1B3A] hover:bg-[#132952] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 text-[#EAB308]" />
              Retomar de onde parei
            </button>
            <button
              type="button"
              onClick={() => {
                writeSavedMockSession(null);
                setSavedSession(null);
              }}
              className="px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Descartar
            </button>
          </div>
        </div>
      )}

      {subTab === 'prontos' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {mockExams.filter((m) => m.published !== false).map((mock) => {
            const locked = !mock.isFree && !isPremiumActive;
            const resolvedCount = mock.questionIds.filter((id) => questionMap.has(id)).length;
            const displayCount = locked ? mock.questionIds.length : resolvedCount;
            const unavailable = !locked && resolvedCount === 0;
            return (
              <div
                key={mock.id}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-[#0B1B3A]">
                      {mock.category === 'official'
                        ? 'Simulado Completo'
                        : mock.category === 'etica'
                        ? 'Foco Ética'
                        : 'Inédito Autoral'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{displayCount} questões</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{mock.durationMinutes} min</span>
                    <span aria-hidden="true">·</span>
                    <span className={mock.isFree ? 'text-emerald-700 font-medium' : 'text-[#B8860B] font-medium'}>
                      {mock.isFree ? 'Gratuito' : 'Premium'}
                    </span>
                  </div>
                  <h3 className="text-lg font-semibold text-[#0B1B3A]">{mock.title}</h3>
                  {mock.description && (
                    <p className="text-sm text-slate-600 leading-relaxed">{mock.description}</p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={unavailable}
                  onClick={() => startPrebuiltMock(mock)}
                  className={`w-full py-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    locked
                      ? 'bg-[#FEFCE8] border border-[#EAB308] text-[#0B1B3A] hover:bg-[#FEF9C3]'
                      : 'bg-[#0B1B3A] text-white hover:bg-[#132952]'
                  }`}
                >
                  {locked ? (
                    <>
                      <Lock className="w-3.5 h-3.5 text-[#B8860B]" />
                      Desbloquear no Premium (R$ 9,90/mês)
                    </>
                  ) : unavailable ? (
                    'Nenhuma questão disponível neste simulado'
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      Iniciar simulado cronometrado ({resolvedCount} q)
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {subTab === 'personalizado' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-[#0B1B3A] flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#B8860B]" />
                Montar Simulado Personalizado
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Escolha disciplinas, nível de dificuldade, quantidade de questões e tempo disponível.
              </p>
            </div>
            {!isPremiumActive && (
              <button
                type="button"
                onClick={onOpenUpgrade}
                className="px-3.5 py-2 rounded-lg bg-[#EAB308] text-[#0B1B3A] text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                Recurso Premium
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-600">Atalhos de prova:</span>
            <button
              type="button"
              onClick={() => {
                setCustomCount(Math.min(80, Math.max(10, questions.length)));
                setCustomMinutes(300);
                setCustomDisciplines([]);
              }}
              className="px-3 py-1.5 rounded-lg border border-[#0B1B3A]/20 bg-[#0B1B3A]/5 hover:bg-[#0B1B3A]/10 text-xs font-semibold text-[#0B1B3A] cursor-pointer"
            >
              Prova Real OAB (80q · 5h)
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomCount(Math.min(40, Math.max(10, questions.length)));
                setCustomMinutes(150);
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Meio Simulado (40q · 2h30)
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomCount(Math.min(20, Math.max(5, questions.length)));
                setCustomMinutes(60);
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Treino Rápido (20q · 1h)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Quantidade de questões ({customCount})
              </label>
              <input
                type="range"
                min={5}
                max={Math.min(80, Math.max(10, questions.length))}
                value={customCount}
                onChange={(e) => setCustomCount(Number(e.target.value))}
                className="w-full accent-[#0B1B3A]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Tempo disponível ({customMinutes} min)
              </label>
              <input
                type="range"
                min={10}
                max={300}
                step={5}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(Number(e.target.value))}
                className="w-full accent-[#0B1B3A]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Dificuldade</label>
              <select
                value={customDifficulty}
                onChange={(e) => setCustomDifficulty(e.target.value as typeof customDifficulty)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="todas">Todas as dificuldades</option>
                <option value="facil">Fácil</option>
                <option value="media">Média</option>
                <option value="dificil">Difícil</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700">Selecione as disciplinas desejadas:</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {OAB_DISCIPLINES.slice(0, 12).map((d) => {
                const active = customDisciplines.includes(d.name);
                return (
                  <button
                    key={d.name}
                    type="button"
                    onClick={() =>
                      setCustomDisciplines((prev) =>
                        prev.includes(d.name) ? prev.filter((x) => x !== d.name) : [...prev, d.name],
                      )
                    }
                    className={`text-left px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0B1B3A] text-white border-[#0B1B3A]'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    {d.name}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={startCustomMock}
            className="px-6 py-3 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] transition-colors inline-flex items-center gap-2 cursor-pointer"
          >
            {isPremiumActive ? <Play className="w-4 h-4" /> : <Lock className="w-4 h-4 text-[#EAB308]" />}
            Gerar e iniciar simulado personalizado
          </button>
        </div>
      )}

      {subTab === 'historico' && (
        <div className="space-y-6">
          {chartData.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="text-base font-semibold text-[#0B1B3A]">
                Comparativo de evolução nos simulados (%)
              </h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Line
                      type="monotone"
                      dataKey="aproveitamento"
                      name="Aproveitamento (%)"
                      stroke="#0B1B3A"
                      strokeWidth={2.5}
                      dot={{ fill: '#EAB308', r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#0B1B3A] flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#B8860B]" />
              Simulados realizados ({mockAttempts.length})
            </h3>
            {mockAttempts.length === 0 ? (
              <p className="text-sm text-slate-500">
                Você ainda não finalizou nenhum simulado. Inicie o Simulado Experimental gratuito na aba ao lado.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {mockAttempts.map((att) => (
                  <div key={att.id} className="py-3.5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[#0B1B3A]">{att.title}</p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {att.correctCount}/{att.totalQuestions} acertos · Tempo: {formatTimer(att.durationSeconds)}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-sm font-semibold tabular-nums ${
                        att.scorePercent >= 65
                          ? 'text-emerald-700'
                          : att.scorePercent >= 50
                          ? 'text-amber-700'
                          : 'text-red-700'
                      }`}
                    >
                      {att.scorePercent}% · {att.scorePercent >= 50 ? 'Acima do corte' : 'Reforço'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
