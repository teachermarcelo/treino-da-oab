import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Bot,
  Calendar,
  CheckCircle2,
  ClipboardList,
  FileText,
  GraduationCap,
  Layers,
  Rocket,
  RotateCcw,
  Scale,
  Target,
  XCircle,
} from 'lucide-react';
import { useOabData } from '../../context/OabDataContext';
import type { StudentTab } from '../../types/oab';
import { formatBrDate } from '../../utils/oabCalendarParser';

interface StudentDashboardProps {
  onNavigate: (tab: StudentTab) => void;
  onOpenUpgrade: () => void;
}

const RADAR_DEFAULT_DISCIPLINES = [
  { full: 'Ética Profissional', short: 'Ética Profissional' },
  { full: 'Direito Constitucional', short: 'Dir. Constitucional' },
  { full: 'Direito Civil', short: 'Dir. Civil' },
  { full: 'Direito Penal', short: 'Dir. Penal' },
  { full: 'Direito do Trabalho', short: 'Dir. do Trabalho' },
];

const NEWS_THUMBS = [
  '/src/assets/images/hero_oab_library_1796999607053.jpg',
  '/src/assets/images/feature_simulado_desk_1796999610949.jpg',
  '/src/assets/images/feature_etica_scales_1796999608919.jpg',
];

const CATEGORY_LABELS: Record<string, string> = {
  jurisprudencia: 'Jurisprudência',
  legislacao: 'Legislação',
  artigos: 'Artigo',
  polemicos: 'Caso Polêmico',
  estatuto_oab: 'Ética OAB',
};

function computeCountdown(targetIso: string) {
  const targetMs = new Date(`${targetIso}T13:00:00`).getTime();
  const diff = Math.max(0, targetMs - Date.now());
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const mins = Math.floor((diff / (1000 * 60)) % 60);
  const secs = Math.floor((diff / 1000) % 60);
  return { days, hours, mins, secs };
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({ onNavigate }) => {
  const {
    profile,
    featuredEdition,
    answers,
    studyPlan,
    studyTasks,
    legalUpdates,
  } = useOabData();

  const examDate =
    profile?.examTargetDate && profile.examTargetDate !== '2027-03-14'
      ? profile.examTargetDate
      : featuredEdition.firstPhaseDate;
  const [countdown, setCountdown] = useState(() => computeCountdown(examDate));
  const [bannerImgErr, setBannerImgErr] = useState(false);

  useEffect(() => {
    setCountdown(computeCountdown(examDate));
    const timer = window.setInterval(() => {
      setCountdown(computeCountdown(examDate));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [examDate]);

  const totalAnswered = answers.length > 0 ? answers.length : (profile?.totalAnswered ?? 0);
  const totalCorrect =
    answers.length > 0 ? answers.filter((a) => a.isCorrect).length : (profile?.totalCorrect ?? 0);
  const totalWrong = Math.max(0, totalAnswered - totalCorrect);
  const accuracy = totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;

  // Circular SVG gauge geometry (r=44, C=276.46)
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (Math.min(100, accuracy) / 100) * circumference;

  const readinessTone = useMemo(() => {
    if (totalAnswered === 0) return { label: 'Diagnóstico inicial', cls: 'text-slate-500 dark:text-slate-300' };
    if (accuracy >= 65) return { label: 'Verde · Desempenho satisfatório', cls: 'text-emerald-600 dark:text-emerald-400' };
    if (accuracy >= 50) return { label: 'Amarelo · Precisa melhorar', cls: 'text-amber-600 dark:text-[#F5C443]' };
    return { label: 'Vermelho · Necessita de reforço', cls: 'text-red-600 dark:text-red-400' };
  }, [accuracy, totalAnswered]);

  // Radar da Aprovação — Top 5 disciplines with real accuracy
  const radarRows = useMemo(() => {
    const map = new Map<string, { total: number; correct: number }>();
    answers.forEach((a) => {
      const prev = map.get(a.discipline) || { total: 0, correct: 0 };
      prev.total += 1;
      if (a.isCorrect) prev.correct += 1;
      map.set(a.discipline, prev);
    });

    return RADAR_DEFAULT_DISCIPLINES.map((item) => {
      const stat = map.get(item.full);
      const pct = stat && stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0;
      return {
        label: item.short,
        pct,
        answered: stat?.total || 0,
      };
    });
  }, [answers]);

  // Study plan summary
  const planModality = studyPlan?.modality || 90;
  const planModalityLabel =
    planModality === 45
      ? 'Preparação Intensiva'
      : planModality === 120
      ? 'Preparação Completa'
      : 'Preparação Intermediária';
  const completedTasks = studyTasks.filter((t) => t.completed).length;
  const totalTasks = studyTasks.length || planModality;
  const planPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const latestNews = legalUpdates.slice(0, 3);

  const quickActions: Array<{
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    tab: StudentTab;
  }> = [
    { label: 'Resolver Questões', icon: FileText, tab: 'questoes' },
    { label: 'Fazer Simulado', icon: GraduationCap, tab: 'simulados' },
    { label: 'Estudar Provas Anteriores', icon: BookOpen, tab: 'provas' },
    { label: 'Revisar Meus Erros', icon: RotateCcw, tab: 'erros' },
    { label: 'Acessar Ética & Lei', icon: Scale, tab: 'etica' },
    { label: 'Falar com o Professor OAB (IA)', icon: Bot, tab: 'professor' },
  ];

  return (
    <div className="space-y-5">
      {/* TOP ROW: Hero Banner + Próxima Prova Countdown + Minha Meta Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Hero Promo Banner (5 cols) */}
        <div className="lg:col-span-5 relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1F46] via-[#0F2754] to-[#081530] border border-[#E5B84B]/60 p-5 sm:p-6 text-white flex items-center justify-between gap-4 shadow-md">
          {!bannerImgErr && (
            <img
              src="/src/assets/images/hero_oab_library_1796999607053.jpg"
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={() => setBannerImgErr(true)}
              className="absolute right-0 inset-y-0 w-1/2 object-cover opacity-35 pointer-events-none"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#0A1C3E] via-[#0A1C3E]/90 to-transparent pointer-events-none"
          />

          <div className="relative z-10 space-y-3 max-w-[290px]">
            <h1 className="font-editorial text-xl sm:text-2xl font-bold leading-snug text-white">
              Sua aprovação na{' '}
              <span className="text-[#F5C443]">1ª Fase da OAB</span> começa com um bom treino!
            </h1>
            <ul className="space-y-1.5 text-xs text-slate-200">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#F5C443] shrink-0" />
                <span>Questões comentadas</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#F5C443] shrink-0" />
                <span>Simulados e provas anteriores</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#F5C443] shrink-0" />
                <span>Plano de estudos inteligente</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Próxima Prova da OAB Countdown (4 cols) */}
        <div className="lg:col-span-4 relative overflow-hidden rounded-2xl bg-white dark:bg-[#0D1E3D] border border-slate-200 dark:border-[#1E3A6E] p-5 flex flex-col justify-between gap-4">
          <Scale
            aria-hidden="true"
            className="absolute right-3 top-6 w-28 h-28 text-[#E5B84B]/8 pointer-events-none"
          />
          <div className="relative z-10 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <Calendar className="w-5 h-5 text-[#D4A017] dark:text-[#F5C443] shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#0B1B3A] dark:text-white leading-tight">
                  Próxima Prova da OAB
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {featuredEdition.editionName} · {formatBrDate(examDate)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('calendario')}
              className="text-[11px] font-semibold text-[#B45309] dark:text-[#F5C443] hover:underline shrink-0 cursor-pointer"
            >
              Ver agenda
            </button>
          </div>

          <div className="relative z-10 grid grid-cols-4 gap-2">
            {[
              { val: countdown.days, unit: 'dias' },
              { val: countdown.hours, unit: 'horas' },
              { val: countdown.mins, unit: 'min' },
              { val: countdown.secs, unit: 'seg' },
            ].map((slot) => (
              <div
                key={slot.unit}
                className="rounded-xl bg-[#F8FAFC] dark:bg-[#09162E] border border-slate-200 dark:border-[#24437A] py-3 px-1 text-center"
              >
                <p className="font-mono text-xl sm:text-2xl font-bold text-[#0B1B3A] dark:text-white tabular-nums leading-none">
                  {String(slot.val).padStart(2, '0')}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{slot.unit}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Minha Meta é a Aprovação Donut Ring (3 cols) */}
        <div className="lg:col-span-3 rounded-2xl bg-white dark:bg-[#0D1E3D] border border-slate-200 dark:border-[#1E3A6E] p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center gap-2">
            <Target className="w-5 h-5 text-[#D4A017] dark:text-[#F5C443] shrink-0" />
            <h2 className="text-sm font-bold text-[#0B1B3A] dark:text-white leading-tight">
              Minha Meta é a Aprovação!
            </h2>
          </div>

          <div className="flex items-center gap-4">
            <div className="relative w-24 h-24 shrink-0">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                <circle
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="10"
                  className="text-slate-200 dark:text-[#1D355F]"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  stroke="#F5C443"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="font-mono text-xl font-extrabold text-[#0B1B3A] dark:text-white tabular-nums">
                  {accuracy}%
                </span>
              </div>
            </div>

            <div className="min-w-0 space-y-1">
              <p className="text-sm font-bold text-[#0B1B3A] dark:text-white">Progresso geral</p>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                Meta: ≥ 40 acertos em 80 questões
              </p>
              <p className={`text-[11px] font-semibold ${readinessTone.cls}`}>{readinessTone.label}</p>
            </div>
          </div>
        </div>
      </div>

      {/* SECOND ROW: 4-Metric KPI Strip + Meu Plano de Estudos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#0D1E3D] border border-slate-200 dark:border-[#1E3A6E] p-4 sm:px-6 grid grid-cols-2 sm:grid-cols-4 gap-4 items-center">
          <div className="flex items-center gap-3">
            <ClipboardList className="w-7 h-7 text-[#0B1B3A] dark:text-slate-200 shrink-0" />
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                Questões Respondidas
              </p>
              <p className="font-mono text-xl font-extrabold text-[#0B1B3A] dark:text-white tabular-nums">
                {totalAnswered}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="w-7 h-7 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </span>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">Acertos</p>
              <p className="font-mono text-xl font-extrabold text-[#0B1B3A] dark:text-white tabular-nums">
                {totalCorrect}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="w-7 h-7 rounded-full bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <XCircle className="w-5 h-5" />
            </span>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">Erros</p>
              <p className="font-mono text-xl font-extrabold text-[#0B1B3A] dark:text-white tabular-nums">
                {totalWrong}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Target className="w-7 h-7 text-[#D4A017] dark:text-[#F5C443] shrink-0" />
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">Aproveitamento</p>
              <p className="font-mono text-xl font-extrabold text-[#B8860B] dark:text-[#F5C443] tabular-nums">
                {accuracy}%
              </p>
            </div>
          </div>
        </div>

        {/* Meu Plano de Estudos */}
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0D1E3D] border border-slate-200 dark:border-[#1E3A6E] p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex items-center gap-2.5">
              <Calendar className="w-5 h-5 text-[#D4A017] dark:text-[#F5C443] shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#0B1B3A] dark:text-white leading-tight">
                  Meu Plano de Estudos
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-300 truncate">
                  Plano de {planModality} dias — {planModalityLabel}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex-1 h-2.5 rounded-full bg-slate-200 dark:bg-[#1B335D] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#E5B84B] to-[#FAD04C] transition-all duration-500"
                  style={{ width: `${Math.max(6, planPct)}%` }}
                />
              </div>
              <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                Dia {completedTasks} de {totalTasks}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('plano')}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-b from-[#FAD04C] to-[#E2AD1E] text-[#07142B] text-xs font-extrabold hover:brightness-105 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            Continuar Plano
          </button>
        </div>
      </div>

      {/* THIRD + FOURTH ROW ASYMMETRIC BENTO: Left 8 cols (Radar + Ações Rápidas + Planos 45/90/120) | Right 4 cols (Últimas Atualizações) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left 8 Columns */}
        <div className="lg:col-span-8 flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 flex-1">
            {/* Radar da Aprovação */}
            <div className="md:col-span-6 rounded-2xl bg-white dark:bg-[#0D1E3D] border border-slate-200 dark:border-[#1E3A6E] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <Target className="w-5 h-5 text-[#D4A017] dark:text-[#F5C443] shrink-0" />
                  <div>
                    <h3 className="text-sm font-bold text-[#0B1B3A] dark:text-white leading-tight">
                      Radar da Aprovação
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Desempenho por disciplina</p>
                  </div>
                </div>

                <div className="space-y-3">
                  {radarRows.map((row) => {
                    const barColor =
                      row.answered === 0
                        ? 'bg-slate-300 dark:bg-slate-600'
                        : row.pct >= 70
                        ? 'bg-gradient-to-r from-emerald-500 to-emerald-400'
                        : row.pct >= 50
                        ? 'bg-gradient-to-r from-amber-500 to-[#F5C443]'
                        : 'bg-gradient-to-r from-red-500 to-rose-400';

                    return (
                      <div key={row.label} className="grid grid-cols-12 items-center gap-2 text-xs">
                        <span className="col-span-5 font-medium text-slate-700 dark:text-slate-200 truncate">
                          {row.label}
                        </span>
                        <div className="col-span-5 h-2.5 rounded-full bg-slate-100 dark:bg-[#162C54] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                            style={{ width: `${row.answered > 0 ? Math.max(8, row.pct) : 4}%` }}
                          />
                        </div>
                        <span className="col-span-2 text-right font-mono font-bold text-[#0B1B3A] dark:text-white tabular-nums">
                          {row.pct}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('desempenho')}
                className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#132952] dark:hover:bg-[#1A3569] border border-slate-200 dark:border-[#2A4982] text-xs font-bold text-[#0B1B3A] dark:text-slate-100 transition-colors cursor-pointer"
              >
                Ver desempenho completo
              </button>
            </div>

            {/* Ações Rápidas */}
            <div className="md:col-span-6 rounded-2xl bg-white dark:bg-[#0D1E3D] border border-slate-200 dark:border-[#1E3A6E] p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center gap-2">
                <span className="text-[#D4A017] dark:text-[#F5C443] font-bold">⚡</span>
                <h3 className="text-sm font-bold text-[#0B1B3A] dark:text-white">Ações Rápidas</h3>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 flex-1">
                {quickActions.map((act) => {
                  const Icon = act.icon;
                  return (
                    <button
                      key={act.label}
                      type="button"
                      onClick={() => onNavigate(act.tab)}
                      className="rounded-xl bg-[#F8FAFC] hover:bg-slate-100 dark:bg-[#13284F] dark:hover:bg-[#1A366A] border border-slate-200 dark:border-[#26467F] p-3 flex flex-col items-center justify-center text-center gap-2 transition-colors cursor-pointer"
                    >
                      <Icon className="w-5 h-5 text-[#0B1B3A] dark:text-[#F5C443]" />
                      <span className="text-[11px] font-semibold text-[#0B1B3A] dark:text-slate-100 leading-tight">
                        {act.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Plano de Estudos — Escolha o seu (45 / 90 / 120 dias) */}
          <div className="rounded-2xl bg-white dark:bg-[#0D1E3D] border border-slate-200 dark:border-[#1E3A6E] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#D4A017] dark:text-[#F5C443]" />
              <h3 className="text-sm font-bold text-[#0B1B3A] dark:text-white">
                Plano de Estudos — Escolha o seu:
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  days: 45,
                  title: 'Plano 45 Dias',
                  sub: 'Preparação Intensiva',
                  icon: Rocket,
                  featured: false,
                },
                {
                  days: 90,
                  title: 'Plano 90 Dias',
                  sub: 'Preparação Intermediária',
                  icon: Calendar,
                  featured: true,
                },
                {
                  days: 120,
                  title: 'Plano 120 Dias',
                  sub: 'Preparação Completa',
                  icon: Layers,
                  featured: false,
                },
              ].map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.days}
                    type="button"
                    onClick={() => onNavigate('plano')}
                    className={`relative oab-light-card text-left rounded-xl p-4 border transition-all flex items-center gap-3 cursor-pointer ${
                      opt.featured
                        ? 'bg-[#F8FAFC] border-2 border-[#E5B84B] shadow-md'
                        : 'bg-[#F8FAFC] border-slate-200 hover:border-[#E5B84B]'
                    }`}
                  >
                    {opt.featured && (
                      <span className="absolute -top-2.5 right-3 px-2 py-0.5 rounded-md bg-[#E5B84B] text-[#07142B] text-[10px] font-extrabold">
                        Mais escolhido
                      </span>
                    )}
                    <span className="w-10 h-10 rounded-lg bg-[#0B1B3A]/10 flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5 text-[#0B1B3A]" />
                    </span>
                    <div className="min-w-0">
                      <p className="oab-light-title text-sm font-extrabold text-[#0B1B3A] leading-tight">
                        {opt.title}
                      </p>
                      <p className="oab-light-sub text-[11px] text-slate-600 mt-0.5 truncate">{opt.sub}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right 4 Columns: Últimas Atualizações Jurídicas */}
        <div className="lg:col-span-4 rounded-2xl bg-white dark:bg-[#0D1E3D] border border-slate-200 dark:border-[#1E3A6E] p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Scale className="w-5 h-5 text-[#D4A017] dark:text-[#F5C443]" />
              <h3 className="text-sm font-bold text-[#0B1B3A] dark:text-white">
                Últimas Atualizações Jurídicas
              </h3>
            </div>

            <div className="space-y-3">
              {latestNews.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate('atualizacoes')}
                  className="oab-light-card w-full text-left rounded-xl bg-[#F8FAFC] border border-slate-200 hover:border-[#E5B84B] p-2.5 flex items-center gap-3 transition-colors cursor-pointer"
                >
                  <img
                    src={NEWS_THUMBS[idx % NEWS_THUMBS.length]}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-20 h-16 rounded-lg object-cover shrink-0 bg-[#0B1B3A]"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="oab-light-title text-xs font-bold text-[#0B1B3A] line-clamp-2 leading-snug">
                      {item.title}
                    </p>
                    <div className="flex items-center gap-2 text-[10px]">
                      <span className="px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] font-bold">
                        {CATEGORY_LABELS[item.category] || 'Jurídico'}
                      </span>
                      <span className="oab-light-sub text-slate-500 font-mono tabular-nums">
                        {item.legalUpdatedAt || 'Recente'}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('atualizacoes')}
            className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#132952] dark:hover:bg-[#1A3569] border border-slate-200 dark:border-[#2A4982] text-xs font-bold text-[#0B1B3A] dark:text-slate-100 transition-colors cursor-pointer"
          >
            Ver todas as notícias
          </button>
        </div>
      </div>
    </div>
  );
};
