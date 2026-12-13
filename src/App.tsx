import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Calendar,
  ClipboardList,
  Crown,
  FileText,
  FileWarning,
  Heart,
  Home,
  Lightbulb,
  LogOut,
  Menu,
  Newspaper,
  Scale,
  Search,
  Shield,
  Target,
  User as UserIcon,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OabDataProvider, useOabData } from './context/OabDataContext';
import { ThemeProvider } from './context/ThemeContext';
import { BrandMark } from './components/BrandMark';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ThemeToggle } from './components/ThemeToggle';
import { LandingPage } from './components/LandingPage';
import { StudentDashboard } from './components/student/StudentDashboard';
import { QuestionBankView } from './components/student/QuestionBankView';
import { MockExamsView } from './components/student/MockExamsView';
import { StudyPlanView } from './components/student/StudyPlanView';
import { ErrorBookAndFavoritesView } from './components/student/ErrorBookAndFavoritesView';
import { PerformanceView } from './components/student/PerformanceView';
import { CommentedExamsView } from './components/student/CommentedExamsView';
import { EthicsHighlightView } from './components/student/EthicsHighlightView';
import { LegalUpdatesView } from './components/student/LegalUpdatesView';
import { OabCalendarView } from './components/student/OabCalendarView';
import { ProfessorOabView } from './components/student/ProfessorOabView';
import { LupaTipsView } from './components/student/LupaTipsView';
import { ProfileView, SubscriptionView } from './components/student/SubscriptionAndProfileView';
import { AdminPanel } from './components/admin/AdminPanel';
import { trackVisitEvent } from './utils/visitorTracker';
import type { StudentTab } from './types/oab';

interface NavItem {
  id: StudentTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  tag?: string;
  accentGold?: boolean;
}

const PRIMARY_NAV: NavItem[] = [
  { id: 'inicio', label: 'Início', icon: Home },
  { id: 'questoes', label: 'Questões', icon: BookOpen },
  { id: 'simulados', label: 'Simulados', icon: ClipboardList },
  { id: 'provas', label: 'Provas Comentadas', icon: FileText },
  { id: 'dicas', label: 'Dicas · Método LUPA', icon: Lightbulb, tag: 'LUPA', accentGold: true },
  { id: 'plano', label: 'Plano de Estudos', icon: Target },
  { id: 'erros', label: 'Caderno de Erros', icon: FileWarning },
  { id: 'favoritos', label: 'Favoritos', icon: Heart },
  { id: 'atualizacoes', label: 'Atualizações Jurídicas', icon: Newspaper },
  { id: 'calendario', label: 'Calendário OAB', icon: Calendar },
  { id: 'professor', label: 'Professor OAB (IA)', icon: Bot, tag: 'IA' },
];

const SECONDARY_NAV: NavItem[] = [
  { id: 'etica', label: 'Ética Profissional', icon: Scale },
  { id: 'desempenho', label: 'Meu Desempenho', icon: BarChart3 },
  { id: 'assinatura', label: 'Minha Assinatura', icon: Crown, accentGold: true },
  { id: 'perfil', label: 'Meu Perfil', icon: UserIcon },
];

const TAB_TITLES: Record<StudentTab, string> = {
  inicio: 'Painel do Estudante',
  questoes: 'Banco de Questões',
  simulados: 'Simulados OAB',
  provas: 'Provas Anteriores Comentadas',
  dicas: 'Dicas de Prova · Método LUPA',
  plano: 'Plano de Estudos Inteligente',
  desempenho: 'Meu Desempenho',
  erros: 'Caderno de Erros',
  favoritos: 'Questões Favoritas',
  etica: 'Ética Profissional em Destaque',
  atualizacoes: 'Atualizações Jurídicas',
  calendario: 'Calendário Oficial OAB',
  professor: 'Professor OAB (IA)',
  assinatura: 'Minha Assinatura',
  perfil: 'Meu Perfil',
};

const WorkspaceShell: React.FC = () => {
  const {
    authReady,
    firebaseUser,
    profile,
    isAdmin,
    isPremiumActive,
    errorBanner,
    clearError,
    loginWithGoogle,
    logout,
    questions,
    legalUpdates,
    answers,
    featuredEdition,
  } = useOabData();

  const [activeTab, setActiveTab] = useState<StudentTab>('inicio');
  const [adminMode, setAdminMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingUpgradeAfterLogin, setPendingUpgradeAfterLogin] = useState(false);
  const [questionDisciplineFilter, setQuestionDisciplineFilter] = useState<string>('Todas');
  const [startQuestionsWithLupa, setStartQuestionsWithLupa] = useState(false);
  const [professorPrompt, setProfessorPrompt] = useState<string | undefined>(undefined);
  const [globalSearch, setGlobalSearch] = useState('');
  const [showNotifPopover, setShowNotifPopover] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mp_status')) {
      setPendingUpgradeAfterLogin(true);
    }
  }, []);

  useEffect(() => {
    if (firebaseUser && pendingUpgradeAfterLogin) {
      setActiveTab('assinatura');
      setAdminMode(false);
      setPendingUpgradeAfterLogin(false);
    }
  }, [firebaseUser, pendingUpgradeAfterLogin]);

  useEffect(() => {
    if (firebaseUser) {
      void trackVisitEvent({
        eventType: 'login',
        page: 'inicio',
        target: 'Entrada na área do aluno',
        dedupeKey: `login:${firebaseUser.uid}`,
      });
    }
  }, [firebaseUser]);

  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (q.length < 2) return [];
    const matchedQ = questions
      .filter(
        (item) =>
          item.discipline.toLowerCase().includes(q) ||
          item.subject.toLowerCase().includes(q) ||
          item.lawArticle.toLowerCase().includes(q) ||
          item.statement.toLowerCase().includes(q),
      )
      .slice(0, 4)
      .map((item) => ({
        id: item.id,
        type: 'Questão' as const,
        title: `${item.discipline} — ${item.subject}`,
        subtitle: item.lawArticle,
        tab: 'questoes' as StudentTab,
        discipline: item.discipline,
      }));

    const matchedNews = legalUpdates
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.summary.toLowerCase().includes(q),
      )
      .slice(0, 3)
      .map((item) => ({
        id: item.id,
        type: 'Notícia' as const,
        title: item.title,
        subtitle: item.officialSource,
        tab: 'atualizacoes' as StudentTab,
        discipline: undefined,
      }));

    return [...matchedQ, ...matchedNews];
  }, [globalSearch, legalUpdates, questions]);

  const dueErrorsCount = useMemo(
    () => answers.filter((a) => a.inErrorBook).length,
    [answers],
  );

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#07142B] text-white flex flex-col items-center justify-center p-6 gap-4">
        <BrandMark variant="light" layout="stacked" />
        <p className="text-sm text-slate-300">Preparando seu ambiente de estudos...</p>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <LandingPage
        onStartFree={() => void loginWithGoogle()}
        onStartPremium={() => {
          setPendingUpgradeAfterLogin(true);
          void loginWithGoogle();
        }}
      />
    );
  }

  if (profile?.blocked && !isAdmin) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#07142B] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#0D1E3D] rounded-2xl border border-slate-200 dark:border-[#1E3A6E] p-7 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="font-editorial text-xl font-semibold text-[#0B1B3A] dark:text-white">
            Acesso temporariamente suspenso
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Sua conta foi suspensa pela administração do TREINO DA OAB. Caso acredite que houve um engano, entre em
            contato com o suporte oficial.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full py-2.5 rounded-lg bg-[#0B1B3A] text-white text-sm font-semibold hover:bg-[#132952] cursor-pointer"
          >
            Sair da conta
          </button>
        </div>
      </div>
    );
  }

  const handleNavigate = (tab: StudentTab) => {
    setAdminMode(false);
    setActiveTab(tab);
    setMobileMenuOpen(false);
    setShowNotifPopover(false);
    void trackVisitEvent({
      eventType: 'click',
      page: tab,
      target: `Aba: ${TAB_TITLES[tab]}`,
      dedupeKey: `tab:${tab}`,
    });
  };

  const handleAskProfessor = (promptText: string) => {
    setProfessorPrompt(promptText);
    setAdminMode(false);
    setActiveTab('professor');
    setMobileMenuOpen(false);
  };

  const handleSelectDiscipline = (discipline: string) => {
    setQuestionDisciplineFilter(discipline);
    setAdminMode(false);
    setActiveTab('questoes');
    setMobileMenuOpen(false);
  };

  const handleGoToEthicsQuestions = () => {
    handleSelectDiscipline('Ética Profissional');
  };

  const firstName = profile?.displayName?.split(' ')[0] || 'Estudante';

  const renderNavItem = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = !adminMode && activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          if (item.id === 'questoes') setQuestionDisciplineFilter('Todas');
          handleNavigate(item.id);
        }}
        className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-[13px] transition-all cursor-pointer ${
          isActive
            ? 'bg-gradient-to-r from-[#E8BC4B] to-[#C89223] text-[#07142B] font-bold shadow-md'
            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/8 font-medium'
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <Icon
            className={`w-4 h-4 shrink-0 ${
              isActive
                ? 'text-[#07142B]'
                : item.accentGold
                ? 'text-[#D4A017] dark:text-[#F5C443]'
                : 'text-slate-500 dark:text-slate-300'
            }`}
          />
          <span className="truncate">{item.label}</span>
        </span>
        {item.tag && (
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
              isActive
                ? 'bg-[#07142B]/15 text-[#07142B]'
                : 'bg-indigo-600/20 text-indigo-700 dark:bg-indigo-500/30 dark:text-indigo-200'
            }`}
          >
            {item.tag}
          </span>
        )}
      </button>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-gradient-to-b dark:from-[#06122A] dark:to-[#040D20] border-r border-slate-200 dark:border-[#193261]">
      {/* Top Brand Logo Stacked */}
      <div className="px-4 pt-5 pb-4 flex items-center justify-center relative">
        <BrandMark variant="adaptive" layout="stacked" onClick={() => handleNavigate('inicio')} />
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden absolute top-3 right-3 p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          aria-label="Fechar menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setAdminMode((v) => !v);
              setMobileMenuOpen(false);
            }}
            className={`w-full mb-2 flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              adminMode
                ? 'bg-gradient-to-r from-[#E8BC4B] to-[#C89223] text-[#07142B]'
                : 'bg-[#0B1B3A] dark:bg-white/10 text-[#F5C443] hover:brightness-110'
            }`}
          >
            <Shield className="w-4 h-4 shrink-0" />
            <span>{adminMode ? 'Voltar à Área do Aluno' : 'Painel Master Admin'}</span>
          </button>
        )}

        {PRIMARY_NAV.map(renderNavItem)}

        <div className="my-2.5 border-t border-slate-200 dark:border-white/10" />

        {SECONDARY_NAV.map(renderNavItem)}
      </div>

      {/* Bottom Premium Promo Card (when Free) or Clean Logout Strip */}
      <div className="p-3 space-y-2.5 border-t border-slate-200 dark:border-white/10">
        {!isPremiumActive && (
          <div className="rounded-2xl bg-gradient-to-b from-[#1A2D54] to-[#081530] border border-[#E5B84B]/80 p-3.5 text-center space-y-2 shadow-lg">
            <Crown className="w-5 h-5 text-[#F5C443] mx-auto" />
            <div>
              <p className="text-xs font-bold text-[#F5C443]">Plano Premium</p>
              <p className="text-[11px] text-slate-200">Acesso completo por</p>
              <p className="font-mono text-base font-extrabold text-[#F5C443] tabular-nums">
                R$ 9,90<span className="text-xs font-medium text-slate-200">/mês</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleNavigate('assinatura')}
              className="w-full py-2 rounded-lg bg-gradient-to-b from-[#FAD04C] to-[#E2AD1E] text-[#07142B] text-xs font-extrabold hover:brightness-105 transition-all cursor-pointer"
            >
              Assinar Premium
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => void logout()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/6 dark:hover:bg-white/12 text-xs font-semibold text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sair da conta
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F1F5F9] dark:bg-[#07142B] text-[#0F172A] dark:text-slate-100 flex transition-colors">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full shadow-2xl">{sidebarContent}</div>
          <div
            className="flex-1 bg-[#040B1A]/70 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar matching Image 1 */}
        <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#081631]/95 backdrop-blur-md border-b border-slate-200 dark:border-[#193261] px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          {/* Left: Hamburger + Greeting / Section Title */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Abrir menu de navegação"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-base sm:text-lg font-extrabold text-[#0B1B3A] dark:text-white leading-tight truncate">
                {adminMode
                  ? 'Painel Master Admin'
                  : activeTab === 'inicio'
                  ? `Olá, ${firstName}!`
                  : TAB_TITLES[activeTab]}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-300 truncate hidden sm:block">
                {adminMode
                  ? 'Gestão editorial, usuários e assinaturas'
                  : 'Vamos juntos rumo à sua aprovação na OAB!'}
              </p>
            </div>
          </div>

          {/* Center: Global Search Input */}
          <div className="hidden md:block relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Buscar questões, leis, artigos, notícias..."
              className="w-full pl-4 pr-10 py-2 rounded-xl bg-slate-100 dark:bg-[#102348] border border-slate-200 dark:border-[#24437A] text-xs sm:text-sm text-[#0B1B3A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E5B84B]"
            />
            {searchResults.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-2 rounded-xl bg-white dark:bg-[#0D1E3D] border border-slate-200 dark:border-[#24437A] shadow-xl overflow-hidden z-50 divide-y divide-slate-100 dark:divide-white/10">
                {searchResults.map((res) => (
                  <button
                    key={`${res.type}_${res.id}`}
                    type="button"
                    onClick={() => {
                      if (res.discipline) setQuestionDisciplineFilter(res.discipline);
                      setGlobalSearch('');
                      handleNavigate(res.tab);
                    }}
                    className="w-full text-left px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-[#152E5B] transition-colors cursor-pointer"
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#B8860B] dark:text-[#F5C443]">
                      {res.type}
                    </p>
                    <p className="text-xs font-semibold text-[#0B1B3A] dark:text-white truncate">{res.title}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{res.subtitle}</p>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right: Claro/Escuro Toggle + PWA + Notifications + Profile Avatar */}
          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle />

            <div className="hidden xl:block">
              <PWAInstallButton variant="adaptive" />
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifPopover((v) => !v)}
                className="relative p-2 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-[#11264D] text-[#0B1B3A] dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-[#183366] transition-colors cursor-pointer"
                aria-label="Notificações"
              >
                <Bell className="w-4 h-4" />
                {dueErrorsCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-red-500 border-2 border-white dark:border-[#081631]" />
                )}
              </button>

              {showNotifPopover && (
                <div className="absolute right-0 top-full mt-2 w-72 rounded-xl bg-white dark:bg-[#0D1E3D] border border-slate-200 dark:border-[#24437A] shadow-xl p-4 space-y-3 z-50">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-[#0B1B3A] dark:text-white">Lembretes de Estudo</p>
                    <button
                      type="button"
                      onClick={() => setShowNotifPopover(false)}
                      className="text-[11px] text-slate-500 hover:underline cursor-pointer"
                    >
                      Fechar
                    </button>
                  </div>
                  <div className="space-y-2 text-xs">
                    <button
                      type="button"
                      onClick={() => handleNavigate('erros')}
                      className="w-full text-left p-2.5 rounded-lg bg-slate-50 dark:bg-[#09162E] border border-slate-200 dark:border-white/10 hover:border-[#E5B84B] cursor-pointer"
                    >
                      <p className="font-semibold text-[#0B1B3A] dark:text-white">Caderno de Erros</p>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                        {dueErrorsCount > 0
                          ? `${dueErrorsCount} questão(ões) aguardando revisão espaçada.`
                          : 'Nenhuma revisão pendente no momento.'}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigate('calendario')}
                      className="w-full text-left p-2.5 rounded-lg bg-slate-50 dark:bg-[#09162E] border border-slate-200 dark:border-white/10 hover:border-[#E5B84B] cursor-pointer"
                    >
                      <p className="font-semibold text-[#0B1B3A] dark:text-white">{featuredEdition.editionName}</p>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                        1ª Fase prevista para {featuredEdition.firstPhaseDate}.
                      </p>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleNavigate('perfil')}
              title="Meu Perfil"
              className="w-9 h-9 rounded-full overflow-hidden border-2 border-[#E5B84B] bg-[#132952] text-[#F5C443] text-xs font-bold flex items-center justify-center shrink-0 cursor-pointer"
            >
              {profile?.photoURL ? (
                <img
                  src={profile.photoURL}
                  alt={profile.displayName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                firstName.slice(0, 1).toUpperCase()
              )}
            </button>
          </div>
        </header>

        {errorBanner && (
          <div className="mx-4 sm:mx-6 mt-4 rounded-xl border border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-900 dark:text-red-200 flex items-center justify-between gap-4">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={clearError}
              className="text-xs font-semibold underline shrink-0 cursor-pointer"
            >
              Dispensar
            </button>
          </div>
        )}

        <main className="oab-workspace-content flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {adminMode && isAdmin ? (
            <AdminPanel />
          ) : (
            <>
              {activeTab === 'inicio' && (
                <StudentDashboard
                  onNavigate={handleNavigate}
                  onOpenUpgrade={() => handleNavigate('assinatura')}
                />
              )}
              {activeTab === 'questoes' && (
                <QuestionBankView
                  key={`${questionDisciplineFilter}_${startQuestionsWithLupa ? 'lupa' : 'std'}`}
                  initialDiscipline={questionDisciplineFilter}
                  initialLupaEnabled={startQuestionsWithLupa}
                  onAskProfessor={handleAskProfessor}
                  onOpenUpgrade={() => handleNavigate('assinatura')}
                />
              )}
              {activeTab === 'simulados' && (
                <MockExamsView onOpenUpgrade={() => handleNavigate('assinatura')} />
              )}
              {activeTab === 'provas' && (
                <CommentedExamsView onOpenUpgrade={() => handleNavigate('assinatura')} />
              )}
              {activeTab === 'dicas' && (
                <LupaTipsView
                  onGoToQuestionBank={() => {
                    setQuestionDisciplineFilter('Todas');
                    setStartQuestionsWithLupa(true);
                    handleNavigate('questoes');
                  }}
                />
              )}
              {activeTab === 'plano' && (
                <StudyPlanView onOpenUpgrade={() => handleNavigate('assinatura')} />
              )}
              {activeTab === 'desempenho' && (
                <PerformanceView
                  onOpenUpgrade={() => handleNavigate('assinatura')}
                  onSelectDiscipline={handleSelectDiscipline}
                />
              )}
              {activeTab === 'erros' && <ErrorBookAndFavoritesView mode="erros" />}
              {activeTab === 'favoritos' && <ErrorBookAndFavoritesView mode="favoritos" />}
              {activeTab === 'etica' && (
                <EthicsHighlightView
                  onGoToEthicsQuestions={handleGoToEthicsQuestions}
                  onGoToMocks={() => handleNavigate('simulados')}
                  onAskProfessor={handleAskProfessor}
                />
              )}
              {activeTab === 'atualizacoes' && (
                <LegalUpdatesView onOpenUpgrade={() => handleNavigate('assinatura')} />
              )}
              {activeTab === 'calendario' && <OabCalendarView />}
              {activeTab === 'professor' && (
                <ProfessorOabView
                  initialPrompt={professorPrompt}
                  onClearInitialPrompt={() => setProfessorPrompt(undefined)}
                  onOpenUpgrade={() => handleNavigate('assinatura')}
                />
              )}
              {activeTab === 'assinatura' && <SubscriptionView />}
              {activeTab === 'perfil' && <ProfileView />}
            </>
          )}
        </main>
      </div>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <OabDataProvider>
          <WorkspaceShell />
          <OfflineIndicator />
        </OabDataProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
