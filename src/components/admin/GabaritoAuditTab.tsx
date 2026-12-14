import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { MockExam, Question } from '../../types/oab';
import { OAB_DISCIPLINES } from '../../data/oabSeedData';
import {
  analyzeIncomingCorrectionMaterial,
  auditQuestionBank,
  buildAuditCsv,
  buildAuditJson,
  buildExternalAiMusePackage,
  triggerFileDownload,
  type IncomingMaterialDiagnostic,
  type PendingAuditChange,
} from '../../utils/gabaritoAudit';
import { extractTextFromPdfFile } from '../../utils/oabPdfParser';
import { authFetch } from '../../lib/firebase';
import { LupaCommentaryCard } from '../student/LupaCommentaryCard';

interface GabaritoAuditTabProps {
  questions: Question[];
  mockExams: MockExam[];
  saveQuestion: (q: Omit<Question, 'createdAt' | 'updatedAt'>) => Promise<void>;
  saveQuestionsBatch: (list: Array<Omit<Question, 'createdAt' | 'updatedAt'>>) => Promise<void>;
  deleteQuestion: (id: string) => Promise<void>;
  deleteQuestionsBatch: (ids: string[]) => Promise<number | void>;
  showToast: (type: 'ok' | 'err', text: string) => void;
}

type StatusFilter = 'all' | 'errors' | 'warnings' | 'unpublished' | 'pending' | 'reviewed';
type ToolMode = 'receive' | 'muse' | 'export';

const PAGE_SIZE = 30;
const MUSE_BATCH_SIZE = 50;
const LETTERS: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];

export const GabaritoAuditTab: React.FC<GabaritoAuditTabProps> = ({
  questions,
  mockExams,
  saveQuestion,
  saveQuestionsBatch,
  deleteQuestion,
  deleteQuestionsBatch,
  showToast,
}) => {
  // Filters
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedMockId, setSelectedMockId] = useState<string>('all');
  const [selectedEdition, setSelectedEdition] = useState<string>('all');
  const [selectedDiscipline, setSelectedDiscipline] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  // Tool Hub state
  const [toolMode, setToolMode] = useState<ToolMode>('receive');
  const [museBatchIndex, setMuseBatchIndex] = useState<number>(0);
  const [copiedMuseBatch, setCopiedMuseBatch] = useState<boolean>(false);

  // Receive / Analyze Correction Material (CSV, JSON, IA Muse reply, Repeated PDF/Text, LUPA, Gabarito)
  const [incomingText, setIncomingText] = useState<string>('');
  const [incomingFileName, setIncomingFileName] = useState<string>('');
  const [readingFile, setReadingFile] = useState<boolean>(false);
  const [diagnostic, setDiagnostic] = useState<IncomingMaterialDiagnostic | null>(null);
  const [pendingChanges, setPendingChanges] = useState<PendingAuditChange[]>([]);
  const [applyingChanges, setApplyingChanges] = useState<boolean>(false);

  // Internal AI Batch Auditor (Gemini server-side)
  const [aiRunning, setAiRunning] = useState<boolean>(false);
  const [aiProgress, setAiProgress] = useState<{ done: number; total: number; found: number } | null>(null);
  const aiStopRef = useRef<boolean>(false);

  // Inline Editor & Row Busy State
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Omit<Question, 'createdAt' | 'updatedAt'> | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Run instant client-side audit across all ~1,000 questions
  const auditReport = useMemo(() => auditQuestionBank(questions, mockExams), [questions, mockExams]);

  const editions = useMemo(() => {
    const set = new Set<string>();
    questions.forEach((q) => {
      if (q.examNumber?.trim()) set.add(q.examNumber.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [questions]);

  const disciplines = useMemo(() => {
    const set = new Set<string>(OAB_DISCIPLINES.map((d) => d.name));
    questions.forEach((q) => {
      if (q.discipline?.trim()) set.add(q.discipline.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [questions]);

  // Scoped questions respecting exact Simulado order when a Simulado is selected
  const filteredQuestions = useMemo(() => {
    const qById = new Map(questions.map((q) => [q.id, q]));
    let base: Question[];
    if (selectedMockId !== 'all') {
      const mock = mockExams.find((m) => m.id === selectedMockId);
      base = mock
        ? mock.questionIds.map((id) => qById.get(id)).filter((q): q is Question => Boolean(q))
        : [];
    } else {
      base = questions;
    }

    const term = searchTerm.trim().toLowerCase();
    return base.filter((q) => {
      const info = auditReport.byId.get(q.id);
      if (statusFilter === 'errors' && !info?.hasError) return false;
      if (statusFilter === 'warnings' && !info?.hasWarning) return false;
      if (statusFilter === 'unpublished' && q.published) return false;
      if (statusFilter === 'pending' && q.reviewStatus === 'revisada') return false;
      if (statusFilter === 'reviewed' && (q.reviewStatus !== 'revisada' || info?.hasError)) return false;

      if (selectedEdition !== 'all' && (q.examNumber || '').trim() !== selectedEdition) return false;
      if (selectedDiscipline !== 'all' && q.discipline !== selectedDiscipline) return false;

      if (term) {
        const hay = `${q.id} ${q.discipline} ${q.subject} ${q.examNumber || ''} ${q.statement} ${q.lawArticle || ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [
    auditReport.byId,
    mockExams,
    questions,
    searchTerm,
    selectedDiscipline,
    selectedEdition,
    selectedMockId,
    statusFilter,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredQuestions.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleQuestions = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredQuestions.slice(start, start + PAGE_SIZE);
  }, [filteredQuestions, safePage]);

  const scopeLabel = useMemo(() => {
    if (selectedMockId !== 'all') {
      return mockExams.find((m) => m.id === selectedMockId)?.title || 'Simulado selecionado';
    }
    if (selectedEdition !== 'all') return selectedEdition;
    if (selectedDiscipline !== 'all') return selectedDiscipline;
    return 'Banco Completo';
  }, [mockExams, selectedDiscipline, selectedEdition, selectedMockId]);

  const totalMuseBatches = Math.max(1, Math.ceil(filteredQuestions.length / MUSE_BATCH_SIZE));
  const safeMuseBatchIndex = Math.min(museBatchIndex, totalMuseBatches - 1);
  const currentMuseSlice = useMemo(() => {
    const start = safeMuseBatchIndex * MUSE_BATCH_SIZE;
    return filteredQuestions.slice(start, start + MUSE_BATCH_SIZE);
  }, [filteredQuestions, safeMuseBatchIndex]);

  const toSavePayload = (
    q: Question,
    patch: Partial<Omit<Question, 'createdAt' | 'updatedAt'>>,
  ): Omit<Question, 'createdAt' | 'updatedAt'> => ({
    id: q.id,
    discipline: patch.discipline ?? q.discipline,
    subject: patch.subject ?? q.subject,
    subsubject: patch.subsubject ?? q.subsubject ?? '',
    board: patch.board ?? q.board ?? 'FGV',
    examNumber: patch.examNumber ?? q.examNumber ?? '',
    year: patch.year ?? q.year,
    difficulty: patch.difficulty ?? q.difficulty,
    questionType: patch.questionType ?? q.questionType ?? 'Caso Concreto',
    reviewStatus: patch.reviewStatus ?? q.reviewStatus ?? 'revisada',
    isFree: patch.isFree ?? q.isFree,
    isDemo: patch.isDemo ?? Boolean(q.isDemo),
    published: patch.published ?? q.published,
    statement: patch.statement ?? q.statement,
    alternatives: patch.alternatives ?? q.alternatives,
    correctOption: patch.correctOption ?? q.correctOption,
    explanation: patch.explanation ?? q.explanation,
    wrongAlternativesAnalysis: patch.wrongAlternativesAnalysis ?? q.wrongAlternativesAnalysis ?? '',
    legalBasis: patch.legalBasis ?? q.legalBasis,
    lawArticle: patch.lawArticle ?? q.lawArticle,
    jurisprudence: patch.jurisprudence ?? q.jurisprudence ?? '',
    memoryTip: patch.memoryTip ?? q.memoryTip ?? '',
    originReference: patch.originReference ?? q.originReference ?? '',
    version: Number((q.version || 1) + 1),
  });

  // 1-Click Quick Gabarito Change (updates Banco + ALL Simulados simultaneously)
  const handleQuickGabarito = async (q: Question, letter: 'A' | 'B' | 'C' | 'D') => {
    if (q.correctOption === letter) return;
    setBusyId(q.id);
    try {
      await saveQuestion(toSavePayload(q, { correctOption: letter, reviewStatus: 'revisada' }));
      const linked = auditReport.byId.get(q.id)?.mockNames || [];
      showToast(
        'ok',
        `Gabarito atualizado (${q.correctOption} → ${letter}) no Banco${
          linked.length > 0 ? ` e em ${linked.length} simulado(s)` : ''
        }.`,
      );
    } catch {
      showToast('err', 'Não foi possível salvar a alteração de gabarito.');
    } finally {
      setBusyId(null);
    }
  };

  // 1-Click Quick Publish / Unpublish (hides immediately from students in Banco + Simulados)
  const handleTogglePublish = async (q: Question) => {
    setBusyId(q.id);
    try {
      const nextPub = !q.published;
      await saveQuestion(toSavePayload(q, { published: nextPub }));
      showToast(
        'ok',
        nextPub
          ? 'Questão publicada novamente para os alunos.'
          : 'Questão despublicada (oculta dos alunos no Banco e Simulados).',
      );
    } catch {
      showToast('err', 'Falha ao alterar visibilidade da questão.');
    } finally {
      setBusyId(null);
    }
  };

  // 1-Click Mark Reviewed
  const handleToggleReviewed = async (q: Question) => {
    setBusyId(q.id);
    try {
      const nextStatus: Question['reviewStatus'] = q.reviewStatus === 'revisada' ? 'pendente' : 'revisada';
      await saveQuestion(toSavePayload(q, { reviewStatus: nextStatus }));
      showToast('ok', nextStatus === 'revisada' ? 'Questão marcada como revisada.' : 'Questão marcada como pendente de revisão.');
    } catch {
      showToast('err', 'Falha ao atualizar status de revisão.');
    } finally {
      setBusyId(null);
    }
  };

  // Bulk safety switch: Unpublish all currently filtered questions that have error flags
  const handleBulkUnpublishErrors = async () => {
    const targets = filteredQuestions.filter((q) => q.published && auditReport.byId.get(q.id)?.hasError);
    if (targets.length === 0) {
      showToast('ok', 'Nenhuma questão publicada com erro encontrada no filtro atual.');
      return;
    }
    setBulkBusy(true);
    try {
      await saveQuestionsBatch(targets.map((q) => toSavePayload(q, { published: false, reviewStatus: 'pendente' })));
      showToast('ok', `${targets.length} questão(ões) com conflito foram despublicadas (ocultas dos alunos).`);
    } catch {
      showToast('err', 'Falha ao despublicar lote de questões.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkMarkReviewed = async () => {
    const targets = filteredQuestions.filter((q) => q.reviewStatus !== 'revisada');
    if (targets.length === 0) {
      showToast('ok', 'Todas as questões deste filtro já estão marcadas como revisadas.');
      return;
    }
    setBulkBusy(true);
    try {
      await saveQuestionsBatch(targets.map((q) => toSavePayload(q, { reviewStatus: 'revisada' })));
      showToast('ok', `${targets.length} questão(ões) marcadas como revisadas.`);
    } catch {
      showToast('err', 'Falha ao atualizar status em lote.');
    } finally {
      setBulkBusy(false);
    }
  };

  // Exports
  const handleDownloadCsv = () => {
    if (filteredQuestions.length === 0) {
      showToast('err', 'Nenhuma questão no filtro atual para exportar.');
      return;
    }
    const slug = scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'banco';
    const csv = buildAuditCsv(filteredQuestions, auditReport.byId);
    triggerFileDownload(`gabaritos-oab-${slug}.csv`, csv, 'text/csv;charset=utf-8');
    showToast('ok', `Planilha CSV baixada com ${filteredQuestions.length} questões (pronta para Excel e reenvio).`);
  };

  const handleDownloadJson = () => {
    if (filteredQuestions.length === 0) {
      showToast('err', 'Nenhuma questão no filtro atual para exportar.');
      return;
    }
    const slug = scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'banco';
    const json = buildAuditJson(filteredQuestions, auditReport.byId);
    triggerFileDownload(`gabaritos-oab-${slug}.json`, json, 'application/json;charset=utf-8');
    showToast('ok', `Backup JSON baixado com ${filteredQuestions.length} questões (IDs preservados).`);
  };

  const handleDownloadTxtGabarito = () => {
    if (filteredQuestions.length === 0) {
      showToast('err', 'Nenhuma questão no filtro atual para exportar.');
      return;
    }
    const lines = [
      `TREINO DA OAB — GABARITO DE CONFERÊNCIA (${scopeLabel})`,
      `Total: ${filteredQuestions.length} questões`,
      '',
      ...filteredQuestions.map((q, i) => {
        const flags = auditReport.byId.get(q.id)?.flags.map((f) => f.label).join(' | ');
        return `${String(i + 1).padStart(2, '0')}-${q.correctOption} | ${q.discipline} | ${q.id} | ${
          q.published ? 'PUBLICADA' : 'OCULTA'
        }${flags ? ` | ALERTAS: ${flags}` : ''}`;
      }),
    ];
    const slug = scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'banco';
    triggerFileDownload(`gabarito-rapido-${slug}.txt`, lines.join('\n'), 'text/plain;charset=utf-8');
    showToast('ok', 'Gabarito rápido TXT baixado.');
  };

  // IA Muse External Package
  const handleCopyMusePackage = async () => {
    if (currentMuseSlice.length === 0) {
      showToast('err', 'Nenhuma questão neste lote para enviar à IA Muse.');
      return;
    }
    const pkg = buildExternalAiMusePackage(
      currentMuseSlice,
      safeMuseBatchIndex + 1,
      totalMuseBatches,
      scopeLabel,
    );
    try {
      await navigator.clipboard.writeText(pkg);
      setCopiedMuseBatch(true);
      setTimeout(() => setCopiedMuseBatch(false), 3000);
      showToast(
        'ok',
        `Lote ${safeMuseBatchIndex + 1}/${totalMuseBatches} (${currentMuseSlice.length} questões) copiado! Cole na IA Muse e depois cole a resposta JSON aqui.`,
      );
    } catch {
      triggerFileDownload(
        `auditoria-ia-muse-lote-${safeMuseBatchIndex + 1}-de-${totalMuseBatches}.txt`,
        pkg,
        'text/plain;charset=utf-8',
      );
      showToast('ok', 'Arquivo TXT do Lote IA Muse baixado (copie e envie para a IA Muse).');
    }
  };

  const handleDownloadMusePackage = () => {
    if (currentMuseSlice.length === 0) return;
    const pkg = buildExternalAiMusePackage(
      currentMuseSlice,
      safeMuseBatchIndex + 1,
      totalMuseBatches,
      scopeLabel,
    );
    triggerFileDownload(
      `auditoria-ia-muse-lote-${safeMuseBatchIndex + 1}-de-${totalMuseBatches}.txt`,
      pkg,
      'text/plain;charset=utf-8',
    );
    showToast('ok', `Lote ${safeMuseBatchIndex + 1}/${totalMuseBatches} baixado para enviar à IA Muse.`);
  };

  // Internal AI Batch Auditor (Gemini via /api/admin/audit-questions)
  const handleRunInternalAiAudit = async () => {
    if (filteredQuestions.length === 0) {
      showToast('err', 'Nenhuma questão no filtro atual para auditar.');
      return;
    }
    setAiRunning(true);
    aiStopRef.current = false;
    const targetList = filteredQuestions;
    const chunkSize = 15;
    const collectedCorrections: Array<Record<string, unknown>> = [];
    setAiProgress({ done: 0, total: targetList.length, found: 0 });

    try {
      for (let i = 0; i < targetList.length; i += chunkSize) {
        if (aiStopRef.current) break;
        const slice = targetList.slice(i, i + chunkSize);
        const res = await authFetch('/api/admin/audit-questions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            questions: slice.map((q) => ({
              id: q.id,
              discipline: q.discipline,
              correctOption: q.correctOption,
              statement: q.statement,
              alternatives: q.alternatives,
              lawArticle: q.lawArticle,
            })),
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          checked?: number;
          corrections?: Array<Record<string, unknown>>;
        };
        if (!res.ok) {
          showToast('err', data.error || 'Erro ao executar auditoria IA interna.');
          break;
        }
        if (Array.isArray(data.corrections)) {
          collectedCorrections.push(...data.corrections);
        }
        setAiProgress({
          done: Math.min(i + slice.length, targetList.length),
          total: targetList.length,
          found: collectedCorrections.length,
        });
      }

      if (collectedCorrections.length > 0) {
        const diag = analyzeIncomingCorrectionMaterial(
          JSON.stringify(collectedCorrections),
          'auditoria-ia-interna.json',
          questions,
          filteredQuestions,
          mockExams,
        );
        setDiagnostic(diag);
        setPendingChanges(diag.changes);
        setToolMode('receive');
        showToast(
          'ok',
          `Auditoria IA concluída: ${diag.changes.length} divergência(s) encontrada(s)! Revise e confirme abaixo.`,
        );
      } else if (!aiStopRef.current) {
        showToast('ok', `Auditoria IA concluída em ${targetList.length} questões: nenhum gabarito errado encontrado!`);
      }
    } catch {
      showToast('err', 'Falha de conexão ao auditar lote com IA. Use o Pacote IA Muse.');
    } finally {
      setAiRunning(false);
    }
  };

  // Receive file upload (.json, .csv, .txt, .pdf)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setReadingFile(true);
    setIncomingFileName(file.name);
    try {
      let text = '';
      if (file.name.toLowerCase().endsWith('.pdf')) {
        text = await extractTextFromPdfFile(file);
      } else {
        text = await file.text();
      }
      setIncomingText(text);
      const diag = analyzeIncomingCorrectionMaterial(text, file.name, questions, filteredQuestions, mockExams);
      setDiagnostic(diag);
      setPendingChanges(diag.changes);
    } catch {
      showToast('err', 'Não foi possível ler o arquivo enviado. Tente CSV, JSON, TXT ou PDF de texto.');
    } finally {
      setReadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAnalyzePastedText = () => {
    if (!incomingText.trim()) {
      showToast('err', 'Cole o JSON da IA Muse, uma planilha CSV, um gabarito oficial ou o texto da prova repetida.');
      return;
    }
    const diag = analyzeIncomingCorrectionMaterial(
      incomingText,
      incomingFileName || 'colado.txt',
      questions,
      filteredQuestions,
      mockExams,
    );
    setDiagnostic(diag);
    setPendingChanges(diag.changes);
  };

  const handleApplySelectedChanges = async () => {
    const selected = pendingChanges.filter((c) => c.selected);
    if (selected.length === 0) {
      showToast('err', 'Selecione pelo menos 1 correção para aplicar.');
      return;
    }
    setApplyingChanges(true);
    try {
      const toUpdate = selected.filter((c) => c.action === 'update').map((c) => c.updatedPayload);
      const toDeleteIds = selected.filter((c) => c.action === 'delete').map((c) => c.questionId);

      if (toUpdate.length > 0) {
        await saveQuestionsBatch(toUpdate);
      }
      if (toDeleteIds.length > 0) {
        await deleteQuestionsBatch(toDeleteIds);
      }

      const affectedMocks = Array.from(new Set(selected.flatMap((c) => c.affectedMocks)));
      showToast(
        'ok',
        `${toUpdate.length} questão(ões) corrigida(s)${
          toDeleteIds.length > 0 ? ` e ${toDeleteIds.length} removida(s)` : ''
        } com sincronização automática no Banco${
          affectedMocks.length > 0 ? ` e em ${affectedMocks.length} simulado(s)` : ''
        }!`,
      );
      setDiagnostic(null);
      setPendingChanges([]);
      setIncomingText('');
      setIncomingFileName('');
    } catch {
      showToast('err', 'Falha ao salvar correções no Firestore. Tente aplicar em lotes menores.');
    } finally {
      setApplyingChanges(false);
    }
  };

  const openInlineEditor = (q: Question) => {
    if (expandedId === q.id) {
      setExpandedId(null);
      setEditDraft(null);
      return;
    }
    setExpandedId(q.id);
    setEditDraft(toSavePayload(q, {}));
  };

  const handleSaveInlineEditor = async () => {
    if (!editDraft) return;
    setBusyId(editDraft.id);
    try {
      await saveQuestion({ ...editDraft, reviewStatus: 'revisada' });
      const linked = auditReport.byId.get(editDraft.id)?.mockNames || [];
      showToast(
        'ok',
        `Questão salva e sincronizada no Banco${
          linked.length > 0 ? ` + ${linked.length} simulado(s)` : ''
        }.`,
      );
      setExpandedId(null);
      setEditDraft(null);
    } catch {
      showToast('err', 'Não foi possível salvar a edição da questão.');
    } finally {
      setBusyId(null);
    }
  };

  const selectedChangesCount = pendingChanges.filter((c) => c.selected).length;

  return (
    <div className="space-y-6">
      {/* 1. Header & Single-Source-of-Truth Guarantee Banner */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-[#0B1B3A]" />
              <h2 className="text-lg font-bold text-[#0B1B3A]">
                Central de Revisão de Gabaritos &amp; Sincronização Total
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 max-w-3xl leading-relaxed">
              Qualquer gabarito corrigido, questão <strong>despublicada (oculta dos alunos)</strong> ou{' '}
              <strong>removida</strong> aqui atualiza automaticamente o <strong>Banco de Questões</strong>, todos os{' '}
              <strong>Simulados</strong> vinculados, <strong>Provas Comentadas</strong> e <strong>Caderno de Erros</strong>{' '}
              — sem duplicar nada.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={bulkBusy || auditReport.stats.withErrors === 0}
              onClick={handleBulkUnpublishErrors}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer disabled:opacity-40"
              title="Oculta imediatamente dos alunos todas as questões com erro/conflito no filtro atual"
            >
              <EyeOff className="w-3.5 h-3.5" />
              Ocultar com erro ({filteredQuestions.filter((q) => q.published && auditReport.byId.get(q.id)?.hasError).length})
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={handleBulkMarkReviewed}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0B1B3A] hover:bg-slate-50 cursor-pointer disabled:opacity-40"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Marcar filtro revisado
            </button>
          </div>
        </div>

        {/* KPI Audit Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => {
              setStatusFilter('all');
              setPage(1);
            }}
            className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
              statusFilter === 'all'
                ? 'bg-[#0B1B3A] text-white border-[#0B1B3A]'
                : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <div className={`text-[11px] font-semibold uppercase tracking-wide ${statusFilter === 'all' ? 'text-slate-300' : 'text-slate-500'}`}>
              Total no Banco
            </div>
            <div className="text-2xl font-bold tabular-nums mt-1">{auditReport.stats.total}</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter('errors');
              setPage(1);
            }}
            className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
              statusFilter === 'errors'
                ? 'bg-red-600 text-white border-red-600'
                : auditReport.stats.withErrors > 0
                ? 'bg-red-50 border-red-200 hover:bg-red-100/70'
                : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <div className={`text-[11px] font-semibold uppercase tracking-wide flex items-center gap-1 ${statusFilter === 'errors' ? 'text-red-100' : 'text-red-700'}`}>
              <ShieldAlert className="w-3.5 h-3.5" />
              Conflitos / Erros
            </div>
            <div className={`text-2xl font-bold tabular-nums mt-1 ${statusFilter === 'errors' ? 'text-white' : 'text-red-700'}`}>
              {auditReport.stats.withErrors}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter('warnings');
              setPage(1);
            }}
            className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
              statusFilter === 'warnings'
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-amber-50/70 border-amber-200 hover:bg-amber-100/70'
            }`}
          >
            <div className={`text-[11px] font-semibold uppercase tracking-wide ${statusFilter === 'warnings' ? 'text-amber-100' : 'text-amber-800'}`}>
              Alertas / Revisar
            </div>
            <div className={`text-2xl font-bold tabular-nums mt-1 ${statusFilter === 'warnings' ? 'text-white' : 'text-amber-800'}`}>
              {auditReport.stats.withWarnings}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter('unpublished');
              setPage(1);
            }}
            className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
              statusFilter === 'unpublished'
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <div className={`text-[11px] font-semibold uppercase tracking-wide ${statusFilter === 'unpublished' ? 'text-slate-300' : 'text-slate-600'}`}>
              Ocultas (Não Publ.)
            </div>
            <div className={`text-2xl font-bold tabular-nums mt-1 ${statusFilter === 'unpublished' ? 'text-white' : 'text-slate-800'}`}>
              {auditReport.stats.unpublishedCount}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setStatusFilter('reviewed');
              setPage(1);
            }}
            className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
              statusFilter === 'reviewed'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-emerald-50/70 border-emerald-200 hover:bg-emerald-100/70'
            }`}
          >
            <div className={`text-[11px] font-semibold uppercase tracking-wide ${statusFilter === 'reviewed' ? 'text-emerald-100' : 'text-emerald-800'}`}>
              Revisadas OK
            </div>
            <div className={`text-2xl font-bold tabular-nums mt-1 ${statusFilter === 'reviewed' ? 'text-white' : 'text-emerald-800'}`}>
              {auditReport.stats.reviewedCleanCount}
            </div>
          </button>
        </div>
      </div>

      {/* 2. Tool Hub: Receber Material Repetido / Correções | IA Muse & IA Interna | Baixar CSV/JSON */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="flex flex-wrap border-b border-slate-200 bg-slate-50/80">
          <button
            type="button"
            onClick={() => setToolMode('receive')}
            className={`flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              toolMode === 'receive'
                ? 'border-[#0B1B3A] text-[#0B1B3A] bg-white'
                : 'border-transparent text-slate-600 hover:text-[#0B1B3A]'
            }`}
          >
            <Upload className="w-4 h-4" />
            Receber Correções / Questões Repetidas
          </button>
          <button
            type="button"
            onClick={() => setToolMode('muse')}
            className={`flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              toolMode === 'muse'
                ? 'border-[#0B1B3A] text-[#0B1B3A] bg-white'
                : 'border-transparent text-slate-600 hover:text-[#0B1B3A]'
            }`}
          >
            <Bot className="w-4 h-4" />
            Auditoria com IA Muse / IA Interna
          </button>
          <button
            type="button"
            onClick={() => setToolMode('export')}
            className={`flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
              toolMode === 'export'
                ? 'border-[#0B1B3A] text-[#0B1B3A] bg-white'
                : 'border-transparent text-slate-600 hover:text-[#0B1B3A]'
            }`}
          >
            <Download className="w-4 h-4" />
            Baixar p/ Corrigir (CSV / JSON / TXT)
          </button>
        </div>

        <div className="p-5 sm:p-6">
          {/* PANEL A: RECEIVE & DETECT REPEATED QUESTIONS / DIVERGENT GABARITOS */}
          {toolMode === 'receive' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#0B1B3A]">
                    Detector Inteligente de Divergências e Questões Repetidas
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Envie ou cole a <strong>resposta JSON da IA Muse</strong>, a <strong>planilha CSV corrigida</strong>, um{' '}
                    <strong>PDF/texto de prova repetida</strong>, <strong>Gabarito LUPA</strong> ou{' '}
                    <strong>gabarito oficial (1-B 2-C...)</strong>. O sistema reconhece as questões já cadastradas sem duplicar
                    e mostra exatamente quais gabaritos divergem antes de corrigir.
                  </p>
                </div>
                <div className="shrink-0">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,.csv,.txt,.pdf"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={readingFile}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] cursor-pointer disabled:opacity-50"
                  >
                    {readingFile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    Enviar Arquivo (JSON, CSV, PDF ou TXT)
                  </button>
                </div>
              </div>

              {selectedMockId === 'all' && (
                <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <strong>Dica:</strong> Arquivos <strong>JSON</strong>, <strong>CSV</strong> e <strong>PDFs com enunciados repetidos</strong> são reconhecidos automaticamente em todo o banco (mesmo sem filtrar). Já para colar um <strong>Gabarito Rápido (1-B 2-C...)</strong> ou <strong>Gabarito LUPA sem enunciado</strong>, selecione o <strong>Simulado</strong> desejado nos filtros abaixo primeiro.
                </div>
              )}

              <textarea
                rows={5}
                value={incomingText}
                onChange={(e) => setIncomingText(e.target.value)}
                placeholder='Cole aqui o JSON devolvido pela IA Muse, o texto de questões repetidas com gabarito, Gabarito LUPA ou gabarito oficial (ex: 1-B 2-C 3-D)...'
                className="w-full px-3.5 py-2.5 text-xs font-mono rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#0B1B3A]/20"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAnalyzePastedText}
                    disabled={!incomingText.trim()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#EAB308] text-[#0B1B3A] text-xs font-bold hover:bg-[#FACC15] cursor-pointer disabled:opacity-40"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Analisar e Detectar Divergências
                  </button>
                  {(incomingText || diagnostic) && (
                    <button
                      type="button"
                      onClick={() => {
                        setIncomingText('');
                        setIncomingFileName('');
                        setDiagnostic(null);
                        setPendingChanges([]);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Limpar
                    </button>
                  )}
                </div>
                {incomingFileName && (
                  <span className="text-xs text-slate-500">
                    Arquivo carregado: <strong className="text-slate-700">{incomingFileName}</strong>
                  </span>
                )}
              </div>

              {/* DIAGNOSTIC & DIFF PREVIEW CARD */}
              {diagnostic && (
                <div className="mt-4 rounded-xl border-2 border-[#0B1B3A]/20 bg-slate-50 p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-[#0B1B3A] text-white text-[10px] font-bold uppercase">
                          Diagnóstico Automático
                        </span>
                        <span className="text-xs text-slate-600">
                          {diagnostic.matchedExistingCount} reconhecida(s) no banco · {diagnostic.gabaritoDiffCount}{' '}
                          gabarito(s) divergente(s) · {diagnostic.identicalCount} já idêntica(s)
                          {diagnostic.unmatchedCount > 0 ? ` · ${diagnostic.unmatchedCount} não encontrada(s)` : ''}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-[#0B1B3A]">{diagnostic.summaryHeadline}</p>
                      {diagnostic.affectedMockNames.length > 0 && (
                        <p className="text-xs text-slate-600">
                          Simulados que serão atualizados junto:{' '}
                          <strong className="text-[#0B1B3A]">{diagnostic.affectedMockNames.join(', ')}</strong>
                        </p>
                      )}
                    </div>

                    {pendingChanges.length > 0 && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const allSelected = selectedChangesCount === pendingChanges.length;
                            setPendingChanges((prev) => prev.map((c) => ({ ...c, selected: !allSelected })));
                          }}
                          className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          {selectedChangesCount === pendingChanges.length ? 'Desmarcar todas' : 'Marcar todas'}
                        </button>
                        <button
                          type="button"
                          disabled={applyingChanges || selectedChangesCount === 0}
                          onClick={handleApplySelectedChanges}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer disabled:opacity-40"
                        >
                          {applyingChanges ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          Aplicar {selectedChangesCount} Correção(ões) no Banco + Simulados
                        </button>
                      </div>
                    )}
                  </div>

                  {pendingChanges.length > 0 && (
                    <div className="max-h-96 overflow-y-auto divide-y divide-slate-200 bg-white rounded-lg border border-slate-200">
                      {pendingChanges.map((item) => (
                        <label
                          key={item.questionId}
                          className={`flex items-start gap-3 p-3.5 cursor-pointer hover:bg-slate-50 ${
                            item.action === 'delete' ? 'bg-red-50/40' : ''
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={item.selected}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setPendingChanges((prev) =>
                                prev.map((c) => (c.questionId === item.questionId ? { ...c, selected: checked } : c)),
                              );
                            }}
                            className="mt-1 rounded border-slate-300"
                          />
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono text-[11px] text-slate-500">{item.questionId}</span>
                              <span className="font-semibold text-[#0B1B3A]">{item.existing.discipline}</span>
                              {item.existing.examNumber && (
                                <span className="text-slate-500">· {item.existing.examNumber}</span>
                              )}
                              {item.affectedMocks.map((m) => (
                                <span
                                  key={m}
                                  className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 text-[10px] font-semibold"
                                >
                                  {m}
                                </span>
                              ))}
                            </div>
                            <p className="text-xs text-slate-700 line-clamp-2">{item.existing.statement}</p>
                            <div className="flex flex-wrap gap-2">
                              {item.changes.map((diff, idx) => (
                                <div
                                  key={`${diff.field}-${idx}`}
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold ${
                                    diff.field === 'correctOption'
                                      ? 'bg-red-100 text-red-900'
                                      : diff.field === 'delete'
                                      ? 'bg-red-600 text-white'
                                      : 'bg-amber-100 text-amber-900'
                                  }`}
                                >
                                  <span>{diff.label}:</span>
                                  <span className="line-through opacity-70">{diff.before}</span>
                                  <span>→</span>
                                  <span>{diff.after}</span>
                                </div>
                              ))}
                            </div>
                            {item.sourceNote && (
                              <p className="text-[11px] text-slate-500 italic">{item.sourceNote}</p>
                            )}
                          </div>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* PANEL B: IA MUSE SAFE EXTERNAL BATCHES + INTERNAL GEMINI AUDITOR */}
          {toolMode === 'muse' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* External IA Muse Safe Workflow */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-[#0B1B3A] text-[#EAB308] shrink-0">
                    <Bot className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#0B1B3A]">
                      Auditoria Segura com IA Muse (ou Claude / ChatGPT)
                    </h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Por segurança do banco de dados, IAs externas não devem receber login de administrador direto. Em
                      vez disso, geramos aqui <strong>lotes prontos de 50 questões com comando jurídico especialista</strong>:
                      você copia em 1 clique, envia para a IA Muse e cola a resposta JSON na aba anterior para sincronizar
                      tudo no Banco + Simulados automaticamente.
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-lg border border-slate-200 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-700">
                      Escopo: <strong className="text-[#0B1B3A]">{scopeLabel}</strong> ({filteredQuestions.length}{' '}
                      questões)
                    </span>
                    <span className="font-mono text-slate-500">
                      {totalMuseBatches} lote(s) de até {MUSE_BATCH_SIZE}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={safeMuseBatchIndex}
                      onChange={(e) => setMuseBatchIndex(Number(e.target.value))}
                      className="flex-1 min-w-[200px] px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white font-medium text-[#0B1B3A]"
                    >
                      {Array.from({ length: totalMuseBatches }).map((_, idx) => {
                        const start = idx * MUSE_BATCH_SIZE + 1;
                        const end = Math.min((idx + 1) * MUSE_BATCH_SIZE, filteredQuestions.length);
                        return (
                          <option key={idx} value={idx}>
                            Lote {idx + 1} de {totalMuseBatches} — Questões {start} a {end}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleCopyMusePackage}
                      disabled={currentMuseSlice.length === 0}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#0B1B3A] text-white text-xs font-bold hover:bg-[#132952] cursor-pointer disabled:opacity-40"
                    >
                      {copiedMuseBatch ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                      {copiedMuseBatch
                        ? 'Lote Copiado! Cole na IA Muse'
                        : `Copiar Lote ${safeMuseBatchIndex + 1} p/ IA Muse`}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadMusePackage}
                      disabled={currentMuseSlice.length === 0}
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-40"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Baixar TXT
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setToolMode('receive')}
                    className="w-full text-center text-xs font-semibold text-[#0B1B3A] underline underline-offset-2 hover:text-[#132952] cursor-pointer pt-1"
                  >
                    Já recebeu a resposta JSON da IA Muse? Clique aqui para colar e aplicar →
                  </button>
                </div>
              </div>

              {/* Built-in Admin AI Batch Auditor */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 sm:p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-[#EAB308] text-[#0B1B3A] shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#0B1B3A]">
                      Auditoria Automática Interna (IA da Plataforma)
                    </h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      Verifica automaticamente as <strong>{filteredQuestions.length} questões do filtro atual</strong>{' '}
                      em lotes de 15 direto no servidor seguro da plataforma. Quando terminar, nenhuma questão é
                      alterada sem você ver a prévia e confirmar.
                    </p>
                  </div>
                </div>

                {aiProgress && (
                  <div className="bg-white rounded-lg border border-amber-200 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#0B1B3A]">
                      <span>
                        Auditadas: {aiProgress.done} / {aiProgress.total}
                      </span>
                      <span className="text-red-700">{aiProgress.found} divergência(s) encontrada(s)</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full bg-[#0B1B3A] transition-all"
                        style={{
                          width: `${aiProgress.total > 0 ? Math.round((aiProgress.done / aiProgress.total) * 100) : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {!aiRunning ? (
                    <button
                      type="button"
                      onClick={handleRunInternalAiAudit}
                      disabled={filteredQuestions.length === 0}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#EAB308] text-[#0B1B3A] text-xs font-bold hover:bg-[#FACC15] cursor-pointer disabled:opacity-40"
                    >
                      <Sparkles className="w-4 h-4" />
                      Auditar {filteredQuestions.length} Questões Agora com IA Interna
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        aiStopRef.current = true;
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5" />
                      Parar Auditoria
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  Dica: para revisar mais rápido, filtre por um <strong>Simulado (80 questões)</strong> ou por{' '}
                  <strong>Disciplina</strong> antes de iniciar.
                </p>
              </div>
            </div>
          )}

          {/* PANEL C: EXPORT ROUND-TRIP (CSV / JSON / TXT) */}
          {toolMode === 'export' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#0B1B3A]">
                  Baixar para Corrigir no Excel / Editor e Reenviar com Sincronização Automática
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Todos os arquivos preservam o <strong>ID exato de cada questão</strong>. Ao corrigir gabarito,
                  enunciado, comentário, marcar <code className="bg-slate-100 px-1 rounded">publicada = NAO</code> ou{' '}
                  <code className="bg-slate-100 px-1 rounded">remover = SIM</code> e reenviar na aba{' '}
                  <strong>Receber Correções</strong>, o banco e todos os simulados são atualizados de uma vez.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="flex items-center gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left cursor-pointer"
                >
                  <FileSpreadsheet className="w-6 h-6 text-emerald-700 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-[#0B1B3A]">Baixar Planilha CSV (Excel)</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {filteredQuestions.length} questões · colunas de gabarito, alertas, publicada e remover
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="flex items-center gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left cursor-pointer"
                >
                  <Layers className="w-6 h-6 text-blue-700 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-[#0B1B3A]">Baixar JSON Completo</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Ideal para backup, edição técnica ou envio direto para IAs externas
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadTxtGabarito}
                  className="flex items-center gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left cursor-pointer"
                >
                  <FileText className="w-6 h-6 text-amber-700 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-[#0B1B3A]">Baixar Gabarito Rápido (TXT)</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Lista limpa 01-A, 02-C... com alertas para conferência visual rápida
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. Filters Bar + Fast Inline Audit Table */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar por enunciado, ID, assunto ou artigo..."
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200"
            />
          </div>

          <select
            value={selectedMockId}
            onChange={(e) => {
              setSelectedMockId(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 bg-white"
          >
            <option value="all">Todos os Simulados ({mockExams.length})</option>
            {mockExams.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title} ({m.questionIds.length} q.)
              </option>
            ))}
          </select>

          <select
            value={selectedEdition}
            onChange={(e) => {
              setSelectedEdition(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 bg-white"
          >
            <option value="all">Todas as Edições</option>
            {editions.map((ed) => (
              <option key={ed} value={ed}>
                {ed}
              </option>
            ))}
          </select>

          <select
            value={selectedDiscipline}
            onChange={(e) => {
              setSelectedDiscipline(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 bg-white"
          >
            <option value="all">Todas as Disciplinas</option>
            {disciplines.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              Mostrando <strong className="text-[#0B1B3A]">{visibleQuestions.length}</strong> de{' '}
              <strong className="text-[#0B1B3A]">{filteredQuestions.length}</strong> questões ({scopeLabel})
            </span>
            {(statusFilter !== 'all' ||
              selectedMockId !== 'all' ||
              selectedEdition !== 'all' ||
              selectedDiscipline !== 'all' ||
              searchTerm) && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setSelectedMockId('all');
                  setSelectedEdition('all');
                  setSelectedDiscipline('all');
                  setSearchTerm('');
                  setPage(1);
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Limpar filtros
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              aria-label="Página anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono tabular-nums">
              Página <strong>{safePage}</strong> / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              aria-label="Próxima página"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Fast Audit Rows */}
        <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
          {visibleQuestions.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Nenhuma questão encontrada com os filtros selecionados.
            </div>
          ) : (
            visibleQuestions.map((q, idx) => {
              const globalNum = (safePage - 1) * PAGE_SIZE + idx + 1;
              const info = auditReport.byId.get(q.id);
              const isExpanded = expandedId === q.id && editDraft?.id === q.id;
              const isBusy = busyId === q.id;

              return (
                <div
                  key={q.id}
                  className={`p-4 transition-colors ${
                    !q.published
                      ? 'bg-slate-50/90'
                      : info?.hasError
                      ? 'bg-red-50/40'
                      : 'bg-white'
                  }`}
                >
                  <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                    {/* Left metadata + statement */}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="px-2 py-0.5 rounded bg-[#0B1B3A] text-white font-mono text-[11px] font-bold">
                          Q{String(globalNum).padStart(2, '0')}
                        </span>
                        <span className="font-semibold text-[#0B1B3A]">{q.discipline}</span>
                        {q.examNumber && <span className="text-slate-500">· {q.examNumber}</span>}
                        <span className="font-mono text-[10px] text-slate-400">({q.id})</span>

                        {!q.published ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 text-white text-[10px] font-bold uppercase">
                            <EyeOff className="w-3 h-3" />
                            Oculta dos alunos
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-semibold">
                            Publicada
                          </span>
                        )}

                        {info?.mockNames.map((mName) => (
                          <span
                            key={mName}
                            className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-semibold"
                          >
                            {mName}
                          </span>
                        ))}
                      </div>

                      <p className="text-xs sm:text-sm text-slate-700 line-clamp-2 leading-snug">{q.statement}</p>

                      {/* Audit Flags */}
                      {info && info.flags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {info.flags.map((flag, fIdx) => (
                            <span
                              key={`${flag.code}-${fIdx}`}
                              title={flag.detail}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                                flag.severity === 'error'
                                  ? 'bg-red-100 text-red-900 border border-red-200'
                                  : flag.severity === 'warning'
                                  ? 'bg-amber-100 text-amber-900 border border-amber-200'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              {flag.label}
                              {flag.suggestedOption && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleQuickGabarito(q, flag.suggestedOption!)}
                                  className="ml-1 px-1.5 py-0.5 rounded bg-red-700 text-white text-[10px] font-bold hover:bg-red-800 cursor-pointer"
                                >
                                  Corrigir p/ {flag.suggestedOption}
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Right Fast Controls: 1-click A/B/C/D, Publish/Unpublish, Review, Edit, Delete */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden">
                        <span className="px-2 text-[10px] font-bold uppercase text-slate-500 border-r border-slate-200">
                          Gab
                        </span>
                        {LETTERS.map((letter) => {
                          const isCurrent = q.correctOption === letter;
                          return (
                            <button
                              key={letter}
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleQuickGabarito(q, letter)}
                              title={`Definir gabarito como ${letter} no Banco e Simulados`}
                              className={`w-7 h-7 text-xs font-bold transition-colors cursor-pointer ${
                                isCurrent
                                  ? 'bg-[#0B1B3A] text-[#EAB308]'
                                  : 'text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {letter}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTogglePublish(q)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                          q.published
                            ? 'border-slate-200 text-slate-700 hover:bg-slate-100'
                            : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        }`}
                        title={
                          q.published
                            ? 'Despublicar: oculta imediatamente dos alunos no Banco e Simulados'
                            : 'Publicar novamente para os alunos'
                        }
                      >
                        {q.published ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        {q.published ? 'Ocultar' : 'Publicar'}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleReviewed(q)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                          q.reviewStatus === 'revisada'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                        }`}
                        title="Alternar status de revisão"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {q.reviewStatus === 'revisada' ? 'OK' : 'Revisar'}
                      </button>

                      <button
                        type="button"
                        onClick={() => openInlineEditor(q)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0B1B3A] hover:bg-slate-50 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Editar
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>

                      {confirmDeleteId === q.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyId(q.id);
                              try {
                                await deleteQuestion(q.id);
                                setConfirmDeleteId(null);
                                showToast('ok', 'Questão removida do Banco e de todos os Simulados vinculados.');
                              } catch {
                                showToast('err', 'Falha ao remover questão.');
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(q.id)}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Excluir questão do Banco e dos Simulados"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expandable Full Inline Editor */}
                  {isExpanded && editDraft && (
                    <div className="mt-4 pt-4 border-t border-slate-200 space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Disciplina</label>
                          <select
                            value={editDraft.discipline}
                            onChange={(e) => setEditDraft({ ...editDraft, discipline: e.target.value })}
                            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
                          >
                            {disciplines.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Assunto</label>
                          <input
                            type="text"
                            value={editDraft.subject}
                            onChange={(e) => setEditDraft({ ...editDraft, subject: e.target.value })}
                            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Artigo / Súmula
                          </label>
                          <input
                            type="text"
                            value={editDraft.lawArticle}
                            onChange={(e) => setEditDraft({ ...editDraft, lawArticle: e.target.value })}
                            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Enunciado</label>
                        <textarea
                          rows={4}
                          value={editDraft.statement}
                          onChange={(e) => setEditDraft({ ...editDraft, statement: e.target.value })}
                          className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300"
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {editDraft.alternatives.map((alt, aIdx) => (
                          <div
                            key={alt.letter}
                            className={`p-2.5 rounded-lg border ${
                              editDraft.correctOption === alt.letter
                                ? 'border-emerald-400 bg-emerald-50/50'
                                : 'border-slate-200 bg-slate-50/50'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-xs font-bold text-[#0B1B3A]">Alternativa {alt.letter}</span>
                              <button
                                type="button"
                                onClick={() => setEditDraft({ ...editDraft, correctOption: alt.letter })}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                  editDraft.correctOption === alt.letter
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {editDraft.correctOption === alt.letter ? 'Gabarito Correto' : 'Definir como correta'}
                              </button>
                            </div>
                            <textarea
                              rows={2}
                              value={alt.text}
                              onChange={(e) => {
                                const nextAlts = [...editDraft.alternatives];
                                nextAlts[aIdx] = { ...alt, text: e.target.value };
                                setEditDraft({ ...editDraft, alternatives: nextAlts });
                              }}
                              className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 bg-white"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Comentário / Fundamentação (suporta Método LUPA)
                          </label>
                          <textarea
                            rows={6}
                            value={editDraft.explanation}
                            onChange={(e) => setEditDraft({ ...editDraft, explanation: e.target.value })}
                            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300"
                          />
                        </div>
                        <div className="space-y-2">
                          <div className="text-[11px] font-semibold text-slate-600">
                            Prévia como o aluno vê (LUPA / Comentário):
                          </div>
                          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 max-h-48 overflow-y-auto">
                            <LupaCommentaryCard
                              explanation={editDraft.explanation}
                              fallbackLabel="Comentário da questão"
                              compact
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editDraft.published}
                            onChange={(e) => setEditDraft({ ...editDraft, published: e.target.checked })}
                            className="rounded border-slate-300"
                          />
                          Publicada para os alunos (desmarque para ocultar do Banco e Simulados)
                        </label>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setExpandedId(null);
                              setEditDraft(null);
                            }}
                            className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={handleSaveInlineEditor}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-bold hover:bg-[#132952] cursor-pointer disabled:opacity-50"
                          >
                            {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            Salvar no Banco + Simulados
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
