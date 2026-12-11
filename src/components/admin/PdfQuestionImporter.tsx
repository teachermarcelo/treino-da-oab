import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileCheck2,
  FileText,
  KeyRound,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { OAB_DISCIPLINES } from '../../data/oabSeedData';
import type { CommentedExam, MockExam, Question } from '../../types/oab';
import {
  extractTextFromPdfFile,
  normalizeQuestionFingerprint,
  parseGabaritoText,
  parseOabQuestionsFromText,
} from '../../utils/oabPdfParser';

interface ExtractedQuestion {
  questionNumber: number;
  discipline: string;
  subject: string;
  board: string;
  examNumber: string;
  year: number;
  difficulty: 'facil' | 'media' | 'dificil';
  statement: string;
  alternatives: Array<{ letter: 'A' | 'B' | 'C' | 'D'; text: string }>;
  correctOption: 'A' | 'B' | 'C' | 'D';
  hasDetectedAnswer?: boolean;
  explanation: string;
  wrongAlternativesAnalysis?: string;
  legalBasis: string;
  lawArticle: string;
  jurisprudence?: string;
  memoryTip?: string;
  originReference?: string;
  isDuplicateInDb?: boolean;
  duplicateSourceRef?: string;
  selected: boolean;
}

interface PdfQuestionImporterProps {
  mode?: 'questoes' | 'simulado';
  existingQuestions?: Question[];
  onClose: () => void;
  onSuccess: (message: string) => void;
  saveQuestionsBatch: (
    items: Array<Omit<Question, 'createdAt' | 'updatedAt'>>,
    onProgress?: (done: number, total: number) => void,
  ) => Promise<void>;
  saveMockExam: (m: Omit<MockExam, 'createdAt' | 'updatedAt'>) => Promise<void>;
  saveCommentedExam: (e: Omit<CommentedExam, 'createdAt' | 'updatedAt'>) => Promise<void>;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo PDF.'));
    reader.readAsDataURL(file);
  });
}

export const PdfQuestionImporter: React.FC<PdfQuestionImporterProps> = ({
  mode = 'questoes',
  existingQuestions = [],
  onClose,
  onSuccess,
  saveQuestionsBatch,
  saveMockExam,
  saveCommentedExam,
}) => {
  const isSimuladoMode = mode === 'simulado';

  const existingFingerprints = React.useMemo(() => {
    const map = new Map<string, string>();
    existingQuestions.forEach((q) => {
      const fp = normalizeQuestionFingerprint(q.statement);
      if (fp.length >= 20 && !map.has(fp)) {
        map.set(fp, `${q.discipline} (${q.examNumber || q.year})`);
      }
    });
    return map;
  }, [existingQuestions]);

  // Default to 'local' (100% browser-side, zero AI API key required!)
  const [engineMode, setEngineMode] = useState<'local' | 'ai'>('local');
  const [inputMode, setInputMode] = useState<'pdf' | 'text'>('pdf');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [gabaritoFile, setGabaritoFile] = useState<File | null>(null);
  const [gabaritoText, setGabaritoText] = useState('');
  const [rawText, setRawText] = useState('');

  const [examEdition, setExamEdition] = useState('47º Exame OAB');
  const [year, setYear] = useState(2026);
  // 0 = Ilimitado (extrai todas as questões do PDF no modo local)
  const [maxQuestions, setMaxQuestions] = useState(0);
  const [generateComments, setGenerateComments] = useState(true);
  const [isFree, setIsFree] = useState(false);

  // Auto-generate Mock Exam & Commented Exam toggles
  const [createMock, setCreateMock] = useState(true);
  const [mockTitle, setMockTitle] = useState('');
  const [mockCategory, setMockCategory] = useState<MockExam['category']>('official');
  const [mockDuration, setMockDuration] = useState(300);
  const [createCommented, setCreateCommented] = useState(!isSimuladoMode);
  const [commentedTitle, setCommentedTitle] = useState('');
  const [commentedExamType, setCommentedExamType] = useState('Prova Tipo 1 — Branca');

  // Extraction state
  const [extracting, setExtracting] = useState(false);
  const [extractStatus, setExtractStatus] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [publishProgress, setPublishProgress] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<ExtractedQuestion[]>([]);
  const [previewLimit, setPreviewLimit] = useState(50);
  const [summaryText, setSummaryText] = useState('');
  const [gabaritoNotes, setGabaritoNotes] = useState('');
  const [expandedIdx, setExpandedIdx] = useState<number | null>(0);

  const fileSizeMb = selectedFile ? selectedFile.size / (1024 * 1024) : 0;

  const handleFileChange = (file: File | null) => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Selecione um arquivo no formato .pdf.');
      return;
    }
    if (engineMode === 'ai' && file.size > 10 * 1024 * 1024) {
      setErrorMsg('No modo IA o limite é 10 MB. Use o Modo Local (Sem API) que lê qualquer tamanho!');
      return;
    }
    setSelectedFile(file);
  };

  const handleGabaritoFileChange = async (file: File | null) => {
    setGabaritoFile(file);
    if (!file) return;
    try {
      setExtractStatus('Lendo PDF do gabarito localmente...');
      const text = await extractTextFromPdfFile(file);
      setGabaritoText(text);
      const parsedMap = parseGabaritoText(text);
      if (parsedMap.size > 0) {
        setInfoMsg(`Gabarito lido com sucesso: ${parsedMap.size} respostas identificadas!`);
        if (extracted.length > 0) {
          applyGabaritoMap(parsedMap);
        }
      } else {
        setInfoMsg('PDF de gabarito lido. Confira o texto extraído abaixo se precisar ajustar.');
      }
    } catch {
      setErrorMsg('Não foi possível ler o PDF de gabarito. Você pode colar o gabarito em texto (ex: 1-A 2-C 3-B).');
    } finally {
      setExtractStatus('');
    }
  };

  const applyGabaritoMap = (gMap: Map<number, 'A' | 'B' | 'C' | 'D'>) => {
    if (gMap.size === 0) return;
    let applied = 0;
    setExtracted((prev) =>
      prev.map((q, idx) => {
        const hit = gMap.get(q.questionNumber) || gMap.get(idx + 1);
        if (!hit) return q;
        applied++;
        return {
          ...q,
          correctOption: hit,
          hasDetectedAnswer: true,
          explanation: q.explanation.includes('Selecione ou aplique o gabarito')
            ? `Gabarito oficial: Alternativa ${hit}. Referência principal: ${q.legalBasis} (${q.lawArticle}).`
            : q.explanation,
        };
      }),
    );
    setInfoMsg(`Gabarito aplicado automaticamente em ${applied} questão(ões)!`);
  };

  const handleExtractLocal = async () => {
    let sourceText = rawText.trim();
    const sourceFileName = selectedFile?.name || `${examEdition.trim() || 'prova-oab'}.txt`;

    if (inputMode === 'pdf') {
      if (!selectedFile) {
        setErrorMsg('Selecione o arquivo PDF da prova antes de extrair.');
        return;
      }
      setExtractStatus('Lendo páginas do PDF no navegador (sem API)...');
      sourceText = await extractTextFromPdfFile(selectedFile, (page, total) => {
        setExtractStatus(`Lendo página ${page} de ${total} localmente...`);
      });
      if (sourceText.trim().length < 40) {
        throw new Error(
          'Este PDF parece ser composto apenas por imagens escaneadas (sem camada de texto selecionável). Copie o texto com OCR ou use um PDF oficial digital (como os cadernos da FGV/OAB).',
        );
      }
    } else if (sourceText.length < 30) {
      setErrorMsg('Cole o texto das questões (mínimo 30 caracteres).');
      return;
    }

    setExtractStatus('Separando enunciados, alternativas A–D, disciplinas e gabarito...');
    const result = parseOabQuestionsFromText(sourceText, {
      examEdition: examEdition.trim(),
      year,
      fileName: sourceFileName,
      gabaritoText,
      maxQuestions,
    });

    if (result.questions.length === 0) {
      throw new Error(
        'Não foi possível identificar questões no formato A), B), C), D). Verifique se o PDF possui enunciados seguidos de 4 alternativas ou cole o texto na aba "Colar texto".',
      );
    }

    let dbDuplicateCount = 0;
    const taggedQuestions: ExtractedQuestion[] = result.questions.map((q) => {
      const fp = normalizeQuestionFingerprint(q.statement);
      const matchRef = fp.length >= 20 ? existingFingerprints.get(fp) : undefined;
      if (matchRef) dbDuplicateCount++;
      return {
        ...q,
        isDuplicateInDb: Boolean(matchRef),
        duplicateSourceRef: matchRef,
        // Auto-deselect questions already present in the bank so duplicates aren't re-imported
        selected: !matchRef,
      };
    });

    setExtracted(taggedQuestions);
    setPreviewLimit(50);
    setSummaryText(result.summary);
    setGabaritoNotes(result.gabaritoNotes);
    setExamEdition(result.examEdition);
    setYear(result.year);
    setMockTitle(result.examTitle);
    setMockDuration(
      result.questions.length >= 60
        ? Math.min(1440, Math.max(300, Math.round(result.questions.length * 3.75)))
        : Math.max(15, result.questions.length * 4),
    );
    setCommentedTitle(`${result.examEdition} — Prova Comentada`);
    setExpandedIdx(0);

    const dupNotes: string[] = [];
    if (dbDuplicateCount > 0) {
      dupNotes.push(`${dbDuplicateCount} já existente(s) no banco desmarcada(s) automaticamente`);
    }
    if (result.duplicateInFileCount > 0) {
      dupNotes.push(`${result.duplicateInFileCount} repetida(s) dentro do próprio PDF ignorada(s)`);
    }
    const dupSuffix = dupNotes.length > 0 ? ` · ${dupNotes.join(' · ')}` : '';

    const gapWarning =
      result.skippedQuestionNumbers.length > 0
        ? ` · Atenção: faltou extrair ${result.skippedQuestionNumbers
            .slice(0, 12)
            .map((n) => `Q${n}`)
            .join(', ')}${result.skippedQuestionNumbers.length > 12 ? '...' : ''}.`
        : '';

    if (result.detectedAnswersCount > 0) {
      setInfoMsg(
        `${result.questions.length} questões contabilizadas localmente sem API (${result.detectedAnswersCount} com gabarito identificado)${dupSuffix}${gapWarning}`,
      );
    } else {
      setInfoMsg(
        `${result.questions.length} questões contabilizadas localmente sem API${dupSuffix}${gapWarning}`,
      );
    }
  };

  const handleExtractAi = async () => {
    const payload: Record<string, unknown> = {
      examEdition: examEdition.trim(),
      year,
      maxQuestions: maxQuestions > 0 ? Math.min(40, maxQuestions) : 40,
      generateComments,
    };
    if (inputMode === 'pdf' && selectedFile) {
      payload.pdfBase64 = await fileToBase64(selectedFile);
      payload.fileName = selectedFile.name;
    } else {
      payload.rawText = rawText.trim();
      payload.fileName = `${examEdition.trim() || 'prova-oab'}.txt`;
    }

    setExtractStatus('Enviando para análise com IA Gemini...');
    const res = await authFetch('/api/admin/import-pdf', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error(
        'A API de IA não está configurada neste domínio (GEMINI_API_KEY ausente). Troque para o "Modo Local (Sem API)" acima — ele funciona imediatamente sem chave!',
      );
    }

    const data = (await res.json()) as {
      error?: string;
      examTitle?: string;
      examEdition?: string;
      year?: number;
      summary?: string;
      gabaritoNotes?: string;
      questions?: Array<Omit<ExtractedQuestion, 'selected' | 'questionNumber'>>;
    };

    if (!res.ok) {
      throw new Error(data.error || 'Falha ao extrair questões com IA.');
    }

    const seenInAi = new Set<string>();
    const items: ExtractedQuestion[] = [];
    (data.questions || []).forEach((q, idx) => {
      const fp = normalizeQuestionFingerprint(q.statement);
      if (fp.length >= 20 && seenInAi.has(fp)) return;
      seenInAi.add(fp);
      const matchRef = fp.length >= 20 ? existingFingerprints.get(fp) : undefined;
      items.push({
        ...q,
        questionNumber: idx + 1,
        hasDetectedAnswer: true,
        isDuplicateInDb: Boolean(matchRef),
        duplicateSourceRef: matchRef,
        selected: !matchRef,
      });
    });
    if (items.length === 0) {
      throw new Error('Nenhuma questão foi identificada neste material.');
    }

    setExtracted(items);
    setSummaryText(data.summary || '');
    setGabaritoNotes(data.gabaritoNotes || '');
    if (data.examEdition) setExamEdition(data.examEdition);
    if (data.year) setYear(data.year);
    setMockTitle(data.examTitle || `Simulado — ${data.examEdition || examEdition}`);
    setMockDuration(Math.max(15, Math.min(300, items.length * 4)));
    setCommentedTitle(`${data.examEdition || examEdition} — Prova Comentada`);
    setExpandedIdx(0);
  };

  const handleExtract = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setExtracting(true);
    try {
      if (engineMode === 'local') {
        await handleExtractLocal();
      } else {
        await handleExtractAi();
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao processar PDF.');
    } finally {
      setExtracting(false);
      setExtractStatus('');
    }
  };

  const selectedCount = extracted.filter((q) => q.selected).length;

  const handlePublishAll = async () => {
    const toSave = extracted.filter((q) => q.selected);
    if (toSave.length === 0) {
      setErrorMsg('Selecione ao menos uma questão para publicar.');
      return;
    }

    setPublishing(true);
    setErrorMsg(null);
    try {
      const batchPrefix = `q_pdf_${Date.now()}`;
      const questionPayloads: Array<Omit<Question, 'createdAt' | 'updatedAt'>> = toSave.map((q, i) => ({
        id: `${batchPrefix}_${i + 1}`,
        discipline: q.discipline,
        subject: q.subject,
        subsubject: '',
        board: q.board || 'FGV',
        examNumber: q.examNumber || examEdition,
        year: q.year || year,
        difficulty: q.difficulty,
        questionType: 'Caso Concreto',
        reviewStatus: 'revisada',
        isFree,
        isDemo: false,
        published: true,
        statement: q.statement,
        alternatives: q.alternatives,
        correctOption: q.correctOption,
        explanation: q.explanation,
        wrongAlternativesAnalysis: q.wrongAlternativesAnalysis || '',
        legalBasis: q.legalBasis,
        lawArticle: q.lawArticle,
        jurisprudence: q.jurisprudence || '',
        memoryTip: q.memoryTip || '',
        originReference: q.originReference || `Importado via PDF (${examEdition})`,
        version: 1,
      }));

      setPublishProgress(`Salvando ${questionPayloads.length} questões em lote no Firestore...`);
      await saveQuestionsBatch(questionPayloads, (done, total) => {
        setPublishProgress(`Gravadas ${done} de ${total} questões no banco...`);
      });

      const savedIds = questionPayloads.map((q) => q.id);
      const createdArtifacts: string[] = [`${savedIds.length} questão(ões) no Banco`];

      if (createMock && savedIds.length > 0) {
        const MAX_MOCK_IDS = 2000;
        const baseTitle = (mockTitle.trim() || `Simulado — ${examEdition}`).slice(0, 165);
        const totalParts = Math.ceil(savedIds.length / MAX_MOCK_IDS);
        for (let part = 0; part < totalParts; part++) {
          const partIds = savedIds.slice(part * MAX_MOCK_IDS, (part + 1) * MAX_MOCK_IDS);
          setPublishProgress(
            totalParts > 1
              ? `Criando Simulado (Parte ${part + 1} de ${totalParts})...`
              : 'Criando Simulado vinculado às questões...',
          );
          await saveMockExam({
            id: `mock_pdf_${Date.now()}_${part + 1}`,
            title: totalParts > 1 ? `${baseTitle} (Parte ${part + 1})` : baseTitle,
            category: mockCategory,
            examEdition: examEdition.trim().slice(0, 60),
            year,
            durationMinutes: Math.max(10, Math.min(1440, Number(mockDuration) || 300)),
            questionIds: partIds,
            isFree,
            published: true,
            version: 1,
          });
        }
        createdArtifacts.push(totalParts > 1 ? `${totalParts} Simulados` : '1 Simulado');
      }

      if (createCommented && savedIds.length > 0) {
        setPublishProgress('Publicando registro em Provas Comentadas...');
        await saveCommentedExam({
          id: `exam_pdf_${Date.now()}`,
          title: (commentedTitle.trim() || `${examEdition} — Prova Comentada`).slice(0, 180),
          examEdition: (examEdition.trim() || 'Exame OAB').slice(0, 60),
          year,
          examType: (commentedExamType.trim() || 'Prova Tipo 1 — Branca').slice(0, 60),
          applicationDate: `${year}-01-01`,
          pdfUrl: 'https://oab.fgv.br',
          sourceAttribution: 'Conselho Federal da OAB / FGV Conhecimento (importado via PDF)',
          licenseNote: 'Conteúdo estruturado no TREINO DA OAB para fins educacionais.',
          summary:
            summaryText ||
            `${savedIds.length} questões extraídas de ${examEdition} (${year}).`,
          gabaritoNotes:
            toSave
              .map((q) => `Q${String(q.questionNumber).padStart(2, '0')}: ${q.correctOption}`)
              .join(' · ')
              .slice(0, 3900) || gabaritoNotes,
          published: true,
          version: 1,
        });
        createdArtifacts.push('1 Prova Comentada');
      }

      onSuccess(`Importação concluída com sucesso: ${createdArtifacts.join(' + ')}!`);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao gravar registros importados no Firestore.',
      );
    } finally {
      setPublishing(false);
      setPublishProgress('');
    }
  };

  return (
    <div className="border-2 border-[#E5B84B]/60 rounded-xl p-5 bg-gradient-to-b from-[#FFFDF5] to-white space-y-5 shadow-sm">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0B1B3A] text-[#F5C443] flex items-center justify-center shrink-0">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#0B1B3A]">
              {isSimuladoMode
                ? 'Importar e Extrair PDF de Simulado OAB'
                : 'Importador de PDF → Questões, Simulados e Provas Comentadas'}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {isSimuladoMode ? (
                <>
                  Envie o PDF do simulado, apostila ou prova oficial (1 ou 2 colunas, <strong>sem limite de questões</strong>) para extrair tudo{' '}
                  <strong>direto no navegador, sem API</strong>, e publicar o Simulado completo com cronômetro e gabarito.
                </>
              ) : (
                <>
                  Lê PDFs oficiais da OAB/FGV e apostilas gigantes (1 ou 2 colunas, <strong>extração ilimitada de questões</strong>){' '}
                  <strong>direto no navegador, sem precisar de API ou chave de IA</strong> — e opcionalmente aceita enriquecimento por IA.
                </>
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          aria-label="Fechar importador PDF"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Engine Switcher: Local (No API!) vs Optional AI */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3">
        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-white text-xs">
          <button
            type="button"
            onClick={() => {
              setEngineMode('local');
              setMaxQuestions(0);
              setErrorMsg(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md font-bold transition-colors cursor-pointer ${
              engineMode === 'local'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 hover:text-[#0B1B3A]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            Modo Local — Sem API (Gratuito · Questões Ilimitadas)
          </button>
          <button
            type="button"
            onClick={() => {
              setEngineMode('ai');
              setMaxQuestions((m) => (m === 0 ? 40 : Math.min(40, m)));
              setErrorMsg(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md font-semibold transition-colors cursor-pointer ${
              engineMode === 'ai'
                ? 'bg-[#0B1B3A] text-white'
                : 'text-slate-600 hover:text-[#0B1B3A]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F5C443]" />
            Com IA (Opcional · Requer API)
          </button>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-white text-xs">
          <button
            type="button"
            onClick={() => setInputMode('pdf')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
              inputMode === 'pdf' ? 'bg-[#0B1B3A] text-white' : 'text-slate-600'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Arquivo PDF
          </button>
          <button
            type="button"
            onClick={() => setInputMode('text')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
              inputMode === 'text' ? 'bg-[#0B1B3A] text-white' : 'text-slate-600'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Colar texto
          </button>
        </div>
      </div>

      {/* Input Area */}
      {inputMode === 'pdf' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {/* Exam PDF */}
          <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-[#0B1B3A] rounded-xl p-5 bg-white transition-colors cursor-pointer text-center">
            <Upload className="w-6 h-6 text-[#0B1B3A] mb-1.5" />
            <span className="text-sm font-semibold text-[#0B1B3A]">
              {selectedFile
                ? selectedFile.name
                : isSimuladoMode
                ? '1. Selecionar PDF do Simulado / Prova OAB'
                : '1. Selecionar PDF da Prova OAB'}
            </span>
            <span className="text-xs text-slate-500 mt-1">
              {selectedFile
                ? `${fileSizeMb.toFixed(2)} MB · Leitura ${engineMode === 'local' ? '100% local (sem limite)' : 'via IA'}`
                : 'Caderno oficial FGV (1 ou 2 colunas), simulados ou apostilas em PDF'}
            </span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
            />
          </label>

          {/* Optional Gabarito PDF / Text */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0B1B3A] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#D4A017]" />
                2. Gabarito (Opcional — PDF ou Texto)
              </span>
              <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 text-[11px] font-semibold text-[#0B1B3A] hover:bg-slate-50 cursor-pointer">
                <FileCheck2 className="w-3.5 h-3.5 text-emerald-700" />
                {gabaritoFile ? gabaritoFile.name.slice(0, 18) : 'Enviar PDF do Gabarito'}
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => void handleGabaritoFileChange(e.target.files?.[0] || null)}
                />
              </label>
            </div>
            <textarea
              rows={3}
              value={gabaritoText}
              onChange={(e) => setGabaritoText(e.target.value)}
              placeholder="Cole o gabarito aqui (ex.: 1-A 2-C 3-D 4-B... ou copie a tabela do gabarito FGV). Se o PDF já tiver gabarito no final, ele é lido automaticamente."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs font-mono focus:outline-none focus:bg-white focus:border-[#0B1B3A]"
            />
            {extracted.length > 0 && gabaritoText.trim().length > 0 && (
              <button
                type="button"
                onClick={() => applyGabaritoMap(parseGabaritoText(gabaritoText))}
                className="self-end px-3 py-1.5 rounded-md bg-emerald-700 text-white text-[11px] font-semibold hover:bg-emerald-800 cursor-pointer"
              >
                Aplicar Gabarito nas {extracted.length} questões abaixo
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="lg:col-span-2 space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Cole abaixo o texto da prova (enunciados e alternativas A–D)
            </label>
            <textarea
              rows={7}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="QUESTÃO 01 — João, advogado regularmente inscrito na OAB... A) ... B) ... C) ... D) ..."
              className="w-full rounded-lg border border-slate-200 bg-white p-3 text-xs font-mono focus:outline-none focus:border-[#0B1B3A]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Gabarito opcional (ex.: 1-A 2-C 3-B...)
            </label>
            <textarea
              rows={7}
              value={gabaritoText}
              onChange={(e) => setGabaritoText(e.target.value)}
              placeholder="1-A 2-B 3-C 4-D..."
              className="w-full rounded-lg border border-slate-200 bg-white p-3 text-xs font-mono focus:outline-none focus:border-[#0B1B3A]"
            />
          </div>
        </div>
      )}

      {/* Extraction Settings */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Edição / Origem</label>
          <input
            type="text"
            value={examEdition}
            onChange={(e) => setExamEdition(e.target.value)}
            placeholder="Ex.: 47º Exame OAB"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Ano</label>
          <input
            type="number"
            min={2000}
            max={2035}
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Limite de questões</label>
          <select
            value={maxQuestions}
            onChange={(e) => setMaxQuestions(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            {engineMode === 'local' && (
              <option value={0}>Ilimitado (todas do PDF)</option>
            )}
            <option value={20}>Até 20 questões</option>
            <option value={40}>Até 40 questões</option>
            {engineMode === 'local' && <option value={80}>Até 80 questões</option>}
            {engineMode === 'local' && <option value={200}>Até 200 questões</option>}
            {engineMode === 'local' && <option value={500}>Até 500 questões</option>}
          </select>
        </div>
        <div className="flex flex-col justify-end gap-2 pb-1 text-xs font-medium text-slate-700">
          {engineMode === 'ai' && (
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={generateComments}
                onChange={(e) => setGenerateComments(e.target.checked)}
              />
              Gerar comentários detalhados (IA)
            </label>
          )}
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isFree}
              onChange={(e) => setIsFree(e.target.checked)}
            />
            Liberar no Plano Gratuito
          </label>
        </div>
      </div>

      {infoMsg && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
          <span>{infoMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Step 1 CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className="text-xs text-slate-500">
          {extractStatus ||
            (engineMode === 'local'
              ? 'Processamento 100% no seu navegador: funciona sem API, sem custo e sem limite de tamanho.'
              : 'Requer variável GEMINI_API_KEY configurada no servidor.')}
        </span>
        <button
          type="button"
          disabled={extracting || publishing}
          onClick={() => void handleExtract()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B1B3A] hover:bg-[#132952] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
        >
          {extracting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-[#F5C443]" />
              {extractStatus || 'Extraindo questões...'}
            </>
          ) : engineMode === 'local' ? (
            <>
              <Cpu className="w-4 h-4 text-[#F5C443]" />
              Extrair Questões do PDF (Sem API)
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 text-[#F5C443]" />
              Extrair e Comentar com IA
            </>
          )}
        </button>
      </div>

      {/* Step 2: Review & Publish Extracted Questions */}
      {extracted.length > 0 && (
        <div className="border-t border-slate-200 pt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-[#0B1B3A]">
                Pré-visualização ({selectedCount} de {extracted.length} selecionadas)
              </h4>
              <p className="text-xs text-slate-500">
                Confira ou ajuste disciplina e gabarito de qualquer questão antes de publicar no banco e gerar o simulado.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {extracted.some((q) => q.isDuplicateInDb) && (
                <button
                  type="button"
                  onClick={() =>
                    setExtracted((prev) => prev.map((q) => ({ ...q, selected: !q.isDuplicateInDb })))
                  }
                  className="px-2.5 py-1 rounded border border-amber-300 bg-amber-50 text-amber-900 font-semibold hover:bg-amber-100 cursor-pointer"
                >
                  Selecionar apenas novas ({extracted.filter((q) => !q.isDuplicateInDb).length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setExtracted((prev) => prev.map((q) => ({ ...q, selected: true })))}
                className="px-2.5 py-1 rounded border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Marcar todas
              </button>
              <button
                type="button"
                onClick={() => setExtracted((prev) => prev.map((q) => ({ ...q, selected: false })))}
                className="px-2.5 py-1 rounded border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Desmarcar
              </button>
            </div>
          </div>

          {extracted.some((q) => q.isDuplicateInDb) && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-950 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
              <span>
                <strong>
                  {extracted.filter((q) => q.isDuplicateInDb).length} questão(ões) repetida(s)
                </strong>{' '}
                já existem no banco e foram desmarcadas automaticamente para evitar duplicidade.
              </span>
            </div>
          )}

          {/* Extracted List (paginated for instant rendering even with 1000+ questions) */}
          <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
            {extracted.slice(0, previewLimit).map((q, idx) => {
              const isOpen = expandedIdx === idx;
              return (
                <div
                  key={`${q.questionNumber}_${idx}`}
                  className={`rounded-lg border p-3.5 transition-colors ${
                    q.selected ? 'bg-white border-slate-200' : 'bg-slate-50 border-slate-200/70 opacity-65'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={q.selected}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setExtracted((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, selected: checked } : item)),
                          );
                        }}
                      />
                      <span className="font-mono text-xs font-bold text-[#0B1B3A] shrink-0">
                        Q{String(q.questionNumber).padStart(2, '0')}
                      </span>
                      {q.isDuplicateInDb && (
                        <span
                          className="px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-[10px] font-bold text-amber-900 shrink-0"
                          title={q.duplicateSourceRef ? `Já existe em: ${q.duplicateSourceRef}` : 'Questão já existe no banco'}
                        >
                          Repetida no Banco
                        </span>
                      )}
                      <select
                        value={q.discipline}
                        onChange={(e) => {
                          const val = e.target.value;
                          setExtracted((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, discipline: val } : item)),
                          );
                        }}
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-[#0B1B3A]"
                      >
                        {OAB_DISCIPLINES.map((d) => (
                          <option key={d.name} value={d.name}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                      <span className="text-xs text-slate-500 truncate">{q.subject}</span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <label className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                        Gabarito:
                        <select
                          value={q.correctOption}
                          onChange={(e) => {
                            const val = e.target.value as 'A' | 'B' | 'C' | 'D';
                            setExtracted((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, correctOption: val, hasDetectedAnswer: true } : item,
                              ),
                            );
                          }}
                          className={`rounded border px-1.5 py-0.5 text-xs font-bold ${
                            q.hasDetectedAnswer
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                              : 'border-amber-300 bg-amber-50 text-amber-900'
                          }`}
                        >
                          <option value="A">A</option>
                          <option value="B">B</option>
                          <option value="C">C</option>
                          <option value="D">D</option>
                        </select>
                      </label>
                      <button
                        type="button"
                        onClick={() => setExpandedIdx(isOpen ? null : idx)}
                        className="p-1 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
                        aria-label="Expandir questão"
                      >
                        {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 mt-2 line-clamp-2">{q.statement}</p>

                  {isOpen && (
                    <div className="mt-3 pt-3 border-t border-slate-100 space-y-2.5 text-xs">
                      <p className="text-slate-800 leading-relaxed whitespace-pre-line">{q.statement}</p>
                      <div className="space-y-1.5">
                        {q.alternatives.map((alt) => (
                          <div
                            key={alt.letter}
                            className={`rounded-md px-2.5 py-1.5 border ${
                              alt.letter === q.correctOption
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-950 font-medium'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                            }`}
                          >
                            <strong>{alt.letter})</strong> {alt.text}
                          </div>
                        ))}
                      </div>
                      <div className="rounded-md bg-[#FEFCE8] border border-amber-200 p-2.5 space-y-1 text-slate-800">
                        <p>
                          <strong>Fundamentação:</strong> {q.legalBasis} · <strong>{q.lawArticle}</strong>
                        </p>
                        <p>
                          <strong>Comentário:</strong> {q.explanation}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {extracted.length > previewLimit && (
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPreviewLimit((n) => n + 50)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#0B1B3A] hover:bg-slate-50 cursor-pointer"
                >
                  Mostrar mais 50 ({previewLimit} de {extracted.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewLimit(extracted.length)}
                  className="px-3.5 py-1.5 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] cursor-pointer"
                >
                  Mostrar todas ({extracted.length})
                </button>
              </div>
            )}
          </div>

          {/* Auto-create Simulado & Prova Comentada */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl bg-slate-50 border border-slate-200 p-4">
            <div className="space-y-2.5">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0B1B3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={createMock}
                  onChange={(e) => setCreateMock(e.target.checked)}
                />
                Criar Simulado automático com estas questões
              </label>
              {createMock && (
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={mockTitle}
                      onChange={(e) => setMockTitle(e.target.value)}
                      placeholder="Título do simulado"
                      className="col-span-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      min={10}
                      max={1440}
                      value={mockDuration}
                      onChange={(e) => setMockDuration(Number(e.target.value))}
                      placeholder="Min"
                      title="Duração em minutos (ex.: 300 = 5h)"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                    />
                  </div>
                  <select
                    value={mockCategory}
                    onChange={(e) => setMockCategory(e.target.value as MockExam['category'])}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                  >
                    <option value="official">Categoria: Prova Oficial Anterior</option>
                    <option value="inedito">Categoria: Simulado Inédito</option>
                    <option value="etica">Categoria: Especial Ética Profissional</option>
                  </select>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0B1B3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={createCommented}
                  onChange={(e) => setCreateCommented(e.target.checked)}
                />
                Registrar também em Provas Comentadas
              </label>
              {createCommented && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={commentedTitle}
                    onChange={(e) => setCommentedTitle(e.target.value)}
                    placeholder="Título da prova comentada"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={commentedExamType}
                    onChange={(e) => setCommentedExamType(e.target.value)}
                    placeholder="Tipo (ex.: Branca)"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Publish Action */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-600">
              {publishProgress || `Pronto para gravar ${selectedCount} questão(ões) no banco oficial.`}
            </span>
            <button
              type="button"
              disabled={publishing || selectedCount === 0}
              onClick={() => void handlePublishAll()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#EAB308] hover:bg-[#FACC15] text-[#0B1B3A] text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              {publishing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Publicando...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  {isSimuladoMode
                    ? `Publicar Simulado + ${selectedCount} Questões${createCommented ? ' + Prova Comentada' : ''}`
                    : `Publicar no Banco${createMock ? ' + Simulado' : ''}${createCommented ? ' + Prova Comentada' : ''}`}
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
