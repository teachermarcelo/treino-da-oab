import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Crown,
  FileText,
  GraduationCap,
  Layers,
  Scale,
  ShieldCheck,
  Target,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { CheckoutModal } from './CheckoutModal';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggle } from './ThemeToggle';
import { useOabData } from '../context/OabDataContext';
import { trackVisitEvent } from '../utils/visitorTracker';

interface LandingPageProps {
  onStartFree: () => void;
  onStartPremium: () => void;
}

const HERO_FEATURES = [
  {
    icon: ClipboardCheck,
    title: 'Banco de Questões',
    description: 'Com comentários e fundamentação.',
  },
  {
    icon: GraduationCap,
    title: 'Simulados Realistas',
    description: 'No formato da prova da OAB.',
  },
  {
    icon: FileText,
    title: 'Provas Anteriores',
    description: 'Resolvidas e comentadas.',
  },
  {
    icon: Calendar,
    title: 'Plano de Estudos',
    description: 'Trilhas de 45, 90 e 120 dias.',
  },
  {
    icon: Scale,
    title: 'Atualizações Jurídicas',
    description: 'Leis, jurisprudências e casos relevantes.',
  },
];

const PLATFORM_CARDS = [
  {
    icon: ClipboardCheck,
    title: 'Questões',
    description: 'Treine por disciplina, assunto e banca.',
  },
  {
    icon: GraduationCap,
    title: 'Simulados',
    description: 'Simulados completos e personalizados.',
  },
  {
    icon: BookOpen,
    title: 'Provas',
    description: 'Com comentários detalhados.',
  },
  {
    icon: Calendar,
    title: 'Plano de Estudos',
    description: 'Cronograma inteligente e revisões programadas.',
  },
  {
    icon: Scale,
    title: 'Notícias Jurídicas',
    description: 'Mudanças na lei, jurisprudência e casos atuais.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onStartFree, onStartPremium }) => {
  const { questions, legalUpdates, featuredEdition } = useOabData();
  const sampleQuestion = questions.find((q) => q.isFree) || questions[0];
  const [selectedSample, setSelectedSample] = useState<'A' | 'B' | 'C' | 'D' | null>(null);
  const [heroImgErr, setHeroImgErr] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  useEffect(() => {
    void trackVisitEvent({
      eventType: 'visit',
      page: 'landing',
      target: 'Acesso à página inicial',
      dedupeKey: 'visit:landing',
    });
  }, []);

  const handleStartFreeClick = (label: string) => {
    void trackVisitEvent({
      eventType: 'signup_intent',
      page: 'landing',
      target: label,
      dedupeKey: `cta:${label}`,
    });
    onStartFree();
  };

  const openDirectCheckout = (label = 'CTA: Assinar Premium (R$ 9,90)') => {
    void trackVisitEvent({
      eventType: 'checkout_intent',
      page: 'landing',
      target: label,
      dedupeKey: `cta:${label}`,
    });
    setCheckoutOpen(true);
  };

  const daysUntilExam = Math.max(
    0,
    Math.ceil((new Date(featuredEdition.firstPhaseDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
  );

  return (
    <div id="inicio" className="min-h-screen bg-[#F8FAFC] dark:bg-[#061024] text-[#0F172A] dark:text-slate-100 transition-colors">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#07142E]/95 backdrop-blur-md border-b border-slate-200 dark:border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-18 flex items-center justify-between gap-4">
          <BrandMark variant="adaptive" />

          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-200">
            <a href="#inicio" className="hover:text-[#0B1B3A] dark:hover:text-[#F5C443] transition-colors">
              Início
            </a>
            <a href="#recursos" className="hover:text-[#0B1B3A] dark:hover:text-[#F5C443] transition-colors">
              Recursos
            </a>
            <a href="#planos" className="hover:text-[#0B1B3A] dark:hover:text-[#F5C443] transition-colors">
              Planos
            </a>
            <a href="#amostra" className="hover:text-[#0B1B3A] dark:hover:text-[#F5C443] transition-colors">
              Conteúdos
            </a>
            <a href="#atualizacoes" className="hover:text-[#0B1B3A] dark:hover:text-[#F5C443] transition-colors">
              Notícias
            </a>
            <a href="#sobre" className="hover:text-[#0B1B3A] dark:hover:text-[#F5C443] transition-colors">
              Sobre
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => handleStartFreeClick('Botão: Entrar (Topo)')}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 rounded-lg border border-slate-300 dark:border-white/30 text-[#0B1B3A] dark:text-white text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => handleStartFreeClick('CTA: Criar Conta Grátis (Topo)')}
              className="px-4 py-2 rounded-lg bg-gradient-to-b from-[#FAD04C] to-[#E5B021] text-[#07142B] text-xs font-bold hover:brightness-105 transition-all whitespace-nowrap cursor-pointer shadow-xs"
            >
              Criar Conta Grátis
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section (Dark Midnight Navy in Dark Mode, Clean Editorial Light in Light Mode) */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#F1F5F9] via-white to-[#EEF2FF] dark:from-[#050E22] dark:via-[#0A1C3F] dark:to-[#07142C] pt-10 pb-20 lg:pt-14 lg:pb-24 border-b border-slate-200 dark:border-white/10">
        {/* Subtle Ambient Gold Radial Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[640px] h-[420px] rounded-full bg-[#EAB308]/10 dark:bg-[#EAB308]/12 blur-3xl"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-6 items-center">
            {/* Left Copy + Dual CTAs */}
            <div className="lg:col-span-5 space-y-5">
              <h1 className="font-editorial text-4xl sm:text-5xl font-bold leading-[1.12] tracking-tight text-[#0B1B3A] dark:text-white">
                Sua aprovação na{' '}
                <span className="text-[#B8860B] dark:text-[#F5C443] block mt-0.5">
                  1ª Fase da OAB
                </span>
                começa com um{' '}
                <span className="relative inline-block">
                  bom treino!
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 220 14"
                    className="absolute -bottom-2 left-0 w-full h-3 text-[#D4A017] dark:text-[#F5C443]"
                    fill="none"
                  >
                    <path
                      d="M3 10C58 2 148 2 217 9"
                      stroke="currentColor"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              </h1>

              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed pt-1 max-w-md">
                Questões comentadas, simulados, provas anteriores, plano de estudos e atualizações jurídicas em um só lugar.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => handleStartFreeClick('CTA: Cadastrar Grátis (Hero)')}
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-gradient-to-b from-[#FAD04C] to-[#E2AD1E] text-[#07142B] font-bold text-sm hover:brightness-105 transition-all cursor-pointer shadow-md"
                >
                  <UserPlus className="w-4 h-4" />
                  Cadastrar Grátis
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openDirectCheckout('CTA: Assinar Premium (Hero)')}
                  className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-[#0B1B3A] dark:bg-[#0B1B3A]/85 border-2 border-[#E5B84B] text-white hover:bg-[#132952] transition-colors cursor-pointer text-left"
                >
                  <Crown className="w-5 h-5 text-[#F5C443] shrink-0" />
                  <span className="leading-tight">
                    <span className="block text-xs font-bold text-white">Assinar Premium</span>
                    <span className="block text-xs font-extrabold text-[#F5C443] tabular-nums">
                      R$ 9,90/mês
                    </span>
                  </span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#D4A017] dark:text-[#F5C443] shrink-0" />
                  Comece agora com acesso gratuito
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#D4A017] dark:text-[#F5C443] shrink-0" />
                  Plano completo por apenas R$ 9,90/mês
                </span>
              </div>
            </div>

            {/* Center Focal Visual */}
            <div className="lg:col-span-3 flex justify-center">
              <div className="relative w-full max-w-[300px] lg:max-w-none aspect-[4/5] rounded-2xl overflow-hidden border border-[#E5B84B]/35 bg-[#0A1936] shadow-2xl">
                {!heroImgErr ? (
                  <img
                    src="/src/assets/images/feature_etica_scales_1796999608919.jpg"
                    alt="Balança da Justiça e livros jurídicos representando a preparação para a OAB"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgErr(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center">
                    <Scale className="w-16 h-16 text-[#F5C443] mb-3" />
                    <p className="font-editorial text-xl text-white">TREINO DA OAB</p>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#06122B] via-transparent to-[#06122B]/30" />
                <div className="absolute bottom-4 inset-x-4 rounded-xl bg-[#07142B]/85 backdrop-blur-sm border border-[#E5B84B]/40 p-3 text-center">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#F5C443]">
                    {featuredEdition.editionName}
                  </p>
                  <p className="font-mono text-lg font-bold text-white tabular-nums mt-0.5">
                    {daysUntilExam} dias até a 1ª Fase
                  </p>
                </div>
              </div>
            </div>

            {/* Right 5 Vertical Feature Highlights */}
            <div className="lg:col-span-4 space-y-3">
              {HERO_FEATURES.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="flex items-center gap-3.5 p-3 rounded-xl bg-white/85 dark:bg-[#0D2044]/75 border border-slate-200 dark:border-[#24437A]/70 backdrop-blur-xs"
                  >
                    <div className="w-11 h-11 rounded-xl bg-[#0B1B3A] dark:bg-[#102652] border border-[#E5B84B]/45 flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5 text-[#F5C443]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0B1B3A] dark:text-white leading-snug">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
                        {item.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Overlapping Stats Strip + "O que você encontra na plataforma" + Floating Premium Card */}
      <section id="recursos" className="relative max-w-7xl mx-auto px-4 sm:px-6 pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start -mt-10">
          {/* Left 8 Columns: Metric Bar + 5 Feature Cards */}
          <div className="lg:col-span-8 space-y-10">
            {/* Overlapping White/Dark Metric Ribbon */}
            <div className="bg-white dark:bg-[#0D1F42] border border-slate-200 dark:border-[#25457D] rounded-2xl shadow-lg px-5 py-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="flex items-center gap-3">
                <Target className="w-7 h-7 text-[#0B1B3A] dark:text-[#F5C443] shrink-0" />
                <div>
                  <p className="text-sm font-extrabold text-[#0B1B3A] dark:text-white leading-tight tabular-nums">
                    +10.000
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">Questões</p>
                </div>
              </div>
              <div className="flex items-center gap-3 sm:border-l sm:border-slate-200 dark:sm:border-white/10 sm:pl-4">
                <Layers className="w-7 h-7 text-[#0B1B3A] dark:text-[#F5C443] shrink-0" />
                <div>
                  <p className="text-sm font-extrabold text-[#0B1B3A] dark:text-white leading-tight">
                    Todas as
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">Disciplinas</p>
                </div>
              </div>
              <div className="flex items-center gap-3 sm:border-l sm:border-slate-200 dark:sm:border-white/10 sm:pl-4">
                <BookOpen className="w-7 h-7 text-[#0B1B3A] dark:text-[#F5C443] shrink-0" />
                <div>
                  <p className="text-sm font-extrabold text-[#0B1B3A] dark:text-white leading-tight">
                    Provas
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">Comentadas</p>
                </div>
              </div>
              <div className="flex items-center gap-3 sm:border-l sm:border-slate-200 dark:sm:border-white/10 sm:pl-4">
                <Calendar className="w-7 h-7 text-[#0B1B3A] dark:text-[#F5C443] shrink-0" />
                <div>
                  <p className="text-sm font-extrabold text-[#0B1B3A] dark:text-white leading-tight">
                    Planos de
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">45, 90 e 120 dias</p>
                </div>
              </div>
            </div>

            {/* Section Title with Flanking Gold Rules */}
            <div className="space-y-6">
              <div className="flex items-center gap-4">
                <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#E5B84B]/70" />
                <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0B1B3A] dark:text-white text-center">
                  O que você encontra na plataforma
                </h2>
                <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#E5B84B]/70" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5">
                {PLATFORM_CARDS.map((card) => {
                  const Icon = card.icon;
                  return (
                    <div
                      key={card.title}
                      className="bg-white dark:bg-[#0D1E3D] border border-slate-200 dark:border-[#1E3A6E] rounded-2xl p-4 text-center flex flex-col items-center justify-start gap-2.5 shadow-xs hover:border-[#E5B84B]/70 transition-colors"
                    >
                      <div className="w-11 h-11 rounded-xl bg-[#FEFCE8] dark:bg-[#132952] border border-[#E5B84B]/40 flex items-center justify-center">
                        <Icon className="w-5 h-5 text-[#B8860B] dark:text-[#F5C443]" />
                      </div>
                      <h3 className="text-sm font-bold text-[#0B1B3A] dark:text-white leading-snug">
                        {card.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {card.description}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right 4 Columns: Signature Dark-Navy & Gold Floating Premium Card */}
          <div className="lg:col-span-4">
            <div className="bg-gradient-to-b from-[#0E244E] via-[#091836] to-[#061024] text-white border-2 border-[#E5B84B] rounded-2xl p-6 sm:p-7 shadow-2xl space-y-6">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#EAB308]/15 border border-[#E5B84B]/50 flex items-center justify-center shrink-0">
                  <Crown className="w-6 h-6 text-[#F5C443]" />
                </div>
                <div>
                  <h3 className="text-xl font-extrabold text-white leading-tight">Plano Premium</h3>
                  <p className="text-xs text-slate-300 mt-0.5">Acesso completo por apenas</p>
                </div>
              </div>

              <div className="text-center py-2 border-y border-white/10">
                <span className="font-mono text-4xl font-extrabold text-[#F5C443] tabular-nums">
                  R$ 9,90
                </span>
                <span className="text-base font-semibold text-slate-200">/mês</span>
              </div>

              <ul className="space-y-3 text-sm text-slate-100">
                {[
                  'Acesso ilimitado às questões',
                  'Simulados completos',
                  'Provas anteriores comentadas',
                  'Plano de estudos personalizado',
                  'Atualizações jurídicas exclusivas',
                ].map((benefit) => (
                  <li key={benefit} className="flex items-center gap-2.5">
                    <Check className="w-4 h-4 text-[#F5C443] shrink-0" strokeWidth={2.8} />
                    <span>{benefit}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => openDirectCheckout('CTA: Quero o Plano Premium (Destaque)')}
                className="w-full py-3.5 rounded-xl bg-gradient-to-b from-[#FAD04C] to-[#E2AD1E] text-[#07142B] font-extrabold text-sm hover:brightness-105 transition-all inline-flex items-center justify-center gap-2 cursor-pointer shadow-md"
              >
                Quero o Plano Premium
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Free Sample Question */}
      {sampleQuestion && (
        <section
          id="amostra"
          className="bg-white dark:bg-[#09162E] border-y border-slate-200 dark:border-white/10 py-16"
        >
          <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-6">
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-[#B8860B] dark:text-[#F5C443]">
                Experimente agora sem cadastro
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0B1B3A] dark:text-white">
                Resolva uma questão demonstrativa comentada
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{sampleQuestion.discipline}</span>
                <span aria-hidden="true">·</span>
                <span>{sampleQuestion.subject}</span>
                {sampleQuestion.originReference && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{sampleQuestion.originReference}</span>
                  </>
                )}
              </div>
            </div>

            <div className="bg-[#F8FAFC] dark:bg-[#0D1F42] border border-slate-200 dark:border-[#1E3A6E] rounded-2xl p-6 sm:p-7 space-y-5">
              <p className="text-[15px] text-slate-800 dark:text-slate-100 leading-relaxed">
                {sampleQuestion.statement}
              </p>

              <div className="space-y-2.5">
                {sampleQuestion.alternatives.map((alt) => {
                  const isPicked = selectedSample === alt.letter;
                  const isCorrect = alt.letter === sampleQuestion.correctOption;
                  let style =
                    'bg-white dark:bg-[#08152C] border-slate-200 dark:border-[#1E3A6E] hover:border-[#E5B84B] text-slate-800 dark:text-slate-100';
                  if (selectedSample) {
                    if (isCorrect)
                      style =
                        'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-950 dark:text-emerald-200';
                    else if (isPicked)
                      style = 'bg-red-50 dark:bg-red-950/50 border-red-500 text-red-950 dark:text-red-200';
                  }

                  return (
                    <button
                      key={alt.letter}
                      type="button"
                      onClick={() => {
                        setSelectedSample(alt.letter);
                        void trackVisitEvent({
                          eventType: 'click',
                          page: 'landing',
                          target: 'Interação: Questão de Amostra',
                          dedupeKey: 'click:landing:sample_question',
                        });
                      }}
                      className={`w-full text-left p-4 rounded-xl border transition-colors flex items-start gap-3 cursor-pointer ${style}`}
                    >
                      <span className="font-mono text-xs font-bold w-6 h-6 rounded-md bg-[#0B1B3A] dark:bg-[#E5B84B] text-white dark:text-[#07142B] flex items-center justify-center shrink-0 mt-0.5">
                        {alt.letter}
                      </span>
                      <span className="text-sm leading-relaxed">{alt.text}</span>
                    </button>
                  );
                })}
              </div>

              {selectedSample && (
                <div className="bg-white dark:bg-[#08152C] border border-slate-200 dark:border-[#1E3A6E] rounded-xl p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    {selectedSample === sampleQuestion.correctOption ? (
                      <>
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                          Resposta correta — Gabarito {sampleQuestion.correctOption}
                        </span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-5 h-5 text-red-600 dark:text-red-400" />
                        <span className="text-sm font-bold text-red-800 dark:text-red-300">
                          Você marcou {selectedSample}. A alternativa correta é {sampleQuestion.correctOption}.
                        </span>
                      </>
                    )}
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    {sampleQuestion.explanation}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    <strong>Fundamento legal:</strong> {sampleQuestion.lawArticle} — {sampleQuestion.legalBasis}
                  </p>
                  {sampleQuestion.memoryTip && (
                    <p className="text-xs text-[#0B1B3A] dark:text-[#FDE68A] bg-[#FEFCE8] dark:bg-[#EAB308]/10 border border-[#EAB308]/40 rounded-lg p-3">
                      <strong>Dica para memorizar:</strong> {sampleQuestion.memoryTip}
                    </p>
                  )}
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={onStartFree}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#E5B84B] text-[#07142B] text-xs font-bold hover:brightness-105 transition-all cursor-pointer"
                    >
                      Criar conta gratuita e continuar treinando
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Plans Comparison Section */}
      <section id="planos" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-10">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#B8860B] dark:text-[#F5C443]">
            Planos transparentes
          </p>
          <h2 className="font-editorial text-3xl font-bold text-[#0B1B3A] dark:text-white">
            Compare o Plano Gratuito e o Plano Premium
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Assinatura mensal via Mercado Pago com acesso imediato e cancelamento simples respeitando integralmente o período contratado.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-[#0D1E3D] border border-slate-200 dark:border-[#1E3A6E] rounded-2xl p-7 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="font-editorial text-2xl font-bold text-[#0B1B3A] dark:text-white">
                  Plano Gratuito
                </h3>
                <span className="font-mono text-3xl font-bold text-[#0B1B3A] dark:text-white tabular-nums">
                  R$ 0,00
                </span>
              </div>
              <ul className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-white/10 text-sm text-slate-700 dark:text-slate-200">
                {[
                  'Questões gratuitas selecionadas em múltiplas disciplinas',
                  'Explicações básicas e gabarito imediato',
                  'Experiência inicial de simulado cronometrado',
                  'Painel de progresso com percentual de acertos',
                  'Notícias e atualizações jurídicas abertas',
                  '3 consultas diárias ao Professor OAB com IA',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#0B1B3A] dark:text-[#F5C443] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={() => handleStartFreeClick('CTA: Começar gratuitamente (Planos)')}
              className="w-full py-3 rounded-xl border border-[#0B1B3A] dark:border-white/25 text-[#0B1B3A] dark:text-white font-bold text-sm hover:bg-[#0B1B3A] hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              Começar gratuitamente
            </button>
          </div>

          <div className="bg-gradient-to-b from-[#0E244E] to-[#07142C] text-white border-2 border-[#E5B84B] rounded-2xl p-7 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="font-editorial text-2xl font-bold text-white">Plano Premium</h3>
                <div>
                  <span className="font-mono text-3xl font-bold text-[#F5C443] tabular-nums">R$ 9,90</span>
                  <span className="text-xs text-slate-300 ml-1">/mês</span>
                </div>
              </div>
              <ul className="space-y-2.5 pt-4 border-t border-white/10 text-sm text-slate-100">
                {[
                  'Banco completo de questões comentadas + análise de distratores',
                  'Simulados completos (80q / 5h), inéditos e personalizados',
                  'Provas anteriores comentadas com fundamentação atualizada',
                  'Plano de Estudos de 45, 90 e 120 dias com recálculo automático',
                  'Caderno de Erros com repetição espaçada (1, 7, 15 e 30 dias)',
                  'Trilha de Ética Profissional + 50 consultas/dia ao Professor OAB',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#F5C443] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={() => openDirectCheckout('CTA: Acesso completo R$ 9,90 (Planos)')}
              className="w-full py-3.5 rounded-xl bg-gradient-to-b from-[#FAD04C] to-[#E2AD1E] text-[#07142B] font-extrabold text-sm hover:brightness-105 transition-all cursor-pointer"
            >
              Quero acesso completo por R$ 9,90/mês
            </button>
          </div>
        </div>
      </section>

      {/* Open Legal Updates */}
      <section
        id="atualizacoes"
        className="bg-white dark:bg-[#09162E] border-t border-slate-200 dark:border-white/10 py-16"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#B8860B] dark:text-[#F5C443]">
                Atualizações jurídicas abertas
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0B1B3A] dark:text-white mt-1">
                Legislação vigente e jurisprudência explicadas para a prova
              </h2>
            </div>
            <button
              type="button"
              onClick={() => handleStartFreeClick('CTA: Ver todas notícias na plataforma')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1B3A] dark:text-[#F5C443] hover:underline cursor-pointer"
            >
              Ver todas na plataforma
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {legalUpdates
              .filter((u) => u.isFree)
              .slice(0, 3)
              .map((item) => (
                <article
                  key={item.id}
                  className="bg-[#F8FAFC] dark:bg-[#0D1F42] border border-slate-200 dark:border-[#1E3A6E] rounded-2xl p-5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                      <span className="text-[#B8860B] dark:text-[#F5C443]">
                        {item.officialSource.split('—')[0]}
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {item.legalUpdatedAt || 'Atualizado'}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#0B1B3A] dark:text-white leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {item.summary}
                    </p>
                  </div>
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    Status: {item.legalStatus === 'vigente' ? 'Legislação vigente' : item.legalStatus}
                  </span>
                </article>
              ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer id="sobre" className="bg-[#050E22] text-slate-400 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-lg">
            <BrandMark variant="light" />
            <p className="text-xs leading-relaxed">
              TREINO DA OAB é uma plataforma independente de preparação educacional para a 1ª Fase do Exame de Ordem. Não possui vínculo institucional com o CFOAB ou FGV e não promete aprovação garantida. Tratamento de dados em conformidade com a LGPD (Lei nº 13.709/2018).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <PWAInstallButton variant="subtle" />
            <div className="flex items-center gap-1.5 text-xs text-slate-300">
              <ShieldCheck className="w-4 h-4 text-[#F5C443]" />
              <span>Dados protegidos</span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-300">
              <FileText className="w-4 h-4 text-[#F5C443]" />
              <span>@treinodaob</span>
            </div>
          </div>
        </div>
      </footer>

      <CheckoutModal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        onLoginExisting={onStartPremium}
      />
    </div>
  );
};
