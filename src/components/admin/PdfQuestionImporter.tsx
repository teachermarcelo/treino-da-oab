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
  splitTextIntoAiChunks,
} from '../../utils/oabPdfParser';
import {
  isLupaMaterialText,
  parseLupaMaterialFromText,
  parseStructuredLupaExplanation,
  type ParsedLupaMaterial,
} from '../../utils/lupaMaterialParser';
import { LupaCommentaryCard } from '../student/LupaCommentaryCard';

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
  existingMockExams?: MockExam[];
  onClose: () => void;
  onSuccess: (message: string) => void;
  saveQuestionsBatch: (
    items: Array<Omit<Question, 'createdAt' | 'updatedAt'>>,
    onProgress?: (done: number, total: number) => void,
  ) => Promise<void>;
  saveMockExam: (m: Omit<MockExam, 'createdAt' | 'updatedAt'>) => Promise<void>;
  distributeQuestionsIntoAuto80Mocks?: (
    questionIds: string[],
    options?: {
      baseTitle?: string;
      category?: MockExam['category'];
      examEdition?: string;
      year?: number;
      isFree?: boolean;
      durationMinutes?: number;
    },
  ) => Promise<{
    completedMocks: number;
    createdFullMocks: number;
    pendingRemainder: number;
    summaryMessage: string;
  }>;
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
  existingMockExams = [],
  onClose,
  onSuccess,
  saveQuestionsBatch,
  saveMockExam,
  distributeQuestionsIntoAuto80Mocks,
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
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [gabaritoFile, setGabaritoFile] = useState<File | null>(null);
  const [gabaritoText, setGabaritoText] = useState('');
  const [rawText, setRawText] = useState('');

  const [examEdition, setExamEdition] = useState('47º Exame OAB');
  const [year, setYear] = useState(2026);
  // 0 = Ilimitado (extrai todas as questões no modo local e por lotes automáticos no modo IA)
  const [maxQuestions, setMaxQuestions] = useState(0);
  const [generateComments, setGenerateComments] = useState(true);
  const [isFree, setIsFree] = useState(false);

  // Auto-generate Mock Exam & Commented Exam toggles
  const [createMock, setCreateMock] = useState(true);
  const [auto80Mode, setAuto80Mode] = useState(true);
  const [mockTitle, setMockTitle] = useState('');
  const [mockCategory, setMockCategory] = useState<MockExam['category']>('official');
  const [mockDuration, setMockDuration] = useState(300);
  const [createCommented, setCreateCommented] = useState(!isSimuladoMode);
  const [commentedTitle, setCommentedTitle] = useState('');
  const [commentedExamType, setCommentedExamType] = useState('Prova Tipo 1 — Branca');

  // Extraction state
  const [extracting, setExtracting] = useState(false);
  const [extractStatus, setExtractStatus] = useState('');
  const cancelExtractionRef = React.useRef(false);
  const [publishing, setPublishing] = useState(false);
  const [publishProgress, setPublishProgress] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<ExtractedQuestion[]>([]);
  const [previewLimit, setPreviewLimit] = useState(50);
  const [summaryText, setSummaryText] = useState('');
  const [gabaritoNotes, setGabaritoNotes] = useState('');
  const [expandedIdx, setExpandedIdx] = useState<number | null>(0);
  const [detectedLupaMaterial, setDetectedLupaMaterial] = useState<ParsedLupaMaterial | null>(null);
  const [lupaTargetKey, setLupaTargetKey] = useState<string>('');
  const [lupaPreviewLimit, setLupaPreviewLimit] = useState(12);
  const [lupaCreateCommented, setLupaCreateCommented] = useState(true);
  const [applyingLupa, setApplyingLupa] = useState(false);

  // Build list of existing target groups (Simulados + Exam Editions) for standalone LUPA attachment
  const lupaTargetOptions = React.useMemo(() => {
    const qById = new Map(existingQuestions.map((q) => [q.id, q]));
    const options: Array<{
      key: string;
      label: string;
      type: 'mock' | 'edition';
      questions: Question[];
    }> = [];

    existingMockExams.forEach((m) => {
      const qs = m.questionIds.map((id) => qById.get(id)).filter((q): q is Question => Boolean(q));
      if (qs.length > 0) {
        options.push({
          key: `mock:${m.id}`,
          label: `Simulado: ${m.title} (${qs.length} questões)`,
          type: 'mock',
          questions: qs,
        });
      }
    });

    const byEdition = new Map<string, Question[]>();
    existingQuestions.forEach((q) => {
      const ed = (q.examNumber || '').trim();
      if (!ed) return;
      const list = byEdition.get(ed) || [];
      list.push(q);
      byEdition.set(ed, list);
    });
    byEdition.forEach((qs, ed) => {
      // Sort by Q-number extracted from originReference when available so Q1..Q80 align accurately
      const sorted = [...qs].sort((a, b) => {
        const na = Number(a.originReference?.match(/Q0*(\d+)/i)?.[1] || 99999);
        const nb = Number(b.originReference?.match(/Q0*(\d+)/i)?.[1] || 99999);
        if (na !== nb) return na - nb;
        return a.id.localeCompare(b.id);
      });
      options.push({
        key: `edition:${ed}`,
        label: `Edição no Banco: ${ed} (${sorted.length} questões)`,
        type: 'edition',
        questions: sorted,
      });
    });

    return options;
  }, [existingMockExams, existingQuestions]);

  const pickBestLupaTarget = React.useCallback(
    (lupa: ParsedLupaMaterial): string => {
      if (lupaTargetOptions.length === 0) return '';
      const normTitle = lupa.title
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      // 1. Exact/partial title match (e.g. "Simulado Autoral 02")
      const titleHit = lupaTargetOptions.find((opt) => {
        const normOpt = opt.label
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase();
        return normTitle.length >= 4 && normOpt.includes(normTitle);
      });
      if (titleHit) return titleHit.key;
      // 2. Same question count (e.g. 80 questions)
      const countHit = lupaTargetOptions.find((opt) => opt.questions.length === lupa.items.length);
      if (countHit) return countHit.key;
      return lupaTargetOptions[0].key;
    },
    [lupaTargetOptions],
  );

  const totalSizeMb = selectedFiles.reduce((acc, f) => acc + f.size, 0) / (1024 * 1024);

  const handleFilesChange = (fileList: FileList | null) => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    const validPdfs = incoming.filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    if (validPdfs.length === 0) {
      setErrorMsg('Selecione um ou mais arquivos no formato .pdf.');
      return;
    }
    setSelectedFiles((prev) => {
      const byKey = new Map<string, File>();
      prev.forEach((f) => byKey.set(`${f.name}_${f.size}`, f));
      validPdfs.forEach((f) => byKey.set(`${f.name}_${f.size}`, f));
      return Array.from(byKey.values());
    });
  };

  const removeSelectedFile = (idx: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const applyLupaMaterialToExtracted = (lupa: ParsedLupaMaterial) => {
    if (!lupa.isLupaMaterial || lupa.items.length === 0) return 0;
    let applied = 0;
    setExtracted((prev) =>
      prev.map((q, idx) => {
        const hit = lupa.byQuestionNumber.get(q.questionNumber) || lupa.byQuestionNumber.get(idx + 1);
        if (!hit) return q;
        applied++;
        return {
          ...q,
          discipline: hit.discipline || q.discipline,
          subject: hit.theme ? hit.theme.slice(0, 140) : q.subject,
          correctOption: hit.hasDetectedAnswer ? hit.correctOption : q.correctOption,
          hasDetectedAnswer: hit.hasDetectedAnswer || q.hasDetectedAnswer,
          explanation: hit.formattedExplanation,
          lawArticle: hit.lawArticle || q.lawArticle,
          legalBasis: hit.legalBasis || q.legalBasis,
          memoryTip: hit.memoryTip || q.memoryTip,
        };
      }),
    );
    return applied;
  };

  const handleGabaritoFileChange = async (file: File | null) => {
    setGabaritoFile(file);
    if (!file) return;
    try {
      setExtractStatus('Lendo PDF do gabarito localmente...');
      const text = await extractTextFromPdfFile(file);
      setGabaritoText(text);

      // Auto-detect Método LUPA PDF!
      const lupaParsed = parseLupaMaterialFromText(text, file.name);
      if (lupaParsed.isLupaMaterial) {
        setDetectedLupaMaterial(lupaParsed);
        setLupaTargetKey((prev) => prev || pickBestLupaTarget(lupaParsed));
        if (extracted.length > 0) {
          const appliedCount = applyLupaMaterialToExtracted(lupaParsed);
          setInfoMsg(
            `Método LUPA reconhecido! ${lupaParsed.items.length} comentários coloridos (L · U · P · A) e gabarito aplicados em ${appliedCount} questão(ões).`,
          );
        } else {
          setInfoMsg(
            `Material no Método LUPA reconhecido (${lupaParsed.title}): ${lupaParsed.items.length} questões comentadas (L · U · P · A) e ${lupaParsed.quickGabarito.size || lupaParsed.items.length} gabaritos prontos para vincular!`,
          );
        }
        return;
      }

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
    // If pasted gabaritoText itself is Método LUPA, apply rich LUPA commentaries instead of plain letters!
    if (isLupaMaterialText(gabaritoText)) {
      const lupaParsed = parseLupaMaterialFromText(gabaritoText);
      if (lupaParsed.isLupaMaterial) {
        setDetectedLupaMaterial(lupaParsed);
        const appliedCount = applyLupaMaterialToExtracted(lupaParsed);
        setInfoMsg(
          `Método LUPA aplicado automaticamente em ${appliedCount} questão(ões) com cores L · U · P · A e base legal!`,
        );
        return;
      }
    }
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

  const handleApplyStandaloneLupa = async () => {
    if (!detectedLupaMaterial || !detectedLupaMaterial.isLupaMaterial) return;
    const selectedTarget = lupaTargetOptions.find((o) => o.key === lupaTargetKey);
    if (!selectedTarget && !lupaCreateCommented) {
      setErrorMsg('Selecione um Simulado/Edição existente ou marque para registrar em Provas Comentadas.');
      return;
    }

    setApplyingLupa(true);
    setErrorMsg(null);
    try {
      const actions: string[] = [];

      if (selectedTarget) {
        const updatedPayloads: Array<Omit<Question, 'createdAt' | 'updatedAt'>> = [];
        selectedTarget.questions.forEach((q, idx) => {
          const qNumFromRef = Number(q.originReference?.match(/Q0*(\d+)/i)?.[1] || 0);
          const lupaHit =
            (qNumFromRef > 0 ? detectedLupaMaterial.byQuestionNumber.get(qNumFromRef) : undefined) ||
            detectedLupaMaterial.byQuestionNumber.get(idx + 1);
          if (!lupaHit) return;

          updatedPayloads.push({
            id: q.id,
            discipline: lupaHit.discipline || q.discipline,
            subject: (lupaHit.theme || q.subject).slice(0, 140),
            subsubject: q.subsubject || '',
            board: q.board || 'FGV',
            examNumber: q.examNumber || detectedLupaMaterial.examEdition.slice(0, 40),
            year: q.year || detectedLupaMaterial.year,
            difficulty: q.difficulty,
            questionType: q.questionType || 'Caso Concreto',
            reviewStatus: 'revisada',
            isFree: q.isFree,
            isDemo: Boolean(q.isDemo),
            published: q.published,
            statement: q.statement,
            alternatives: q.alternatives,
            correctOption: lupaHit.hasDetectedAnswer ? lupaHit.correctOption : q.correctOption,
            explanation: lupaHit.formattedExplanation,
            wrongAlternativesAnalysis: q.wrongAlternativesAnalysis || '',
            legalBasis: lupaHit.legalBasis || q.legalBasis,
            lawArticle: lupaHit.lawArticle || q.lawArticle,
            jurisprudence: q.jurisprudence || '',
            memoryTip: lupaHit.memoryTip || q.memoryTip || '',
            originReference: q.originReference || `${detectedLupaMaterial.title} · Q${lupaHit.questionNumber}`,
            version: (q.version || 1) + 1,
          });
        });

        if (updatedPayloads.length === 0) {
          throw new Error('Nenhuma questão do destino selecionado correspondeu à numeração do PDF LUPA.');
        }

        setPublishProgress(`Aplicando comentários Método LUPA em ${updatedPayloads.length} questões...`);
        await saveQuestionsBatch(updatedPayloads, (done, total) => {
          setPublishProgress(`Atualizadas ${done} de ${total} questões com Método LUPA...`);
        });
        actions.push(`${updatedPayloads.length} questões atualizadas com Gabarito + Método LUPA`);
      }

      if (lupaCreateCommented) {
        setPublishProgress('Registrando Gabarito Comentado LUPA em Provas Comentadas...');
        await saveCommentedExam({
          id: `exam_lupa_${Date.now()}`,
          title: `${detectedLupaMaterial.title} — Gabarito Comentado Método LUPA`.slice(0, 180),
          examEdition: (detectedLupaMaterial.examEdition || examEdition || 'Simulado LUPA').slice(0, 60),
          year: detectedLupaMaterial.year || year,
          examType: 'Gabarito Comentado · Método LUPA',
          applicationDate: `${detectedLupaMaterial.year || year}-01-01`,
          pdfUrl: 'https://oab.fgv.br',
          sourceAttribution: 'Treino da OAB — Comentários Originais no Método LUPA',
          licenseNote: 'Conteúdo estruturado no Método LUPA (L · U · P · A) para fins educacionais.',
          summary: `${detectedLupaMaterial.items.length} questões comentadas passo a passo no Método LUPA (Localize o comando, Palavras-armadilha, Peneire fato x ruído e Aplique a lei).`,
          gabaritoNotes: detectedLupaMaterial.items
            .map((it) => `Q${String(it.questionNumber).padStart(2, '0')}: ${it.correctOption}`)
            .join(' · ')
            .slice(0, 3900),
          published: true,
          version: 1,
        });
        actions.push('1 Prova Comentada LUPA');
      }

      onSuccess(`Método LUPA aplicado com sucesso: ${actions.join(' + ')}!`);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao aplicar material Método LUPA.');
    } finally {
      setApplyingLupa(false);
      setPublishProgress('');
    }
  };

  const handleExtractLocal = async () => {
    const targetCap = maxQuestions > 0 ? maxQuestions : Number.POSITIVE_INFINITY;
    const seenSession = new Set<string>();
    const combinedQuestions: ExtractedQuestion[] = [];
    let totalDetectedAnswers = 0;
    let totalDbDuplicates = 0;
    let totalInFileDuplicates = 0;
    let firstEdition = examEdition.trim();
    let firstYear = year;
    let firstExamTitle = '';
    const allSkipped: number[] = [];

    let totalLupaEnriched = 0;
    let effectiveGabaritoText = gabaritoText;
    let autoDetectedLupaFromDrop: ParsedLupaMaterial | null = null;

    if (inputMode === 'pdf') {
      if (selectedFiles.length === 0) {
        setErrorMsg('Selecione ao menos um arquivo PDF da prova ou material Método LUPA antes de extrair.');
        return;
      }

      // First pass: extract text from all selected PDFs so we can automatically detect if any file is a
      // Gabarito Comentado Método LUPA (even when dropped together with the Exam PDF in slot 1!)
      const fileTexts: Array<{ file: File; text: string; isStandaloneLupa: boolean; lupaParsed?: ParsedLupaMaterial }> = [];

      for (let fIdx = 0; fIdx < selectedFiles.length; fIdx++) {
        if (cancelExtractionRef.current) break;
        const file = selectedFiles[fIdx];
        const filePrefix =
          selectedFiles.length > 1 ? `Arquivo ${fIdx + 1}/${selectedFiles.length} (${file.name.slice(0, 26)}) · ` : '';

        setExtractStatus(`${filePrefix}Lendo páginas do PDF localmente...`);
        const sourceText = await extractTextFromPdfFile(file, (page, total) => {
          setExtractStatus(`${filePrefix}Página ${page} de ${total}...`);
        });

        if (sourceText.trim().length < 40) {
          if (selectedFiles.length === 1) {
            throw new Error(
              'Este PDF parece ser composto apenas por imagens escaneadas (sem camada de texto selecionável). Use o Modo Com IA (para PDFs escaneados até 3,5 MB) ou copie o texto com OCR.',
            );
          }
          continue;
        }

        const lupaCheck = parseLupaMaterialFromText(sourceText, file.name);
        // Check whether this PDF is purely a LUPA Gabarito (no A/B/C/D options) vs a full Exam PDF
        const hasAlternatives = /\n[ \t]*[A-D]\s*\)/i.test(sourceText) && /\n[ \t]*B\s*\)/i.test(sourceText);
        const isStandaloneLupa = lupaCheck.isLupaMaterial && !hasAlternatives;

        if (isStandaloneLupa) {
          autoDetectedLupaFromDrop = lupaCheck;
          effectiveGabaritoText = `${effectiveGabaritoText}\n\n${sourceText}`.trim();
          setGabaritoText(sourceText);
          setDetectedLupaMaterial(lupaCheck);
          setLupaTargetKey((prev) => prev || pickBestLupaTarget(lupaCheck));
        }

        fileTexts.push({ file, text: sourceText, isStandaloneLupa, lupaParsed: lupaCheck.isLupaMaterial ? lupaCheck : undefined });
      }

      const examFiles = fileTexts.filter((ft) => !ft.isStandaloneLupa);

      // Standalone Método LUPA PDF uploaded by itself! Switch cleanly to LUPA preview & applicator mode
      if (examFiles.length === 0 && autoDetectedLupaFromDrop) {
        setExtracted([]);
        setExamEdition(autoDetectedLupaFromDrop.examEdition || examEdition);
        setYear(autoDetectedLupaFromDrop.year || year);
        setInfoMsg(
          `Material no Método LUPA reconhecido automaticamente (${autoDetectedLupaFromDrop.title}): ${autoDetectedLupaFromDrop.items.length} questões comentadas com L · U · P · A e ${autoDetectedLupaFromDrop.quickGabarito.size || autoDetectedLupaFromDrop.items.length} gabaritos prontos para aplicar!`,
        );
        return;
      }

      for (let fIdx = 0; fIdx < examFiles.length; fIdx++) {
        if (cancelExtractionRef.current || combinedQuestions.length >= targetCap) break;
        const { file, text: sourceText } = examFiles[fIdx];
        const filePrefix =
          examFiles.length > 1 ? `Prova ${fIdx + 1}/${examFiles.length} (${file.name.slice(0, 26)}) · ` : '';

        setExtractStatus(`${filePrefix}Extraindo enunciados, alternativas A–D e gabarito...`);
        const remainingCap = Number.isFinite(targetCap)
          ? Math.max(1, targetCap - combinedQuestions.length)
          : 0;
        const result = parseOabQuestionsFromText(sourceText, {
          examEdition: examEdition.trim(),
          year,
          fileName: file.name,
          gabaritoText: effectiveGabaritoText,
          maxQuestions: remainingCap,
        });

        if (fIdx === 0) {
          firstEdition = autoDetectedLupaFromDrop?.examEdition || result.examEdition;
          firstYear = result.year;
          firstExamTitle = autoDetectedLupaFromDrop?.title || result.examTitle;
        }
        totalInFileDuplicates += result.duplicateInFileCount;
        totalLupaEnriched += result.lupaEnrichedCount || 0;
        if (examFiles.length === 1) {
          allSkipped.push(...result.skippedQuestionNumbers);
        }

        for (const q of result.questions) {
          if (combinedQuestions.length >= targetCap) break;
          const fp = normalizeQuestionFingerprint(q.statement);
          if (fp.length >= 20 && seenSession.has(fp)) {
            totalInFileDuplicates++;
            continue;
          }
          if (fp.length >= 20) seenSession.add(fp);

          const matchRef = fp.length >= 20 ? existingFingerprints.get(fp) : undefined;
          if (matchRef) totalDbDuplicates++;
          if (q.hasDetectedAnswer) totalDetectedAnswers++;

          combinedQuestions.push({
            ...q,
            questionNumber: examFiles.length > 1 ? combinedQuestions.length + 1 : q.questionNumber,
            isDuplicateInDb: Boolean(matchRef),
            duplicateSourceRef: matchRef,
            selected: !matchRef,
          });
        }
      }
    } else {
      const sourceText = rawText.trim();
      if (sourceText.length < 30) {
        setErrorMsg('Cole o texto das questões ou do gabarito Método LUPA (mínimo 30 caracteres).');
        return;
      }

      // Check if pasted text itself is a standalone Método LUPA document
      const pastedLupa = parseLupaMaterialFromText(sourceText);
      const hasAlternatives = /\n[ \t]*[A-D]\s*\)/i.test(sourceText) && /\n[ \t]*B\s*\)/i.test(sourceText);
      if (pastedLupa.isLupaMaterial && !hasAlternatives) {
        setDetectedLupaMaterial(pastedLupa);
        setLupaTargetKey((prev) => prev || pickBestLupaTarget(pastedLupa));
        setExtracted([]);
        setExamEdition(pastedLupa.examEdition || examEdition);
        setYear(pastedLupa.year || year);
        setInfoMsg(
          `Texto no Método LUPA reconhecido automaticamente: ${pastedLupa.items.length} questões comentadas (L · U · P · A) prontas para aplicar!`,
        );
        return;
      }

      setExtractStatus('Separando enunciados, alternativas A–D, disciplinas e gabarito...');
      const result = parseOabQuestionsFromText(sourceText, {
        examEdition: examEdition.trim(),
        year,
        fileName: `${examEdition.trim() || 'prova-oab'}.txt`,
        gabaritoText: effectiveGabaritoText,
        maxQuestions,
      });
      firstEdition = result.examEdition;
      firstYear = result.year;
      firstExamTitle = result.examTitle;
      totalInFileDuplicates = result.duplicateInFileCount;
      totalLupaEnriched += result.lupaEnrichedCount || 0;
      allSkipped.push(...result.skippedQuestionNumbers);

      for (const q of result.questions) {
        const fp = normalizeQuestionFingerprint(q.statement);
        const matchRef = fp.length >= 20 ? existingFingerprints.get(fp) : undefined;
        if (matchRef) totalDbDuplicates++;
        if (q.hasDetectedAnswer) totalDetectedAnswers++;
        combinedQuestions.push({
          ...q,
          isDuplicateInDb: Boolean(matchRef),
          duplicateSourceRef: matchRef,
          selected: !matchRef,
        });
      }
    }

    if (combinedQuestions.length === 0) {
      throw new Error(
        'Não foi possível identificar questões no formato A), B), C), D). Verifique se o PDF possui enunciados seguidos de 4 alternativas ou teste o Modo Com IA.',
      );
    }

    const finalEdition = firstEdition || examEdition.trim() || 'Exame OAB';
    const finalYear = firstYear || year;
    const filesLabel = selectedFiles.length > 1 ? ` (${selectedFiles.length} PDFs)` : '';

    setExtracted(combinedQuestions);
    setPreviewLimit(50);
    setSummaryText(
      `${combinedQuestions.length} questões extraídas diretamente${filesLabel} (modo local, sem API) referentes a ${finalEdition}${
        totalLupaEnriched > 0 ? ` · ${totalLupaEnriched} com comentário colorido no Método LUPA` : ''
      }.`,
    );
    setGabaritoNotes(
      combinedQuestions
        .map((q) => `Q${String(q.questionNumber).padStart(2, '0')}: ${q.correctOption}`)
        .join(' · ')
        .slice(0, 3900),
    );
    setExamEdition(finalEdition);
    setYear(finalYear);
    setMockTitle(firstExamTitle || `Simulado Oficial — ${finalEdition} (${finalYear})`);
    setMockDuration(
      combinedQuestions.length >= 60
        ? Math.min(1440, Math.max(300, Math.round(combinedQuestions.length * 3.75)))
        : Math.max(15, combinedQuestions.length * 4),
    );
    setCommentedTitle(
      totalLupaEnriched > 0
        ? `${finalEdition} — Prova Comentada (Método LUPA)`
        : `${finalEdition} — Prova Comentada`,
    );
    setExpandedIdx(0);

    const dupNotes: string[] = [];
    if (totalLupaEnriched > 0) {
      dupNotes.push(`${totalLupaEnriched} enriquecida(s) com Método LUPA (L·U·P·A)`);
    }
    if (totalDbDuplicates > 0) {
      dupNotes.push(`${totalDbDuplicates} já existente(s) no banco desmarcada(s) automaticamente`);
    }
    if (totalInFileDuplicates > 0) {
      dupNotes.push(`${totalInFileDuplicates} repetida(s) ignorada(s)`);
    }
    const dupSuffix = dupNotes.length > 0 ? ` · ${dupNotes.join(' · ')}` : '';

    const gapWarning =
      allSkipped.length > 0
        ? ` · Atenção: faltou extrair ${allSkipped
            .slice(0, 12)
            .map((n) => `Q${n}`)
            .join(', ')}${allSkipped.length > 12 ? '...' : ''}.`
        : '';

    setInfoMsg(
      `${combinedQuestions.length} questões extraídas localmente${filesLabel}${
        totalDetectedAnswers > 0 ? ` (${totalDetectedAnswers} com gabarito identificado)` : ''
      }${dupSuffix}${gapWarning}`,
    );
  };

  const handleExtractAi = async () => {
    const targetCap = maxQuestions > 0 ? maxQuestions : Number.POSITIVE_INFINITY;
    const workItems: Array<
      | { kind: 'text'; fileName: string; text: string }
      | { kind: 'pdfBase64'; fileName: string; file: File }
    > = [];

    if (inputMode === 'pdf') {
      if (selectedFiles.length === 0) {
        setErrorMsg('Selecione ao menos um arquivo PDF antes de extrair com IA.');
        return;
      }

      // Extract text locally in the browser first so ANY PDF size (50MB, 300+ pages, multiple files)
      // bypasses server upload limits and splits cleanly into fast AI batches!
      for (let fIdx = 0; fIdx < selectedFiles.length; fIdx++) {
        if (cancelExtractionRef.current) break;
        const file = selectedFiles[fIdx];
        const filePrefix = selectedFiles.length > 1 ? `Arquivo ${fIdx + 1}/${selectedFiles.length} · ` : '';
        setExtractStatus(`${filePrefix}Lendo texto de "${file.name.slice(0, 28)}" para dividir em lotes de IA...`);
        let extractedText = '';
        try {
          extractedText = await extractTextFromPdfFile(file, (page, total) => {
            setExtractStatus(`${filePrefix}Preparando página ${page} de ${total} para IA...`);
          });
        } catch {
          extractedText = '';
        }

        if (extractedText.trim().length >= 40) {
          const lupaCheck = parseLupaMaterialFromText(extractedText, file.name);
          const hasAlternatives = /\n[ \t]*[A-D]\s*\)/i.test(extractedText) && /\n[ \t]*B\s*\)/i.test(extractedText);
          if (lupaCheck.isLupaMaterial && !hasAlternatives) {
            setDetectedLupaMaterial(lupaCheck);
            setLupaTargetKey((prev) => prev || pickBestLupaTarget(lupaCheck));
            setGabaritoText(extractedText);
            continue;
          }
          const chunks = splitTextIntoAiChunks(extractedText, 16000);
          chunks.forEach((chunk) => {
            workItems.push({ kind: 'text', fileName: file.name, text: chunk });
          });
        } else {
          // Scanned image PDF fallback (direct multimodal upload up to 3.5 MB)
          if (file.size > 3.5 * 1024 * 1024) {
            throw new Error(
              `O arquivo "${file.name}" parece ser um PDF escaneado (imagem) acima de 3,5 MB. Divida-o em partes menores ou use um PDF com texto selecionável.`,
            );
          }
          workItems.push({ kind: 'pdfBase64', fileName: file.name, file });
        }
      }
    } else {
      const trimmed = rawText.trim();
      if (trimmed.length < 30) {
        setErrorMsg('Cole o texto das questões ou do gabarito Método LUPA (mínimo 30 caracteres).');
        return;
      }
      const pastedLupa = parseLupaMaterialFromText(trimmed);
      const hasAlternatives = /\n[ \t]*[A-D]\s*\)/i.test(trimmed) && /\n[ \t]*B\s*\)/i.test(trimmed);
      if (pastedLupa.isLupaMaterial && !hasAlternatives) {
        setDetectedLupaMaterial(pastedLupa);
        setLupaTargetKey((prev) => prev || pickBestLupaTarget(pastedLupa));
        setExtracted([]);
        setInfoMsg(
          `Texto no Método LUPA reconhecido automaticamente: ${pastedLupa.items.length} questões comentadas (L · U · P · A) prontas para aplicar!`,
        );
        return;
      }
      const chunks = splitTextIntoAiChunks(trimmed, 16000);
      chunks.forEach((chunk) => {
        workItems.push({
          kind: 'text',
          fileName: `${examEdition.trim() || 'prova-oab'}.txt`,
          text: chunk,
        });
      });
    }

    if (workItems.length === 0) {
      if (detectedLupaMaterial?.isLupaMaterial || isLupaMaterialText(gabaritoText)) {
        const parsed = detectedLupaMaterial?.isLupaMaterial
          ? detectedLupaMaterial
          : parseLupaMaterialFromText(gabaritoText);
        if (parsed.isLupaMaterial) {
          setDetectedLupaMaterial(parsed);
          setLupaTargetKey((prev) => prev || pickBestLupaTarget(parsed));
          setExtracted([]);
          setInfoMsg(
            `Material no Método LUPA reconhecido automaticamente (${parsed.title}): ${parsed.items.length} questões comentadas (L · U · P · A) prontas para aplicar!`,
          );
          return;
        }
      }
      throw new Error('Nenhum conteúdo legível encontrado para enviar à IA.');
    }

    const seenInAi = new Set<string>();
    const items: ExtractedQuestion[] = [];
    let dbDuplicateCount = 0;
    let inBatchDuplicateCount = 0;
    let failedBatches = 0;
    let lastErrorMessage = '';
    let detectedEdition = examEdition.trim();
    let detectedYear = year;
    let detectedTitle = '';

    for (let batchIdx = 0; batchIdx < workItems.length; batchIdx++) {
      if (cancelExtractionRef.current || items.length >= targetCap) break;

      const work = workItems[batchIdx];
      const remaining = Number.isFinite(targetCap) ? Math.max(1, targetCap - items.length) : 80;
      const batchMax = Math.min(80, remaining);

      setExtractStatus(
        `Lote ${batchIdx + 1} de ${workItems.length} com IA${
          items.length > 0 ? ` — ${items.length} questões extraídas até agora...` : '...'
        }`,
      );

      const payload: Record<string, unknown> = {
        examEdition: examEdition.trim(),
        year,
        maxQuestions: batchMax,
        generateComments,
        gabaritoText: gabaritoText.trim() || undefined,
        fileName: work.fileName,
      };

      if (work.kind === 'pdfBase64') {
        payload.pdfBase64 = await fileToBase64(work.file);
      } else {
        payload.rawText = work.text;
      }

      try {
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
          // Non-recoverable config/auth errors abort immediately
          if (res.status === 401 || res.status === 403 || res.status === 503) {
            throw new Error(data.error || 'Falha de autenticação ou configuração da API de IA.');
          }
          failedBatches++;
          lastErrorMessage = data.error || `Lote ${batchIdx + 1} sem questões legíveis.`;
          continue;
        }

        if (!detectedTitle && data.examTitle) detectedTitle = data.examTitle;
        if (batchIdx === 0 && data.examEdition) detectedEdition = data.examEdition;
        if (batchIdx === 0 && data.year) detectedYear = data.year;

        (data.questions || []).forEach((q) => {
          if (items.length >= targetCap) return;
          const fp = normalizeQuestionFingerprint(q.statement);
          if (fp.length >= 20 && seenInAi.has(fp)) {
            inBatchDuplicateCount++;
            return;
          }
          if (fp.length >= 20) seenInAi.add(fp);
          const matchRef = fp.length >= 20 ? existingFingerprints.get(fp) : undefined;
          if (matchRef) dbDuplicateCount++;
          items.push({
            ...q,
            questionNumber: items.length + 1,
            hasDetectedAnswer: true,
            isDuplicateInDb: Boolean(matchRef),
            duplicateSourceRef: matchRef,
            selected: !matchRef,
          });
        });
      } catch (batchErr: unknown) {
        const msg = batchErr instanceof Error ? batchErr.message : 'Erro de rede no lote de IA.';
        // Abort immediately if API key missing or unauthorized and nothing extracted yet
        if (items.length === 0 && (msg.includes('GEMINI_API_KEY') || msg.includes('Autenticação') || msg.includes('Administrador'))) {
          throw batchErr;
        }
        failedBatches++;
        lastErrorMessage = msg;
      }
    }

    if (items.length === 0) {
      throw new Error(lastErrorMessage || 'Nenhuma questão foi identificada neste material.');
    }

    const finalEdition = detectedEdition || examEdition.trim() || 'Exame OAB';
    const finalYear = detectedYear || year;

    setExtracted(items);
    setPreviewLimit(50);
    setSummaryText(
      `${items.length} questões extraídas e estruturadas automaticamente via IA em ${workItems.length} lote(s).`,
    );
    setGabaritoNotes(
      items
        .map((q) => `Q${String(q.questionNumber).padStart(2, '0')}: ${q.correctOption}`)
        .join(' · ')
        .slice(0, 3900),
    );
    setExamEdition(finalEdition);
    setYear(finalYear);
    setMockTitle(detectedTitle || `Simulado — ${finalEdition} (${finalYear})`);
    setMockDuration(
      items.length >= 60
        ? Math.min(1440, Math.max(300, Math.round(items.length * 3.75)))
        : Math.max(15, items.length * 4),
    );
    setCommentedTitle(`${finalEdition} — Prova Comentada`);
    setExpandedIdx(0);

    const notes: string[] = [];
    if (workItems.length > 1) notes.push(`${workItems.length} lotes processados`);
    if (dbDuplicateCount > 0) notes.push(`${dbDuplicateCount} repetida(s) no banco desmarcada(s)`);
    if (inBatchDuplicateCount > 0) notes.push(`${inBatchDuplicateCount} duplicada(s) ignorada(s)`);
    if (cancelExtractionRef.current) notes.push('extração pausada pelo administrador');
    if (failedBatches > 0) notes.push(`${failedBatches} lote(s) ignorado(s) por falha temporária`);

    setInfoMsg(
      `${items.length} questões extraídas com IA${notes.length > 0 ? ` · ${notes.join(' · ')}` : ''}`,
    );
  };

  const handleExtract = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    cancelExtractionRef.current = false;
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
      cancelExtractionRef.current = false;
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
        if (auto80Mode && distributeQuestionsIntoAuto80Mocks) {
          setPublishProgress('Organizando automaticamente em Simulados de 80 questões (5h)...');
          const distResult = await distributeQuestionsIntoAuto80Mocks(savedIds, {
            baseTitle: mockTitle.trim() || `Simulado Oficial — ${examEdition}`,
            category: mockCategory,
            examEdition: examEdition.trim().slice(0, 60),
            year,
            isFree,
            durationMinutes: Math.max(10, Math.min(1440, Number(mockDuration) || 300)),
          });
          createdArtifacts.push(distResult.summaryMessage);
        } else {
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
              setErrorMsg(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md font-semibold transition-colors cursor-pointer ${
              engineMode === 'ai'
                ? 'bg-[#0B1B3A] text-white'
                : 'text-slate-600 hover:text-[#0B1B3A]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F5C443]" />
            Com IA em Lotes (Ilimitado · Com Comentários)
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
            Arquivo(s) PDF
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
          {/* Multi-Exam PDF Picker */}
          <div className="flex flex-col border-2 border-dashed border-slate-300 hover:border-[#0B1B3A] rounded-xl p-4 bg-white transition-colors">
            <label className="flex flex-col items-center justify-center py-2 cursor-pointer text-center">
              <Upload className="w-6 h-6 text-[#0B1B3A] mb-1.5" />
              <span className="text-sm font-semibold text-[#0B1B3A]">
                {selectedFiles.length === 0
                  ? isSimuladoMode
                    ? '1. Selecionar PDF(s) do Simulado / Prova OAB'
                    : '1. Selecionar 1 ou vários PDFs de Provas / Apostilas'
                  : `${selectedFiles.length} PDF(s) selecionado(s) · Adicionar mais`}
              </span>
              <span className="text-xs text-slate-500 mt-1">
                {selectedFiles.length > 0
                  ? `${totalSizeMb.toFixed(2)} MB no total · ${
                      engineMode === 'local'
                        ? 'Leitura 100% local sem limite de tamanho ou questões'
                        : 'Divisão automática em lotes para IA (sem limite de páginas)'
                    }`
                  : 'Aceita vários arquivos de uma vez (1 ou 2 colunas, apostilas gigantes ou provas FGV)'}
              </span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleFilesChange(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
            {selectedFiles.length > 0 && (
              <div className="mt-2 pt-2 border-t border-slate-100 space-y-1 max-h-28 overflow-y-auto">
                {selectedFiles.map((file, idx) => (
                  <div
                    key={`${file.name}_${file.size}_${idx}`}
                    className="flex items-center justify-between gap-2 text-[11px] bg-slate-50 rounded-md px-2.5 py-1 border border-slate-200/70"
                  >
                    <span className="truncate font-medium text-[#0B1B3A]">{file.name}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-slate-500 tabular-nums">
                        {(file.size / (1024 * 1024)).toFixed(2)} MB
                      </span>
                      <button
                        type="button"
                        onClick={() => removeSelectedFile(idx)}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        aria-label={`Remover ${file.name}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Optional Gabarito / Método LUPA PDF or Text */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0B1B3A] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#D4A017]" />
                2. Gabarito ou PDF Método LUPA (Opcional)
              </span>
              <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 text-[11px] font-semibold text-[#0B1B3A] hover:bg-slate-50 cursor-pointer">
                <FileCheck2 className="w-3.5 h-3.5 text-emerald-700" />
                {gabaritoFile ? gabaritoFile.name.slice(0, 18) : 'Enviar PDF Gabarito / LUPA'}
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
              onChange={(e) => {
                const val = e.target.value;
                setGabaritoText(val);
                if (isLupaMaterialText(val)) {
                  const parsed = parseLupaMaterialFromText(val);
                  if (parsed.isLupaMaterial) {
                    setDetectedLupaMaterial(parsed);
                    setLupaTargetKey((prev) => prev || pickBestLupaTarget(parsed));
                  }
                }
              }}
              placeholder="Envie um PDF de Gabarito Comentado no Método LUPA (ex.: Q1 · Ética · L/U/P/A) ou cole o gabarito simples (1-A 2-C 3-D...). Reconhecimento LUPA é automático!"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs font-mono focus:outline-none focus:bg-white focus:border-[#0B1B3A]"
            />
            {detectedLupaMaterial?.isLupaMaterial && (
              <div className="rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1.5 text-[11px] text-blue-950 flex items-center justify-between gap-2">
                <span>
                  <strong>Método LUPA reconhecido:</strong> {detectedLupaMaterial.items.length} comentários L·U·P·A (
                  {detectedLupaMaterial.title})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDetectedLupaMaterial(null);
                    setGabaritoFile(null);
                    setGabaritoText('');
                  }}
                  className="text-blue-700 hover:text-red-700 font-semibold cursor-pointer shrink-0"
                >
                  Limpar
                </button>
              </div>
            )}
            {extracted.length > 0 && gabaritoText.trim().length > 0 && (
              <button
                type="button"
                onClick={() => applyGabaritoMap(parseGabaritoText(gabaritoText))}
                className="self-end px-3 py-1.5 rounded-md bg-emerald-700 text-white text-[11px] font-semibold hover:bg-emerald-800 cursor-pointer"
              >
                {detectedLupaMaterial?.isLupaMaterial
                  ? `Aplicar Método LUPA nas ${extracted.length} questões abaixo`
                  : `Aplicar Gabarito nas ${extracted.length} questões abaixo`}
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
            <option value={0}>Ilimitado (todas do(s) PDF(s))</option>
            <option value={40}>Até 40 questões</option>
            <option value={80}>Até 80 questões</option>
            <option value={200}>Até 200 questões</option>
            <option value={500}>Até 500 questões</option>
            <option value={1000}>Até 1.000 questões</option>
            <option value={2000}>Até 2.000 questões</option>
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
              ? 'Processamento 100% no navegador: aceita múltiplos PDFs sem limite de tamanho ou questões.'
              : 'Lê o PDF no navegador e envia em lotes automáticos para a IA — extrai provas inteiras e apostilas grandes sem limite.')}
        </span>
        <div className="flex items-center gap-2">
          {extracting && (
            <button
              type="button"
              onClick={() => {
                cancelExtractionRef.current = true;
              }}
              className="px-3.5 py-2.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold cursor-pointer"
            >
              Parar e manter extraídas
            </button>
          )}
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
                Extrair Questões (Sem API)
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-[#F5C443]" />
                Extrair em Lotes com IA
              </>
            )}
          </button>
        </div>
      </div>

      {/* Standalone Método LUPA Material Preview & 1-Click Applicator */}
      {detectedLupaMaterial?.isLupaMaterial && extracted.length === 0 && (
        <div className="border-t border-slate-200 pt-5 space-y-4">
          <div className="rounded-xl border-2 border-[#2563EB]/30 bg-gradient-to-r from-[#EFF6FF] via-white to-[#ECFDF5] p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0B1B3A] text-[#EAB308] text-[10px] font-extrabold tracking-wider uppercase">
                    Método LUPA Reconhecido
                  </span>
                  <span className="text-xs font-bold text-[#0B1B3A]">
                    {detectedLupaMaterial.title} · {detectedLupaMaterial.items.length} questões comentadas (L · U · P · A)
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  O sistema identificou automaticamente os 4 blocos coloridos (<strong>L</strong> Comando ·{' '}
                  <strong>U</strong> Armadilhas · <strong>P</strong> Fato x Ruído · <strong>A</strong> Base Legal) e o
                  gabarito oficial. Vincule agora a um Simulado já cadastrado ou envie também o PDF dos enunciados no
                  campo 1 para importar tudo junto!
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-[#0B1B3A] mb-1">
                  Aplicar Gabarito + Comentários LUPA em qual Simulado ou Edição já existente?
                </label>
                <select
                  value={lupaTargetKey}
                  onChange={(e) => setLupaTargetKey(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0B1B3A]"
                >
                  <option value="">— Apenas registrar em Provas Comentadas (sem alterar questões) —</option>
                  {lupaTargetOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0B1B3A] pb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={lupaCreateCommented}
                  onChange={(e) => setLupaCreateCommented(e.target.checked)}
                />
                Registrar em Provas Comentadas
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs text-slate-600">
                {publishProgress ||
                  (lupaTargetKey
                    ? 'Ao aplicar, todas as questões vinculadas exibirão o card colorido L · U · P · A na correção dos alunos.'
                    : 'Dica: você também pode adicionar o PDF dos enunciados acima e clicar em "Extrair Questões" para unir tudo.')}
              </span>
              <button
                type="button"
                disabled={applyingLupa || (!lupaTargetKey && !lupaCreateCommented)}
                onClick={() => void handleApplyStandaloneLupa()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#EAB308] hover:bg-[#FACC15] text-[#0B1B3A] text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {applyingLupa ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Aplicando Método LUPA...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Aplicar Material Método LUPA ({detectedLupaMaterial.items.length} questões)
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 4-Color LUPA Cards Preview */}
          <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
            {detectedLupaMaterial.items.slice(0, lupaPreviewLimit).map((item) => (
              <LupaCommentaryCard
                key={item.questionNumber}
                lupaBlocks={item.lupa}
                headerLabel={`Q${String(item.questionNumber).padStart(2, '0')} · ${item.discipline}`}
                answerBadge={`Gabarito: ${item.correctOption}`}
                compact
              />
            ))}
            {detectedLupaMaterial.items.length > lupaPreviewLimit && (
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setLupaPreviewLimit((n) => n + 20)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#0B1B3A] hover:bg-slate-50 cursor-pointer"
                >
                  Ver mais 20 ({lupaPreviewLimit} de {detectedLupaMaterial.items.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLupaPreviewLimit(detectedLupaMaterial.items.length)}
                  className="px-3.5 py-1.5 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] cursor-pointer"
                >
                  Ver todas ({detectedLupaMaterial.items.length})
                </button>
              </div>
            )}
          </div>
        </div>
      )}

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
                      {parseStructuredLupaExplanation(q.explanation) ? (
                        <LupaCommentaryCard
                          explanation={q.explanation}
                          headerLabel={`Q${String(q.questionNumber).padStart(2, '0')} · ${q.discipline} · Método LUPA`}
                          answerBadge={`Gabarito: ${q.correctOption}`}
                          compact
                        />
                      ) : (
                        <div className="rounded-md bg-[#FEFCE8] border border-amber-200 p-2.5 space-y-1 text-slate-800">
                          <p>
                            <strong>Fundamentação:</strong> {q.legalBasis} · <strong>{q.lawArticle}</strong>
                          </p>
                          <p>
                            <strong>Comentário:</strong> {q.explanation}
                          </p>
                        </div>
                      )}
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
                Criar Simulados automaticamente com estas questões
              </label>
              {createMock && (
                <div className="space-y-2">
                  {distributeQuestionsIntoAuto80Mocks && (
                    <label className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2 text-[11px] text-emerald-950 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={auto80Mode}
                        onChange={(e) => {
                          setAuto80Mode(e.target.checked);
                          if (e.target.checked) setMockDuration(300);
                        }}
                        className="mt-0.5"
                      />
                      <span>
                        <strong>Modo Automático 80 questões (5h):</strong> completa qualquer simulado pendente até 80q,
                        publica simulados cheios de 80q e reserva as sobras para o próximo simulado.
                      </span>
                    </label>
                  )}
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={mockTitle}
                      onChange={(e) => setMockTitle(e.target.value)}
                      placeholder="Título base do simulado"
                      className="col-span-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      min={10}
                      max={1440}
                      value={mockDuration}
                      onChange={(e) => setMockDuration(Number(e.target.value))}
                      placeholder="Min"
                      title="Duração em minutos (ex.: 300 = 5h oficial OAB)"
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
