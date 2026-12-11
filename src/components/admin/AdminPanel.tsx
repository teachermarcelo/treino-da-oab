import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  CreditCard,
  Database,
  Edit3,
  Eye,
  FileCode,
  FileText,
  KeyRound,
  Lock,
  Newspaper,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useOabData } from '../../context/OabDataContext';
import { OAB_DISCIPLINES } from '../../data/oabSeedData';
import type {
  AdminTab,
  CommentedExam,
  LegalUpdate,
  LegalUpdateCategory,
  MockExam,
  OabCalendarEdition,
  Question,
  UserProfile,
} from '../../types/oab';
import { SafeRichText } from '../SafeRichText';
import { PdfQuestionImporter } from './PdfQuestionImporter';
import { CalendarTextImporter } from './CalendarTextImporter';
import { AdminPasswordGate } from './AdminPasswordGate';
import { formatBrDate } from '../../utils/oabCalendarParser';

const ADMIN_TABS: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'visao_geral', label: 'Visão Geral', icon: BarChart3 },
  { id: 'usuarios', label: 'Usuários', icon: Users },
  { id: 'questoes', label: 'Questões', icon: BookOpen },
  { id: 'simulados', label: 'Simulados', icon: Activity },
  { id: 'provas', label: 'Provas Comentadas', icon: FileText },
  { id: 'conteudo', label: 'Notícias & Conteúdo', icon: Newspaper },
  { id: 'calendario', label: 'Calendário OAB', icon: Calendar },
  { id: 'assinaturas', label: 'Assinaturas', icon: CreditCard },
  { id: 'auditoria', label: 'Auditoria', icon: Shield },
];

function isSafeHttpsUrl(value: string): boolean {
  if (!value.trim()) return true;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function slugId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

const EMPTY_QUESTION: Omit<Question, 'createdAt' | 'updatedAt'> = {
  id: '',
  discipline: 'Ética Profissional',
  subject: '',
  subsubject: '',
  board: 'FGV',
  examNumber: '42º Exame',
  year: 2025,
  difficulty: 'media',
  questionType: 'Caso Concreto',
  reviewStatus: 'revisada',
  isFree: false,
  isDemo: false,
  published: true,
  statement: '',
  alternatives: [
    { letter: 'A', text: '' },
    { letter: 'B', text: '' },
    { letter: 'C', text: '' },
    { letter: 'D', text: '' },
  ],
  correctOption: 'A',
  explanation: '',
  wrongAlternativesAnalysis: '',
  legalBasis: '',
  lawArticle: '',
  jurisprudence: '',
  memoryTip: '',
  originReference: '',
  version: 1,
};

const EMPTY_MOCK: Omit<MockExam, 'createdAt' | 'updatedAt'> = {
  id: '',
  title: '',
  category: 'inedito',
  examEdition: '43º Exame',
  year: 2025,
  durationMinutes: 60,
  questionIds: [],
  isFree: false,
  published: true,
  version: 1,
  description: '',
};

const EMPTY_EXAM: Omit<CommentedExam, 'createdAt' | 'updatedAt'> = {
  id: '',
  title: '',
  examEdition: '42º Exame',
  year: 2025,
  examType: 'Prova Tipo 1 — Branca',
  applicationDate: '2025-04-06',
  pdfUrl: 'https://examedeordem.oab.org.br',
  sourceAttribution: 'Conselho Federal da OAB / FGV Conhecimento',
  licenseNote: 'Prova oficial pública disponibilizada para fins educacionais com comentários autorais.',
  summary: '',
  gabaritoNotes: '',
  published: true,
  version: 1,
};

const EMPTY_UPDATE: Omit<LegalUpdate, 'createdAt' | 'updatedAt'> = {
  id: '',
  title: '',
  category: 'legislacao',
  legalStatus: 'vigente',
  legalUpdatedAt: new Date().toISOString().slice(0, 10),
  summary: '',
  contentBody: '',
  legalBasis: '',
  officialSource: 'Planalto / STF / STJ / CFOAB',
  oabRelevance: 'Alta incidência na 1ª Fase da OAB',
  isImportant: true,
  isFree: true,
  published: true,
  version: 1,
};

const EMPTY_CALENDAR: Omit<OabCalendarEdition, 'updatedAt'> = {
  id: '',
  editionName: '51º Exame de Ordem Unificado',
  editionNumber: 51,
  editalDate: '',
  registrationStart: '',
  registrationEnd: '',
  registrationNote: '',
  firstPhaseDate: '2028-01-16',
  secondPhaseDate: '',
  gabaritoDate: '',
  preliminaryResultDate: '',
  appealsDeadline: '',
  finalResultDate: '',
  reaproveitamentoNotes: '',
  statusNote: '',
  officialSourceUrl: 'https://www.oab.org.br',
  isFeatured: false,
};

interface AdminPanelInnerProps {
  onOpenResetModal: () => void;
  onLockPanel: () => void;
}

const AdminPanelInner: React.FC<AdminPanelInnerProps> = ({
  onOpenResetModal,
  onLockPanel,
}) => {
  const {
    allUsers,
    allSubscriptions,
    auditLogs,
    questions,
    mockExams,
    commentedExams,
    legalUpdates,
    calendarEditions,
    refreshAdminData,
    seedInitialFirestoreCatalog,
    saveQuestion,
    saveQuestionsBatch,
    deleteQuestion,
    saveMockExam,
    deleteMockExam,
    saveCommentedExam,
    deleteCommentedExam,
    saveLegalUpdate,
    deleteLegalUpdate,
    saveCalendarEdition,
    deleteCalendarEdition,
    adminUpdateUserAccess,
  } = useOabData();

  const [activeTab, setActiveTab] = useState<AdminTab>('visao_geral');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // User filters
  const [userSearch, setUserSearch] = useState('');

  // Question form, PDF AI import & JSON bulk import
  const [qForm, setQForm] = useState<Omit<Question, 'createdAt' | 'updatedAt'>>(EMPTY_QUESTION);
  const [showQForm, setShowQForm] = useState(false);
  const [showPdfImport, setShowPdfImport] = useState(false);
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [bulkJson, setBulkJson] = useState('');
  const [qSearch, setQSearch] = useState('');

  // Mock form & PDF import
  const [mForm, setMForm] = useState<Omit<MockExam, 'createdAt' | 'updatedAt'>>(EMPTY_MOCK);
  const [showMForm, setShowMForm] = useState(false);
  const [showMockPdfImport, setShowMockPdfImport] = useState(false);

  // Commented exam form
  const [eForm, setEForm] = useState<Omit<CommentedExam, 'createdAt' | 'updatedAt'>>(EMPTY_EXAM);
  const [showEForm, setShowEForm] = useState(false);

  // Legal content editor
  const [uForm, setUForm] = useState<Omit<LegalUpdate, 'createdAt' | 'updatedAt'>>(EMPTY_UPDATE);
  const [editorMode, setEditorMode] = useState<'visual' | 'html' | 'preview'>('visual');

  // Calendar form
  const [cForm, setCForm] = useState<Omit<OabCalendarEdition, 'updatedAt'>>(EMPTY_CALENDAR);

  // Subscription filter
  const [subFilter, setSubFilter] = useState<'all' | 'active' | 'canceled' | 'expired'>('all');

  useEffect(() => {
    void refreshAdminData();
  }, [refreshAdminData]);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
  };

  // KPI computations
  const kpis = useMemo(() => {
    const totalUsers = allUsers.length;
    const activeUsers = allUsers.filter((u) => !u.blocked).length;
    const premiumUsers = allUsers.filter(
      (u) => u.plan === 'premium' && (u.subscriptionStatus === 'active' || u.subscriptionStatus === 'canceled'),
    ).length;
    const freeUsers = Math.max(0, totalUsers - premiumUsers);
    const mrr = premiumUsers * 9.9;
    return {
      totalUsers,
      activeUsers,
      freeUsers,
      premiumUsers,
      mrr,
      questionsCount: questions.length,
      mocksCount: mockExams.length,
      examsCount: commentedExams.length,
      updatesCount: legalUpdates.length,
    };
  }, [allUsers, commentedExams.length, legalUpdates.length, mockExams.length, questions.length]);

  const validQuestionIds = useMemo(() => new Set(questions.map((q) => q.id)), [questions]);
  const publishedQuestionsCount = useMemo(
    () => questions.filter((q) => q.published).length,
    [questions],
  );

  const disciplineDistribution = useMemo(() => {
    const counts = new Map<string, number>();
    questions.forEach((q) => counts.set(q.discipline, (counts.get(q.discipline) || 0) + 1));
    return Array.from(counts.entries())
      .map(([name, total]) => ({ name: name.length > 18 ? `${name.slice(0, 17)}…` : name, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 10);
  }, [questions]);

  const filteredUsers = useMemo(() => {
    const term = userSearch.trim().toLowerCase();
    if (!term) return allUsers;
    return allUsers.filter(
      (u) => u.displayName.toLowerCase().includes(term) || u.email.toLowerCase().includes(term),
    );
  }, [allUsers, userSearch]);

  const filteredQuestions = useMemo(() => {
    const term = qSearch.trim().toLowerCase();
    if (!term) return questions;
    return questions.filter(
      (q) =>
        q.discipline.toLowerCase().includes(term) ||
        q.subject.toLowerCase().includes(term) ||
        q.statement.toLowerCase().includes(term),
    );
  }, [qSearch, questions]);

  const filteredSubs = useMemo(() => {
    if (subFilter === 'all') return allSubscriptions;
    return allSubscriptions.filter((s) => s.status === subFilter);
  }, [allSubscriptions, subFilter]);

  const handleSeedCatalog = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const count = await seedInitialFirestoreCatalog();
      showToast('ok', `Catálogo inicial publicado no Firestore (${count} registros gravados).`);
      await refreshAdminData();
    } catch {
      showToast('err', 'Falha ao publicar catálogo inicial no Firestore.');
    } finally {
      setBusy(false);
    }
  };

  const handleUserAction = async (
    target: UserProfile,
    updates: {
      plan?: 'free' | 'premium';
      subscriptionStatus?: 'none' | 'active' | 'canceled' | 'expired';
      blocked?: boolean;
      subscriptionEndsAt?: string;
    },
    successMsg: string,
  ) => {
    setBusy(true);
    try {
      await adminUpdateUserAccess(target, updates);
      showToast('ok', successMsg);
    } catch {
      showToast('err', 'Não foi possível atualizar as permissões do usuário.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qForm.statement.trim() || !qForm.subject.trim() || !qForm.explanation.trim()) {
      showToast('err', 'Preencha assunto, enunciado e comentário explicativo.');
      return;
    }
    if (qForm.alternatives.some((a) => !a.text.trim())) {
      showToast('err', 'Todas as quatro alternativas (A, B, C e D) devem ser preenchidas.');
      return;
    }
    setBusy(true);
    try {
      const id = qForm.id || slugId('q');
      await saveQuestion({ ...qForm, id });
      showToast('ok', `Questão ${qForm.id ? 'atualizada' : 'cadastrada'} com sucesso.`);
      setQForm(EMPTY_QUESTION);
      setShowQForm(false);
    } catch {
      showToast('err', 'Erro ao salvar questão no Firestore.');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkImportQuestions = async () => {
    setBusy(true);
    try {
      const parsed = JSON.parse(bulkJson) as unknown;
      if (!Array.isArray(parsed) || parsed.length === 0) {
        showToast('err', 'Informe um array JSON válido com pelo menos 1 questão.');
        setBusy(false);
        return;
      }
      let imported = 0;
      for (const raw of parsed.slice(0, 30)) {
        const item = raw as Partial<Question>;
        if (!item.discipline || !item.subject || !item.statement || !Array.isArray(item.alternatives)) continue;
        await saveQuestion({
          ...EMPTY_QUESTION,
          ...item,
          id: item.id || slugId('q_imp'),
          year: Number(item.year || 2025),
          board: item.board || 'FGV',
          difficulty: item.difficulty || 'media',
          correctOption: item.correctOption || 'A',
          explanation: item.explanation || 'Comentário em revisão editorial.',
          legalBasis: item.legalBasis || 'Legislação federal vigente.',
          lawArticle: item.lawArticle || 'Consulte o dispositivo legal aplicável.',
          published: item.published ?? true,
          isFree: Boolean(item.isFree),
          version: 1,
        });
        imported++;
      }
      showToast('ok', `${imported} questão(ões) importada(s) com sucesso para o banco.`);
      setBulkJson('');
      setShowBulkImport(false);
    } catch {
      showToast('err', 'JSON inválido. Verifique a sintaxe antes de importar.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMock = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedQuestionIds = Array.from(new Set(mForm.questionIds)).filter((id) =>
      validQuestionIds.has(id),
    );
    if (!mForm.title.trim() || cleanedQuestionIds.length === 0) {
      showToast('err', 'Informe o título e selecione ao menos uma questão válida para o simulado.');
      return;
    }
    setBusy(true);
    try {
      await saveMockExam({ ...mForm, questionIds: cleanedQuestionIds, id: mForm.id || slugId('mock') });
      showToast('ok', `Simulado salvo com ${cleanedQuestionIds.length} questão(ões) vinculadas.`);
      setMForm(EMPTY_MOCK);
      setShowMForm(false);
    } catch {
      showToast('err', 'Erro ao salvar simulado.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eForm.title.trim() || !eForm.sourceAttribution.trim()) {
      showToast('err', 'Informe título e atribuição oficial da prova.');
      return;
    }
    if (eForm.pdfUrl && !isSafeHttpsUrl(eForm.pdfUrl)) {
      showToast('err', 'A URL do caderno oficial deve começar com https://.');
      return;
    }
    setBusy(true);
    try {
      await saveCommentedExam({ ...eForm, id: eForm.id || slugId('exam') });
      showToast('ok', 'Prova comentada salva com sucesso.');
      setEForm(EMPTY_EXAM);
      setShowEForm(false);
    } catch {
      showToast('err', 'Erro ao salvar prova comentada.');
    } finally {
      setBusy(false);
    }
  };

  const insertSnippet = (snippet: string) => {
    setUForm((prev) => ({
      ...prev,
      contentBody: prev.contentBody ? `${prev.contentBody}\n${snippet}` : snippet,
    }));
  };

  const handleSaveLegalUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uForm.title.trim() || !uForm.summary.trim() || !uForm.contentBody.trim()) {
      showToast('err', 'Preencha título, resumo executivo e conteúdo do artigo.');
      return;
    }
    setBusy(true);
    try {
      await saveLegalUpdate({ ...uForm, id: uForm.id || slugId('news') });
      showToast('ok', 'Conteúdo jurídico publicado com sucesso.');
      setUForm(EMPTY_UPDATE);
    } catch {
      showToast('err', 'Erro ao publicar atualização jurídica.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCalendar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cForm.editionName.trim() || !cForm.firstPhaseDate.trim()) {
      showToast('err', 'Informe o nome da edição e a data da 1ª Fase.');
      return;
    }
    if (!isSafeHttpsUrl(cForm.officialSourceUrl)) {
      showToast('err', 'A URL da fonte oficial deve começar com https://.');
      return;
    }
    setBusy(true);
    try {
      await saveCalendarEdition({
        ...cForm,
        id: cForm.id || `oab_${cForm.editionNumber}`,
      });
      showToast('ok', 'Calendário oficial da OAB atualizado.');
      setCForm(EMPTY_CALENDAR);
    } catch {
      showToast('err', 'Erro ao salvar edição no calendário.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[#0B1B3A] text-white rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#EAB308]">
            Painel Administrativo Master
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold mt-1">
            Gestão TREINO DA OAB
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            Controle completo de usuários, assinaturas, banco de questões, simulados, notícias jurídicas e calendário oficial.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void refreshAdminData()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            Sincronizar
          </button>
          <button
            type="button"
            onClick={onOpenResetModal}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#EAB308]" />
            Redefinir Senha
          </button>
          <button
            type="button"
            onClick={onLockPanel}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors cursor-pointer"
            title="Bloquear Painel Administrativo"
          >
            <Lock className="w-3.5 h-3.5" />
            Bloquear
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSeedCatalog()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#EAB308] hover:bg-[#FACC15] text-xs font-semibold text-[#0B1B3A] transition-colors cursor-pointer disabled:opacity-50"
          >
            <Database className="w-3.5 h-3.5" />
            Publicar catálogo inicial
          </button>
        </div>
      </div>

      {/* Feedback Notice */}
      {notice && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm flex items-center justify-between gap-4 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Horizontal Admin Sub-navigation */}
      <div className="bg-white rounded-xl border border-slate-200 p-2 overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {ADMIN_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setConfirmDeleteId(null);
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0B1B3A] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#0B1B3A]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: VISÃO GERAL */}
      {activeTab === 'visao_geral' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <p className="text-xs font-medium text-slate-500">Usuários cadastrados</p>
              <p className="text-2xl font-bold text-[#0B1B3A] mt-1 tabular-nums">{kpis.totalUsers}</p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {kpis.activeUsers} ativos · {kpis.freeUsers} gratuitos
              </p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <p className="text-xs font-medium text-slate-500">Assinantes Premium</p>
              <p className="text-2xl font-bold text-[#0B1B3A] mt-1 tabular-nums">{kpis.premiumUsers}</p>
              <p className="text-xs text-emerald-700 font-medium mt-1">Plano R$ 9,90/mês</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <p className="text-xs font-medium text-slate-500">Receita Mensal (MRR)</p>
              <p className="text-2xl font-bold text-[#0B1B3A] mt-1 tabular-nums">
                R$ {kpis.mrr.toFixed(2).replace('.', ',')}
              </p>
              <p className="text-xs text-slate-500 mt-1">Estimativa recorrente ativa</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <p className="text-xs font-medium text-slate-500">Acervo Educacional</p>
              <p className="text-2xl font-bold text-[#0B1B3A] mt-1 tabular-nums">{kpis.questionsCount} questões</p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {kpis.mocksCount} simulados · {kpis.examsCount} provas · {kpis.updatesCount} notícias
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <h2 className="text-base font-semibold text-[#0B1B3A]">Distribuição do Banco por Disciplina</h2>
            <p className="text-xs text-slate-500 mt-0.5">Top 10 disciplinas com maior volume de questões publicadas</p>
            <div className="h-72 mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={disciplineDistribution} margin={{ top: 10, right: 16, left: -12, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} angle={-18} textAnchor="end" height={54} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="total" name="Questões" fill="#0B1B3A" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USUÁRIOS */}
      {activeTab === 'usuarios' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#0B1B3A]">Gestão de Usuários e Permissões</h2>
              <p className="text-xs text-slate-500">Conceda ou revogue acesso Premium e gerencie bloqueios de conta.</p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Buscar por nome ou e-mail..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 focus:outline-none focus:border-[#0B1B3A]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-semibold">Estudante</th>
                  <th className="py-2.5 px-3 font-semibold">Plano</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Desempenho</th>
                  <th className="py-2.5 pl-3 font-semibold text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const pct = u.totalAnswered > 0 ? Math.round((u.totalCorrect / u.totalAnswered) * 100) : 0;
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50">
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-[#0B1B3A]">{u.displayName}</p>
                        <p className="text-xs text-slate-500">{u.email}</p>
                      </td>
                      <td className="py-3 px-3 text-xs font-semibold">
                        {u.role === 'admin' ? (
                          <span className="text-[#B45309]">Admin Master</span>
                        ) : u.plan === 'premium' ? (
                          <span className="text-emerald-700">Premium</span>
                        ) : (
                          <span className="text-slate-600">Gratuito</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs">
                        {u.blocked ? (
                          <span className="text-red-700 font-semibold">Bloqueado</span>
                        ) : (
                          <span className="text-slate-600">{u.subscriptionStatus}</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs tabular-nums text-slate-600">
                        {u.totalAnswered} q · {pct}%
                      </td>
                      <td className="py-3 pl-3 text-right">
                        {u.role !== 'admin' && (
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {u.plan !== 'premium' ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleUserAction(
                                    u,
                                    {
                                      plan: 'premium',
                                      subscriptionStatus: 'active',
                                      subscriptionEndsAt: new Date(
                                        Date.now() + 30 * 24 * 60 * 60 * 1000,
                                      ).toISOString(),
                                    },
                                    `Acesso Premium (30 dias) concedido para ${u.email}.`,
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-md bg-[#0B1B3A] text-white text-xs font-medium hover:bg-[#132952] cursor-pointer"
                              >
                                Liberar Premium
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleUserAction(
                                    u,
                                    { plan: 'free', subscriptionStatus: 'expired' },
                                    `Plano de ${u.email} alterado para Gratuito.`,
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-md border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-100 cursor-pointer"
                              >
                                Revogar Premium
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleUserAction(
                                  u,
                                  { blocked: !u.blocked },
                                  u.blocked ? `Conta ${u.email} desbloqueada.` : `Conta ${u.email} bloqueada.`,
                                )
                              }
                              className={`px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                                u.blocked
                                  ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                                  : 'bg-red-50 text-red-700 hover:bg-red-100'
                              }`}
                            >
                              {u.blocked ? 'Desbloquear' : 'Bloquear'}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-sm text-slate-500">
                      Nenhum usuário encontrado para o filtro informado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: QUESTÕES */}
      {activeTab === 'questoes' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#0B1B3A]">Gerenciador de Banco de Questões</h2>
                <p className="text-xs text-slate-500">
                  Importe PDFs de provas gratuitamente no navegador (sem API de IA), crie simulados e provas comentadas, cadastre manualmente ou use JSON.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPdfImport((v) => !v);
                    setShowBulkImport(false);
                    setShowQForm(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#EAB308] text-xs font-bold text-[#0B1B3A] hover:bg-[#FACC15] cursor-pointer shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Importar PDF (Sem API / IA)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowBulkImport((v) => !v);
                    setShowPdfImport(false);
                    setShowQForm(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#0B1B3A] hover:bg-slate-50 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Importar JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQForm(EMPTY_QUESTION);
                    setShowQForm((v) => !v);
                    setShowPdfImport(false);
                    setShowBulkImport(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1B3A] text-xs font-semibold text-white hover:bg-[#132952] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nova Questão
                </button>
              </div>
            </div>

            {showPdfImport && (
              <PdfQuestionImporter
                onClose={() => setShowPdfImport(false)}
                onSuccess={(msg) => showToast('ok', msg)}
                saveQuestionsBatch={saveQuestionsBatch}
                saveMockExam={saveMockExam}
                saveCommentedExam={saveCommentedExam}
              />
            )}

            {showBulkImport && (
              <div className="border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-3">
                <p className="text-xs font-semibold text-[#0B1B3A]">
                  Importação em lote (array JSON com discipline, subject, statement, alternatives, correctOption, explanation, legalBasis, lawArticle)
                </p>
                <textarea
                  rows={6}
                  value={bulkJson}
                  onChange={(e) => setBulkJson(e.target.value)}
                  placeholder='[{"discipline":"Ética Profissional","subject":"Honorários","year":2025,"statement":"...","alternatives":[{"letter":"A","text":"..."},{"letter":"B","text":"..."},{"letter":"C","text":"..."},{"letter":"D","text":"..."}],"correctOption":"A","explanation":"...","legalBasis":"Lei 8.906/94","lawArticle":"Art. 22"}]'
                  className="w-full rounded-lg border border-slate-200 bg-white p-3 text-xs font-mono focus:outline-none focus:border-[#0B1B3A]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBulkImport(false)}
                    className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleBulkImportQuestions()}
                    className="px-4 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] cursor-pointer disabled:opacity-50"
                  >
                    Importar Questões
                  </button>
                </div>
              </div>
            )}

            {showQForm && (
              <form onSubmit={(e) => void handleSaveQuestion(e)} className="border border-slate-200 rounded-lg p-5 bg-slate-50 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Disciplina</label>
                    <select
                      value={qForm.discipline}
                      onChange={(e) => setQForm((p) => ({ ...p, discipline: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      {OAB_DISCIPLINES.map((d) => (
                        <option key={d.name} value={d.name}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Assunto</label>
                    <input
                      type="text"
                      value={qForm.subject}
                      onChange={(e) => setQForm((p) => ({ ...p, subject: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Ano</label>
                      <input
                        type="number"
                        value={qForm.year}
                        onChange={(e) => setQForm((p) => ({ ...p, year: Number(e.target.value) }))}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Dificuldade</label>
                      <select
                        value={qForm.difficulty}
                        onChange={(e) =>
                          setQForm((p) => ({ ...p, difficulty: e.target.value as Question['difficulty'] }))
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                      >
                        <option value="facil">Fácil</option>
                        <option value="media">Média</option>
                        <option value="dificil">Difícil</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Enunciado da Questão</label>
                  <textarea
                    rows={3}
                    value={qForm.statement}
                    onChange={(e) => setQForm((p) => ({ ...p, statement: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {qForm.alternatives.map((alt, idx) => (
                    <div key={alt.letter}>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Alternativa {alt.letter}
                      </label>
                      <input
                        type="text"
                        value={alt.text}
                        onChange={(e) => {
                          const next = [...qForm.alternatives];
                          next[idx] = { ...alt, text: e.target.value };
                          setQForm((p) => ({ ...p, alternatives: next }));
                        }}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                        required
                      />
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Gabarito</label>
                    <select
                      value={qForm.correctOption}
                      onChange={(e) =>
                        setQForm((p) => ({ ...p, correctOption: e.target.value as 'A' | 'B' | 'C' | 'D' }))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      <option value="A">Alternativa A</option>
                      <option value="B">Alternativa B</option>
                      <option value="C">Alternativa C</option>
                      <option value="D">Alternativa D</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Artigo de Lei</label>
                    <input
                      type="text"
                      value={qForm.lawArticle}
                      onChange={(e) => setQForm((p) => ({ ...p, lawArticle: e.target.value }))}
                      placeholder="Ex.: Art. 7º, II, Lei nº 8.906/1994"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Fundamentação Jurídica</label>
                    <input
                      type="text"
                      value={qForm.legalBasis}
                      onChange={(e) => setQForm((p) => ({ ...p, legalBasis: e.target.value }))}
                      placeholder="Ex.: Estatuto da Advocacia e da OAB"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Comentário Explicativo</label>
                    <textarea
                      rows={3}
                      value={qForm.explanation}
                      onChange={(e) => setQForm((p) => ({ ...p, explanation: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Dica de Memorização / Jurisprudência
                    </label>
                    <textarea
                      rows={3}
                      value={qForm.memoryTip || ''}
                      onChange={(e) => setQForm((p) => ({ ...p, memoryTip: e.target.value }))}
                      className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200">
                  <div className="flex items-center gap-4 text-xs font-medium text-slate-700">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={qForm.isFree}
                        onChange={(e) => setQForm((p) => ({ ...p, isFree: e.target.checked }))}
                      />
                      Liberada no Plano Gratuito
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={qForm.published}
                        onChange={(e) => setQForm((p) => ({ ...p, published: e.target.checked }))}
                      />
                      Publicada
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowQForm(false)}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] cursor-pointer disabled:opacity-50"
                    >
                      Salvar Questão
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={qSearch}
                  onChange={(e) => setQSearch(e.target.value)}
                  placeholder="Filtrar questões..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <p className="text-xs font-mono text-slate-600 tabular-nums">
                Exibindo <strong className="text-[#0B1B3A]">{filteredQuestions.length}</strong> de{' '}
                <strong className="text-[#0B1B3A]">{questions.length}</strong> questões ({publishedQuestionsCount}{' '}
                publicadas)
              </p>
            </div>

            <div className="divide-y divide-slate-100">
              {filteredQuestions.map((q) => (
                <div key={q.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-[#0B1B3A]">{q.discipline}</span>
                      <span>·</span>
                      <span>{q.subject}</span>
                      <span>·</span>
                      <span className="tabular-nums">{q.year}</span>
                      <span>·</span>
                      <span className={q.isFree ? 'text-emerald-700 font-medium' : 'text-[#B45309] font-medium'}>
                        {q.isFree ? 'Gratuita' : 'Premium'}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700 truncate mt-1">{q.statement}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setQForm({ ...q });
                        setShowQForm(true);
                        setShowBulkImport(false);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar
                    </button>
                    {confirmDeleteId === q.id ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          await deleteQuestion(q.id);
                          setConfirmDeleteId(null);
                          setBusy(false);
                          showToast('ok', 'Questão removida do banco.');
                        }}
                        className="px-2.5 py-1.5 rounded-md bg-red-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        Confirmar exclusão
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(q.id)}
                        className="p-1.5 rounded-md text-red-600 hover:bg-red-50 cursor-pointer"
                        aria-label="Excluir questão"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SIMULADOS */}
      {activeTab === 'simulados' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#0B1B3A]">Gerenciador de Simulados</h2>
              <p className="text-xs text-slate-500">
                Importe e extraia simulados completos diretamente de PDFs (sem API de IA) ou monte simulados oficiais, inéditos e temáticos.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowMockPdfImport((v) => !v);
                  setShowMForm(false);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#EAB308] text-xs font-bold text-[#0B1B3A] hover:bg-[#FACC15] cursor-pointer shadow-xs"
              >
                <Upload className="w-3.5 h-3.5" />
                Importar PDF de Simulado
              </button>
              <button
                type="button"
                onClick={() => {
                  setMForm(EMPTY_MOCK);
                  setShowMForm((v) => !v);
                  setShowMockPdfImport(false);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Novo Simulado
              </button>
            </div>
          </div>

          {showMockPdfImport && (
            <PdfQuestionImporter
              mode="simulado"
              onClose={() => setShowMockPdfImport(false)}
              onSuccess={(msg) => showToast('ok', msg)}
              saveQuestionsBatch={saveQuestionsBatch}
              saveMockExam={saveMockExam}
              saveCommentedExam={saveCommentedExam}
            />
          )}

          {showMForm && (
            <form onSubmit={(e) => void handleSaveMock(e)} className="border border-slate-200 rounded-lg p-5 bg-slate-50 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Título do Simulado</label>
                  <input
                    type="text"
                    value={mForm.title}
                    onChange={(e) => setMForm((p) => ({ ...p, title: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Categoria</label>
                  <select
                    value={mForm.category}
                    onChange={(e) => setMForm((p) => ({ ...p, category: e.target.value as MockExam['category'] }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="official">Prova Oficial Anterior</option>
                    <option value="inedito">Simulado Inédito</option>
                    <option value="etica">Especial Ética Profissional</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Edição</label>
                  <input
                    type="text"
                    value={mForm.examEdition || ''}
                    onChange={(e) => setMForm((p) => ({ ...p, examEdition: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ano</label>
                  <input
                    type="number"
                    value={mForm.year || 2025}
                    onChange={(e) => setMForm((p) => ({ ...p, year: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Duração (minutos)</label>
                  <input
                    type="number"
                    min={10}
                    max={300}
                    value={mForm.durationMinutes}
                    onChange={(e) => setMForm((p) => ({ ...p, durationMinutes: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-700 mb-2">
                  Questões vinculadas ({mForm.questionIds.length} selecionadas)
                </p>
                <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-lg bg-white divide-y divide-slate-100">
                  {questions.map((q) => {
                    const checked = mForm.questionIds.includes(q.id);
                    return (
                      <label key={q.id} className="flex items-start gap-2.5 p-2.5 text-xs cursor-pointer hover:bg-slate-50">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setMForm((p) => ({
                              ...p,
                              questionIds: checked
                                ? p.questionIds.filter((id) => id !== q.id)
                                : [...p.questionIds, q.id],
                            }))
                          }
                          className="mt-0.5"
                        />
                        <span className="text-slate-700">
                          <strong>{q.discipline}</strong> — {q.subject}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                <div className="flex items-center gap-4 text-xs font-medium text-slate-700">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mForm.isFree}
                      onChange={(e) => setMForm((p) => ({ ...p, isFree: e.target.checked }))}
                    />
                    Disponível no Gratuito
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mForm.published}
                      onChange={(e) => setMForm((p) => ({ ...p, published: e.target.checked }))}
                    />
                    Publicado
                  </label>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMForm(false)}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] cursor-pointer"
                  >
                    Salvar Simulado
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-100">
            {mockExams.map((m) => {
              const linkedValid = m.questionIds.filter((id) => validQuestionIds.has(id)).length;
              return (
              <div key={m.id} className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#0B1B3A]">{m.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {linkedValid} questões ativas
                    {linkedValid !== m.questionIds.length ? ` (${m.questionIds.length} vinculadas)` : ''} ·{' '}
                    {m.durationMinutes} min · {m.isFree ? 'Gratuito' : 'Premium'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMForm({ ...m });
                      setShowMForm(true);
                      setShowMockPdfImport(false);
                    }}
                    className="px-2.5 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setBusy(true);
                      await deleteMockExam(m.id);
                      setBusy(false);
                      showToast('ok', 'Simulado removido.');
                    }}
                    className="p-1.5 rounded-md text-red-600 hover:bg-red-50 cursor-pointer"
                    aria-label="Excluir simulado"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: PROVAS COMENTADAS */}
      {activeTab === 'provas' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#0B1B3A]">Provas Anteriores Comentadas</h2>
              <p className="text-xs text-slate-500">Cadastre cadernos oficiais com atribuição de fonte e comentários autorais.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEForm(EMPTY_EXAM);
                setShowEForm((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Nova Prova Comentada
            </button>
          </div>

          {showEForm && (
            <form onSubmit={(e) => void handleSaveExam(e)} className="border border-slate-200 rounded-lg p-5 bg-slate-50 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Título</label>
                  <input
                    type="text"
                    value={eForm.title}
                    onChange={(e) => setEForm((p) => ({ ...p, title: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Edição</label>
                  <input
                    type="text"
                    value={eForm.examEdition}
                    onChange={(e) => setEForm((p) => ({ ...p, examEdition: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Ano</label>
                  <input
                    type="number"
                    value={eForm.year}
                    onChange={(e) => setEForm((p) => ({ ...p, year: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo de Caderno</label>
                  <input
                    type="text"
                    value={eForm.examType}
                    onChange={(e) => setEForm((p) => ({ ...p, examType: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">URL Oficial (https://)</label>
                  <input
                    type="url"
                    value={eForm.pdfUrl || ''}
                    onChange={(e) => setEForm((p) => ({ ...p, pdfUrl: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Atribuição de Fonte</label>
                  <input
                    type="text"
                    value={eForm.sourceAttribution}
                    onChange={(e) => setEForm((p) => ({ ...p, sourceAttribution: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nota de Direitos Autorais</label>
                  <input
                    type="text"
                    value={eForm.licenseNote || ''}
                    onChange={(e) => setEForm((p) => ({ ...p, licenseNote: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Análise & Notas do Gabarito Comentado (Markdown)
                </label>
                <textarea
                  rows={4}
                  value={eForm.gabaritoNotes || ''}
                  onChange={(e) => setEForm((p) => ({ ...p, gabaritoNotes: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm"
                />
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={eForm.published}
                    onChange={(e) => setEForm((p) => ({ ...p, published: e.target.checked }))}
                  />
                  Publicada para assinantes Premium
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowEForm(false)}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] cursor-pointer"
                  >
                    Salvar Prova
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-100">
            {commentedExams.map((ex) => (
              <div key={ex.id} className="py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#0B1B3A]">{ex.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {ex.examEdition} ({ex.year}) · {ex.sourceAttribution}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEForm({ ...ex });
                      setShowEForm(true);
                    }}
                    className="px-2.5 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setBusy(true);
                      await deleteCommentedExam(ex.id);
                      setBusy(false);
                      showToast('ok', 'Prova comentada excluída.');
                    }}
                    className="p-1.5 rounded-md text-red-600 hover:bg-red-50 cursor-pointer"
                    aria-label="Excluir prova"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: NOTÍCIAS & CONTEÚDO (EDITOR AVANÇADO) */}
      {activeTab === 'conteudo' && (
        <div className="space-y-6">
          <form onSubmit={(e) => void handleSaveLegalUpdate(e)} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#0B1B3A]">
                  Editor Editorial — Atualizações Jurídicas & Artigos
                </h2>
                <p className="text-xs text-slate-500">
                  Redija em Markdown ou HTML estruturado e visualize com renderização segura antes de publicar.
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                <button
                  type="button"
                  onClick={() => setEditorMode('visual')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    editorMode === 'visual' ? 'bg-[#0B1B3A] text-white' : 'text-slate-600'
                  }`}
                >
                  Editor Visual
                </button>
                <button
                  type="button"
                  onClick={() => setEditorMode('html')}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    editorMode === 'html' ? 'bg-[#0B1B3A] text-white' : 'text-slate-600'
                  }`}
                >
                  <FileCode className="w-3.5 h-3.5" />
                  HTML
                </button>
                <button
                  type="button"
                  onClick={() => setEditorMode('preview')}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                    editorMode === 'preview' ? 'bg-[#0B1B3A] text-white' : 'text-slate-600'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  Pré-visualizar
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Título da Publicação</label>
                <input
                  type="text"
                  value={uForm.title}
                  onChange={(e) => setUForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Ex.: Nova Súmula do STJ impacta cobrança de Processo Civil na OAB"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Categoria</label>
                <select
                  value={uForm.category}
                  onChange={(e) => setUForm((p) => ({ ...p, category: e.target.value as LegalUpdateCategory }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="legislacao">Mudanças na Legislação</option>
                  <option value="jurisprudencia">Jurisprudência (STF / STJ / TST)</option>
                  <option value="polemicos">Casos Polêmicos</option>
                  <option value="artigos">Artigos Jurídicos</option>
                  <option value="estatuto_oab">Estatuto da OAB & Ética</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status Normativo</label>
                <select
                  value={uForm.legalStatus}
                  onChange={(e) =>
                    setUForm((p) => ({ ...p, legalStatus: e.target.value as LegalUpdate['legalStatus'] }))
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="vigente">Vigente</option>
                  <option value="provisoria">Decisão Provisória</option>
                  <option value="superada">Entendimento Superado</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Fonte Oficial</label>
                <input
                  type="text"
                  value={uForm.officialSource}
                  onChange={(e) => setUForm((p) => ({ ...p, officialSource: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Base Legal / Julgado</label>
                <input
                  type="text"
                  value={uForm.legalBasis || ''}
                  onChange={(e) => setUForm((p) => ({ ...p, legalBasis: e.target.value }))}
                  placeholder="Ex.: Lei nº 14.365/2022 · Tema 1199/STF"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Resumo Executivo</label>
              <input
                type="text"
                value={uForm.summary}
                onChange={(e) => setUForm((p) => ({ ...p, summary: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                required
              />
            </div>

            {editorMode !== 'preview' ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => insertSnippet(editorMode === 'html' ? '<h2>Seção Principal</h2>' : '## Seção Principal')}
                    className="px-2.5 py-1 rounded border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Título H2
                  </button>
                  <button
                    type="button"
                    onClick={() => insertSnippet(editorMode === 'html' ? '<h3>Subtópico</h3>' : '### Subtópico')}
                    className="px-2.5 py-1 rounded border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Subtítulo
                  </button>
                  <button
                    type="button"
                    onClick={() => insertSnippet(editorMode === 'html' ? '<strong>Destaque normativo</strong>' : '**Destaque normativo**')}
                    className="px-2.5 py-1 rounded border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Negrito
                  </button>
                  <button
                    type="button"
                    onClick={() => insertSnippet(editorMode === 'html' ? '<ul><li>Ponto cobrado pela FGV</li></ul>' : '- Ponto cobrado pela FGV')}
                    className="px-2.5 py-1 rounded border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Lista
                  </button>
                  <button
                    type="button"
                    onClick={() => insertSnippet('> Art. 7º do Estatuto da OAB: São direitos do advogado...')}
                    className="px-2.5 py-1 rounded border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Citação Legal
                  </button>
                </div>
                <textarea
                  rows={8}
                  value={uForm.contentBody}
                  onChange={(e) => setUForm((p) => ({ ...p, contentBody: e.target.value }))}
                  placeholder={
                    editorMode === 'html'
                      ? '<h2>Impacto na Prova da OAB</h2>\n<p>Escreva o conteúdo estruturado aqui...</p>'
                      : '## Impacto na Prova da OAB\n\nEscreva a análise jurídica e destaque artigos de lei...'
                  }
                  className={`w-full rounded-lg border border-slate-200 p-3 text-sm ${
                    editorMode === 'html' ? 'font-mono text-xs bg-slate-950 text-slate-100' : 'bg-white'
                  }`}
                  required
                />
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 space-y-2">
                <p className="text-xs font-semibold text-slate-500 uppercase">Pré-visualização segura</p>
                <h3 className="font-editorial text-xl font-semibold text-[#0B1B3A]">
                  {uForm.title || 'Título da publicação'}
                </h3>
                <SafeRichText content={uForm.contentBody || 'Nenhum conteúdo redigido ainda.'} />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
              <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-700">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uForm.isFree}
                    onChange={(e) => setUForm((p) => ({ ...p, isFree: e.target.checked }))}
                  />
                  Aberto no Plano Gratuito
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(uForm.isImportant)}
                    onChange={(e) => setUForm((p) => ({ ...p, isImportant: e.target.checked }))}
                  />
                  Destacar como relevante OAB
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uForm.published}
                    onChange={(e) => setUForm((p) => ({ ...p, published: e.target.checked }))}
                  />
                  Publicar imediatamente
                </label>
              </div>
              <div className="flex gap-2">
                {uForm.id && (
                  <button
                    type="button"
                    onClick={() => setUForm(EMPTY_UPDATE)}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Novo artigo
                  </button>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#EAB308] text-[#0B1B3A] text-xs font-bold hover:bg-[#FACC15] cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  PUBLICAR
                </button>
              </div>
            </div>
          </form>

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <h3 className="text-sm font-semibold text-[#0B1B3A]">Publicações cadastradas ({legalUpdates.length})</h3>
            <div className="divide-y divide-slate-100">
              {legalUpdates.map((u) => (
                <div key={u.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0B1B3A] truncate">{u.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {u.category} · {u.legalStatus} · {u.isFree ? 'Aberto' : 'Premium'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setUForm({ ...u });
                        setEditorMode('visual');
                      }}
                      className="px-2.5 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setBusy(true);
                        await deleteLegalUpdate(u.id);
                        setBusy(false);
                        showToast('ok', 'Publicação removida.');
                      }}
                      className="p-1.5 rounded-md text-red-600 hover:bg-red-50 cursor-pointer"
                      aria-label="Excluir notícia"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: CALENDÁRIO OAB */}
      {activeTab === 'calendario' && (
        <div className="space-y-6">
          {/* Smart Text Calendar Importer */}
          <CalendarTextImporter
            saveCalendarEdition={saveCalendarEdition}
            onSuccess={(msg) => showToast('ok', msg)}
            onError={(msg) => showToast('err', msg)}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={(e) => void handleSaveCalendar(e)} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#0B1B3A]">Editar / Cadastrar Exame Manualmente</h2>
                {cForm.id && (
                  <button
                    type="button"
                    onClick={() => setCForm(EMPTY_CALENDAR)}
                    className="text-xs font-semibold text-slate-500 hover:text-[#0B1B3A] cursor-pointer"
                  >
                    Nova edição
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nome da Edição</label>
                  <input
                    type="text"
                    value={cForm.editionName}
                    onChange={(e) => setCForm((p) => ({ ...p, editionName: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nº Exame</label>
                  <input
                    type="number"
                    value={cForm.editionNumber}
                    onChange={(e) => setCForm((p) => ({ ...p, editionNumber: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm tabular-nums"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Data 1ª Fase (Objetiva)</label>
                  <input
                    type="date"
                    value={cForm.firstPhaseDate}
                    onChange={(e) => setCForm((p) => ({ ...p, firstPhaseDate: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Data 2ª Fase (Prática)</label>
                  <input
                    type="date"
                    value={cForm.secondPhaseDate || ''}
                    onChange={(e) => setCForm((p) => ({ ...p, secondPhaseDate: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Publicação do Edital</label>
                  <input
                    type="date"
                    value={cForm.editalDate || ''}
                    onChange={(e) => setCForm((p) => ({ ...p, editalDate: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Observação Inscrições</label>
                  <input
                    type="text"
                    value={cForm.registrationNote || ''}
                    onChange={(e) => setCForm((p) => ({ ...p, registrationNote: e.target.value }))}
                    placeholder="Ex.: Encerradas, Abertas, Previstas"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Início Inscrições</label>
                  <input
                    type="date"
                    value={cForm.registrationStart || ''}
                    onChange={(e) => setCForm((p) => ({ ...p, registrationStart: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Fim Inscrições</label>
                  <input
                    type="date"
                    value={cForm.registrationEnd || ''}
                    onChange={(e) => setCForm((p) => ({ ...p, registrationEnd: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Reaproveitamento da 1ª Fase</label>
                <input
                  type="text"
                  value={cForm.reaproveitamentoNotes || ''}
                  onChange={(e) => setCForm((p) => ({ ...p, reaproveitamentoNotes: e.target.value }))}
                  placeholder="Ex.: Reaproveitamento da 1ª fase do 47º: edital 22/03/2027, inscrições 30/03 a 06/04/2027"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status da Edição</label>
                  <input
                    type="text"
                    value={cForm.statusNote || ''}
                    onChange={(e) => setCForm((p) => ({ ...p, statusNote: e.target.value }))}
                    placeholder="Ex.: Edital já publicado / Previsto"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Fonte Oficial (https://)</label>
                  <input
                    type="url"
                    value={cForm.officialSourceUrl}
                    onChange={(e) => setCForm((p) => ({ ...p, officialSourceUrl: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    required
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cForm.isFeatured}
                  onChange={(e) => setCForm((p) => ({ ...p, isFeatured: e.target.checked }))}
                />
                Definir como próxima prova em destaque (contagem regressiva)
              </label>
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2.5 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] cursor-pointer"
                >
                  Salvar Edição no Calendário
                </button>
              </div>
            </form>

            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
              <h2 className="text-base font-semibold text-[#0B1B3A]">
                Edições Publicadas no Front-end ({calendarEditions.length})
              </h2>
              <div className="divide-y divide-slate-100">
                {calendarEditions.map((ed) => (
                  <div key={ed.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-sm font-semibold text-[#0B1B3A]">
                        {ed.editionName}{' '}
                        {ed.isFeatured && <span className="text-xs text-[#B45309]">· Destaque</span>}
                      </p>
                      <p className="text-xs text-slate-600 tabular-nums">
                        1ª Fase: <strong>{formatBrDate(ed.firstPhaseDate)}</strong>
                        {ed.secondPhaseDate && (
                          <>
                            {' · '}2ª Fase: <strong>{formatBrDate(ed.secondPhaseDate)}</strong>
                          </>
                        )}
                      </p>
                      {ed.reaproveitamentoNotes && (
                        <p className="text-[11px] text-slate-500 truncate">{ed.reaproveitamentoNotes}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setCForm({ ...ed })}
                        className="px-2.5 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          await deleteCalendarEdition(ed.id);
                          setBusy(false);
                          showToast('ok', `${ed.editionName} removida do Firestore.`);
                        }}
                        className="p-1.5 rounded-md text-red-600 hover:bg-red-50 cursor-pointer"
                        aria-label="Excluir edição do calendário"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 8: ASSINATURAS */}
      {activeTab === 'assinaturas' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#0B1B3A]">Assinaturas & Pagamentos Mercado Pago</h2>
              <p className="text-xs text-slate-500">Controle de assinaturas ativas, canceladas e expiradas.</p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
              {(['all', 'active', 'canceled', 'expired'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSubFilter(st)}
                  className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                    subFilter === st ? 'bg-[#0B1B3A] text-white' : 'text-slate-600'
                  }`}
                >
                  {st === 'all' ? 'Todas' : st === 'active' ? 'Ativas' : st === 'canceled' ? 'Canceladas' : 'Expiradas'}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-semibold">Assinante</th>
                  <th className="py-2.5 px-3 font-semibold">Gateway</th>
                  <th className="py-2.5 px-3 font-semibold">Valor</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 pl-3 font-semibold">Vigência até</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSubs.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-[#0B1B3A]">{s.userEmail}</p>
                      {s.paymentId && <p className="text-xs text-slate-500 font-mono">{s.paymentId}</p>}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">{s.provider}</td>
                    <td className="py-3 px-3 text-xs font-semibold tabular-nums">
                      R$ {Number(s.amountBRL || 0).toFixed(2).replace('.', ',')}
                    </td>
                    <td className="py-3 px-3 text-xs font-semibold">
                      <span
                        className={
                          s.status === 'active'
                            ? 'text-emerald-700'
                            : s.status === 'canceled'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                        }
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-xs text-slate-600 tabular-nums">
                      {s.endsAt ? s.endsAt.slice(0, 10) : '—'}
                    </td>
                  </tr>
                ))}
                {filteredSubs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-sm text-slate-500">
                      Nenhuma assinatura registrada neste filtro.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 9: AUDITORIA */}
      {activeTab === 'auditoria' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#0B1B3A]">Logs de Auditoria Administrativa</h2>
            <p className="text-xs text-slate-500">Histórico imutável das alterações de conteúdo e acessos realizadas por administradores.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-4 font-semibold">Ação</th>
                  <th className="py-2.5 px-3 font-semibold">Entidade</th>
                  <th className="py-2.5 px-3 font-semibold">Administrador</th>
                  <th className="py-2.5 pl-3 font-semibold">Detalhes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-4 font-mono font-semibold text-[#0B1B3A]">{log.action}</td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {log.entityType} / <span className="font-mono">{log.entityId}</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{log.actorEmail}</td>
                    <td className="py-2.5 pl-3 text-slate-700">{log.details}</td>
                  </tr>
                ))}
                {auditLogs.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-sm text-slate-500">
                      Nenhum registro de auditoria ainda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminPanel: React.FC = () => {
  return (
    <AdminPasswordGate>
      {({ onOpenResetModal, onLockPanel }) => (
        <AdminPanelInner
          onOpenResetModal={onOpenResetModal}
          onLockPanel={onLockPanel}
        />
      )}
    </AdminPasswordGate>
  );
};
