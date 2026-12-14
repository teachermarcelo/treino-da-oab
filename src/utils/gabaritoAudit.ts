import type { MockExam, Question } from '../types/oab';
import {
  normalizeQuestionFingerprint,
  parseGabaritoText,
  parseOabQuestionsFromText,
} from './oabPdfParser';
import { parseLupaMaterialFromText, parseStructuredLupaExplanation } from './lupaMaterialParser';

export type AuditSeverity = 'error' | 'warning' | 'info';

export interface AuditFlag {
  code:
    | 'comment_conflict'
    | 'duplicate_conflict'
    | 'duplicate_exact'
    | 'placeholder_explanation'
    | 'bad_alternatives'
    | 'unpublished'
    | 'pending_review';
  severity: AuditSeverity;
  label: string;
  detail: string;
  suggestedOption?: 'A' | 'B' | 'C' | 'D';
}

export interface QuestionAuditResult {
  questionId: string;
  flags: AuditFlag[];
  hasError: boolean;
  hasWarning: boolean;
  mockNames: string[];
  mockIds: string[];
  suggestedOption?: 'A' | 'B' | 'C' | 'D';
}

export interface PendingAuditChange {
  questionId: string;
  existing: Question;
  matchedBy: 'id' | 'fingerprint' | 'position';
  action: 'update' | 'delete';
  selected: boolean;
  sourceNote: string;
  affectedMocks: string[];
  changes: Array<{
    field: string;
    label: string;
    before: string;
    after: string;
  }>;
  updatedPayload: Omit<Question, 'createdAt' | 'updatedAt'>;
}

export interface IncomingMaterialDiagnostic {
  sourceKind: 'json' | 'csv' | 'lupa' | 'exam_text' | 'gabarito_key';
  totalIncoming: number;
  matchedExistingCount: number;
  unmatchedCount: number;
  gabaritoDiffCount: number;
  explanationDiffCount: number;
  statusDiffCount: number;
  deleteCount: number;
  identicalCount: number;
  affectedMockNames: string[];
  summaryHeadline: string;
  changes: PendingAuditChange[];
}

const VALID_OPTIONS = new Set<'A' | 'B' | 'C' | 'D'>(['A', 'B', 'C', 'D']);

function normalizeOption(val: unknown): 'A' | 'B' | 'C' | 'D' | null {
  if (typeof val !== 'string') return null;
  const ch = val.trim().toUpperCase().replace(/[^A-D]/g, '');
  if (ch.length === 1 && VALID_OPTIONS.has(ch as 'A' | 'B' | 'C' | 'D')) {
    return ch as 'A' | 'B' | 'C' | 'D';
  }
  return null;
}

function parseBoolLoose(val: unknown, fallback: boolean): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (['sim', 's', 'true', '1', 'yes', 'publicada', 'ativo', 'ativa'].includes(s)) return true;
    if (['nao', 'não', 'n', 'false', '0', 'no', 'oculta', 'rascunho', 'despublicada'].includes(s)) return false;
  }
  return fallback;
}

/**
 * Inspects commentary text to see if it explicitly declares a specific answer letter (e.g., "Gabarito oficial: Alternativa C").
 */
function detectExplicitLetterInExplanation(explanation: string): 'A' | 'B' | 'C' | 'D' | null {
  if (!explanation || explanation.length < 8) return null;
  // Ignore structured LUPA where L/U/P/A are section labels, not alternative letters
  const parsedLupa = parseStructuredLupaExplanation(explanation);
  const textToScan = parsedLupa ? parsedLupa.A : explanation;

  const patterns = [
    /(?:gabarito(?:\s+oficial)?|resposta(?:\s+correta)?|alternativa\s+correta)\s*[:\-–—]?\s*(?:alternativa\s+|letra\s+)?\(?([ABCD])\)?(?=[\s.,;!?)\n]|$)/i,
    /(?:portanto|logo|assim),?\s+(?:a\s+)?(?:alternativa|letra|op[çc][ãa]o)\s+correta\s+[ée]\s+(?:a\s+)?\(?([ABCD])\)?(?=[\s.,;!?)\n]|$)/i,
    /(?:→|->)\s*(?:resposta|gabarito|alternativa|letra)\s+\(?([ABCD])\)?(?=[\s.,;!?)\n]|$)/i,
  ];

  for (const rx of patterns) {
    const m = rx.exec(textToScan);
    if (m?.[1]) {
      return m[1].toUpperCase() as 'A' | 'B' | 'C' | 'D';
    }
  }
  return null;
}

/**
 * Audits the entire question bank in milliseconds and maps every question to its flags and linked Simulados.
 */
export function auditQuestionBank(
  questions: Question[],
  mockExams: MockExam[],
): {
  byId: Map<string, QuestionAuditResult>;
  stats: {
    total: number;
    withErrors: number;
    withWarnings: number;
    commentConflicts: number;
    duplicateConflicts: number;
    unpublishedCount: number;
    pendingReviewCount: number;
    reviewedCleanCount: number;
  };
} {
  // 1. Map questionId -> mockExams that reference it
  const mocksByQ = new Map<string, MockExam[]>();
  mockExams.forEach((m) => {
    m.questionIds.forEach((qid) => {
      const list = mocksByQ.get(qid) || [];
      list.push(m);
      mocksByQ.set(qid, list);
    });
  });

  // 2. Group by normalized statement fingerprint to catch duplicates AND conflicting-answer duplicates
  const fpGroups = new Map<string, Question[]>();
  questions.forEach((q) => {
    const fp = normalizeQuestionFingerprint(q.statement);
    if (fp.length < 20) return;
    const list = fpGroups.get(fp) || [];
    list.push(q);
    fpGroups.set(fp, list);
  });

  const byId = new Map<string, QuestionAuditResult>();
  let withErrors = 0;
  let withWarnings = 0;
  let commentConflicts = 0;
  let duplicateConflicts = 0;
  let unpublishedCount = 0;
  let pendingReviewCount = 0;
  let reviewedCleanCount = 0;

  for (const q of questions) {
    const flags: AuditFlag[] = [];
    let suggestedOption: 'A' | 'B' | 'C' | 'D' | undefined;

    // Check 1: Commentary explicitly states a different letter than correctOption
    const explicitInComment = detectExplicitLetterInExplanation(q.explanation || '');
    if (explicitInComment && explicitInComment !== q.correctOption) {
      suggestedOption = explicitInComment;
      commentConflicts++;
      flags.push({
        code: 'comment_conflict',
        severity: 'error',
        label: `Conflito: Comentário cita ${explicitInComment} (salvo ${q.correctOption})`,
        detail: `O texto do comentário menciona a alternativa ${explicitInComment}, mas o gabarito salvo está como ${q.correctOption}.`,
        suggestedOption: explicitInComment,
      });
    }

    // Check 2: Duplicate questions in the bank (especially with DIFFERENT gabaritos!)
    const fp = normalizeQuestionFingerprint(q.statement);
    const group = fp.length >= 20 ? fpGroups.get(fp) : undefined;
    if (group && group.length > 1) {
      const distinctAnswers = Array.from(new Set(group.map((g) => g.correctOption)));
      if (distinctAnswers.length > 1) {
        duplicateConflicts++;
        flags.push({
          code: 'duplicate_conflict',
          severity: 'error',
          label: `Repetida com gabaritos conflitantes (${distinctAnswers.join(' vs ')})`,
          detail: `Existem ${group.length} cópias desta questão no banco com gabaritos diferentes (${distinctAnswers.join(', ')}).`,
        });
      } else {
        flags.push({
          code: 'duplicate_exact',
          severity: 'warning',
          label: `Repetida no banco (${group.length}x)`,
          detail: `Enunciado idêntico encontrado ${group.length} vezes no banco.`,
        });
      }
    }

    // Check 3: Defective / empty / duplicate alternatives
    const alts = Array.isArray(q.alternatives) ? q.alternatives : [];
    const altTexts = alts.map((a) => (a.text || '').trim());
    const emptyAlt = alts.length !== 4 || altTexts.some((t) => t.length < 3);
    const dupAlt = new Set(altTexts.map((t) => t.toLowerCase())).size < altTexts.length;
    if (emptyAlt || dupAlt) {
      flags.push({
        code: 'bad_alternatives',
        severity: 'error',
        label: emptyAlt ? 'Alternativa vazia/incompleta' : 'Alternativas duplicadas',
        detail: emptyAlt
          ? 'Uma ou mais alternativas (A–D) está vazia ou muito curta.'
          : 'Duas ou mais alternativas possuem texto idêntico.',
      });
    }

    // Check 4: Generic / placeholder / unconfirmed explanation
    const exp = (q.explanation || '').trim();
    const isPlaceholder =
      exp.length < 35 ||
      /selecione ou aplique o gabarito|coment[aá]rio em revis[ãa]o|a definir/i.test(exp);
    if (isPlaceholder) {
      flags.push({
        code: 'placeholder_explanation',
        severity: 'warning',
        label: 'Sem comentário confirmado',
        detail: 'Comentário genérico ou curto — recomenda-se conferir o gabarito antes de manter publicada.',
      });
    }

    // Check 5: Unpublished (hidden from students)
    if (!q.published) {
      unpublishedCount++;
      flags.push({
        code: 'unpublished',
        severity: 'info',
        label: 'Não publicada (oculta)',
        detail: 'Esta questão está em rascunho e não aparece para os alunos.',
      });
    }

    // Check 6: Pending review
    if (q.reviewStatus !== 'revisada') {
      pendingReviewCount++;
      flags.push({
        code: 'pending_review',
        severity: 'info',
        label: 'Pendente de revisão',
        detail: `Status editorial atual: ${q.reviewStatus || 'rascunho'}.`,
      });
    }

    const hasError = flags.some((f) => f.severity === 'error');
    const hasWarning = flags.some((f) => f.severity === 'warning');
    if (hasError) withErrors++;
    else if (hasWarning) withWarnings++;
    else if (q.published && q.reviewStatus === 'revisada') reviewedCleanCount++;

    const linkedMocks = mocksByQ.get(q.id) || [];
    byId.set(q.id, {
      questionId: q.id,
      flags,
      hasError,
      hasWarning,
      mockNames: linkedMocks.map((m) => m.title),
      mockIds: linkedMocks.map((m) => m.id),
      suggestedOption,
    });
  }

  return {
    byId,
    stats: {
      total: questions.length,
      withErrors,
      withWarnings,
      commentConflicts,
      duplicateConflicts,
      unpublishedCount,
      pendingReviewCount,
      reviewedCleanCount,
    },
  };
}

/**
 * Generates an RFC-4180 CSV cell safely escaped.
 */
function csvCell(value: unknown): string {
  const str = String(value ?? '').replace(/\r\n/g, '\n');
  if (/[;"\n,]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Triggers a browser file download cleanly without popups.
 */
export function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Exports questions to UTF-8 BOM CSV (semicolon-delimited for Brazilian Excel/LibreOffice/Sheets).
 * Preserves exact Firestore `id` so editing & re-uploading updates Banco + Simulados cleanly with zero duplicates.
 */
export function buildAuditCsv(
  questions: Question[],
  auditById: Map<string, QuestionAuditResult>,
): string {
  const header = [
    'id',
    'numero',
    'simulados',
    'edicao',
    'ano',
    'disciplina',
    'assunto',
    'gabarito',
    'publicada',
    'status_revisao',
    'enunciado',
    'alt_A',
    'alt_B',
    'alt_C',
    'alt_D',
    'artigo',
    'base_legal',
    'comentario',
    'alertas_sistema',
    'remover',
  ].join(';');

  const rows = questions.map((q, idx) => {
    const info = auditById.get(q.id);
    const getAlt = (letter: 'A' | 'B' | 'C' | 'D') =>
      q.alternatives.find((a) => a.letter === letter)?.text || '';
    return [
      csvCell(q.id),
      csvCell(idx + 1),
      csvCell(info?.mockNames.join(' | ') || ''),
      csvCell(q.examNumber || ''),
      csvCell(q.year),
      csvCell(q.discipline),
      csvCell(q.subject),
      csvCell(q.correctOption),
      csvCell(q.published ? 'SIM' : 'NAO'),
      csvCell(q.reviewStatus || 'revisada'),
      csvCell(q.statement),
      csvCell(getAlt('A')),
      csvCell(getAlt('B')),
      csvCell(getAlt('C')),
      csvCell(getAlt('D')),
      csvCell(q.lawArticle || ''),
      csvCell(q.legalBasis || ''),
      csvCell(q.explanation || ''),
      csvCell(info?.flags.map((f) => f.label).join(' | ') || 'OK'),
      csvCell(''),
    ].join(';');
  });

  return '\uFEFF' + [header, ...rows].join('\r\n');
}

/**
 * Exports questions to editable JSON preserving exact Firestore `id` and audit hints.
 */
export function buildAuditJson(
  questions: Question[],
  auditById: Map<string, QuestionAuditResult>,
): string {
  const payload = questions.map((q, idx) => {
    const info = auditById.get(q.id);
    return {
      id: q.id,
      numero: idx + 1,
      simulados: info?.mockNames || [],
      examNumber: q.examNumber || '',
      year: q.year,
      discipline: q.discipline,
      subject: q.subject,
      correctOption: q.correctOption,
      published: q.published,
      reviewStatus: q.reviewStatus || 'revisada',
      statement: q.statement,
      alternatives: q.alternatives,
      lawArticle: q.lawArticle,
      legalBasis: q.legalBasis,
      explanation: q.explanation,
      _alertas: info?.flags.map((f) => f.label) || [],
    };
  });
  return JSON.stringify(payload, null, 2);
}

/**
 * Builds a ready-to-paste Legal Audit Package for external AIs (IA Muse, Claude, ChatGPT, Gemini).
 * Instructs the AI to verify every question against Brazilian legislation and return ONLY the JSON corrections.
 */
export function buildExternalAiMusePackage(
  questions: Question[],
  batchNumber: number,
  totalBatches: number,
  scopeLabel: string,
): string {
  const compactQuestions = questions.map((q, idx) => ({
    id: q.id,
    n: idx + 1,
    disciplina: q.discipline,
    gabaritoAtual: q.correctOption,
    enunciado: q.statement,
    A: q.alternatives.find((a) => a.letter === 'A')?.text || '',
    B: q.alternatives.find((a) => a.letter === 'B')?.text || '',
    C: q.alternatives.find((a) => a.letter === 'C')?.text || '',
    D: q.alternatives.find((a) => a.letter === 'D')?.text || '',
    artigoAtual: q.lawArticle,
  }));

  return `ATUE COMO PROFESSOR ESPECIALISTA SÊNIOR EM EXAME DA OAB (FGV) E AUDITOR DE GABARITOS JURÍDICOS.

TAREFA (Lote ${batchNumber}/${totalBatches} — ${scopeLabel} — ${questions.length} questões):
1. Resolva CADA questão abaixo de forma independente com base na legislação brasileira vigente (CF/88, EAOAB, Código de Ética, CC, CPC, CP, CPP, CLT, CTN, CDC, ECA, Lei 14.133/2021 e Súmulas STF/STJ/TST).
2. Compare sua resposta correta com o campo "gabaritoAtual".
3. Verifique também se há lei revogada/desatualizada, enunciado cortado ou alternativa defeituosa.
4. RETORNE APENAS UM ARRAY JSON VÁLIDO contendo SOMENTE as questões que PRECISAM de correção (ou [] se todas estiverem 100% certas).

FORMATO EXATO DA RESPOSTA (mantenha o campo "id" idêntico para sincronização automática no banco e simulados):
\`\`\`json
[
  {
    "id": "COPIE_O_ID_EXATO_DA_QUESTAO",
    "correctOption": "C",
    "motivo": "Explicação objetiva do porquê o gabaritoAtual está errado e a letra C é a correta.",
    "lawArticle": "CF, art. 53, §2º",
    "legalBasis": "Constituição Federal de 1988",
    "explanation": "Comentário jurídico corrigido e objetivo justificando a alternativa correta.",
    "published": true
  }
]
\`\`\`
(Se uma questão estiver irreparável/anulada/cortada, defina "published": false para ocultá-la dos alunos imediatamente.)

QUESTÕES PARA AUDITORIA:
${JSON.stringify(compactQuestions, null, 2)}`;
}

/**
 * RFC-4180 CSV parser supporting both ";" (Brazilian Excel) and "," delimiters, quotes, and multi-line cells.
 */
function parseCsvRows(raw: string): Record<string, string>[] {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  if (!text) return [];

  // Detect delimiter from first header line
  const firstLineEnd = text.indexOf('\n');
  const firstLine = firstLineEnd >= 0 ? text.slice(0, firstLineEnd) : text;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = semiCount >= commaCount ? ';' : ',';

  const rows: string[][] = [];
  let curRow: string[] = [];
  let curCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        curCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        curCell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        curRow.push(curCell);
        curCell = '';
      } else if (ch === '\n') {
        curRow.push(curCell);
        if (curRow.some((c) => c.trim().length > 0)) rows.push(curRow);
        curRow = [];
        curCell = '';
      } else {
        curCell += ch;
      }
    }
  }
  curRow.push(curCell);
  if (curRow.some((c) => c.trim().length > 0)) rows.push(curRow);

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) =>
    h
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, '_'),
  );

  return rows.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (cols[idx] ?? '').trim();
    });
    return obj;
  });
}

/**
 * Extracts a JSON array even when pasted directly from IA Muse / ChatGPT / Claude surrounded by markdown or prose.
 */
function tryExtractJsonArray(raw: string): Array<Record<string, unknown>> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const candidates: string[] = [trimmed];
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  let m: RegExpExecArray | null;
  while ((m = fenceRegex.exec(trimmed)) !== null) {
    candidates.push(m[1].trim());
  }

  // Also try slicing from first '[' to last ']'
  const firstBracket = trimmed.indexOf('[');
  const lastBracket = trimmed.lastIndexOf(']');
  if (firstBracket >= 0 && lastBracket > firstBracket) {
    candidates.push(trimmed.slice(firstBracket, lastBracket + 1));
  }

  for (const cand of candidates) {
    try {
      const parsed = JSON.parse(cand);
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
      }
      if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { corrections?: unknown }).corrections)) {
        return ((parsed as { corrections: unknown[] }).corrections).filter(
          (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'),
        );
      }
      if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { questions?: unknown }).questions)) {
        return ((parsed as { questions: unknown[] }).questions).filter(
          (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'),
        );
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

function buildUpdatedQuestionPayload(
  existing: Question,
  patch: Partial<Omit<Question, 'createdAt' | 'updatedAt'>>,
): Omit<Question, 'createdAt' | 'updatedAt'> {
  return {
    id: existing.id,
    discipline: patch.discipline ?? existing.discipline,
    subject: patch.subject ?? existing.subject,
    subsubject: patch.subsubject ?? existing.subsubject ?? '',
    board: patch.board ?? existing.board ?? 'FGV',
    examNumber: patch.examNumber ?? existing.examNumber ?? '',
    year: patch.year ?? existing.year,
    difficulty: patch.difficulty ?? existing.difficulty,
    questionType: patch.questionType ?? existing.questionType ?? 'Caso Concreto',
    reviewStatus: patch.reviewStatus ?? 'revisada',
    isFree: patch.isFree ?? existing.isFree,
    isDemo: patch.isDemo ?? Boolean(existing.isDemo),
    published: patch.published ?? existing.published,
    statement: patch.statement ?? existing.statement,
    alternatives: patch.alternatives ?? existing.alternatives,
    correctOption: patch.correctOption ?? existing.correctOption,
    explanation: patch.explanation ?? existing.explanation,
    wrongAlternativesAnalysis: patch.wrongAlternativesAnalysis ?? existing.wrongAlternativesAnalysis ?? '',
    legalBasis: patch.legalBasis ?? existing.legalBasis,
    lawArticle: patch.lawArticle ?? existing.lawArticle,
    jurisprudence: patch.jurisprudence ?? existing.jurisprudence ?? '',
    memoryTip: patch.memoryTip ?? existing.memoryTip ?? '',
    originReference: patch.originReference ?? existing.originReference ?? '',
    version: Number((existing.version || 1) + 1),
  };
}

/**
 * Universal Intelligent Material Analyzer for the "Revisão de Gabaritos" tab.
 * Recognizes:
 *  1) JSON replies from IA Muse / Claude / ChatGPT OR re-uploaded edited JSON backups
 *  2) Edited CSV spreadsheets from Excel / Google Sheets
 *  3) Método LUPA PDFs/text (matches against filtered Simulado/Edition)
 *  4) Repeated Exam PDFs/text (matches every question by statement fingerprint to detect answer mismatches without creating duplicates!)
 *  5) Official Gabarito answer keys (e.g. "1-B 2-C 3-D...") compared against currently scoped questions
 */
export function analyzeIncomingCorrectionMaterial(
  rawContent: string,
  fileName: string,
  allQuestions: Question[],
  scopedQuestions: Question[],
  mockExams: MockExam[],
): IncomingMaterialDiagnostic {
  const byId = new Map(allQuestions.map((q) => [q.id, q]));
  const byFingerprint = new Map<string, Question[]>();
  allQuestions.forEach((q) => {
    const fp = normalizeQuestionFingerprint(q.statement);
    if (fp.length >= 20) {
      const list = byFingerprint.get(fp) || [];
      list.push(q);
      byFingerprint.set(fp, list);
    }
  });

  const mocksByQ = new Map<string, string[]>();
  mockExams.forEach((m) => {
    m.questionIds.forEach((qid) => {
      const list = mocksByQ.get(qid) || [];
      list.push(m.title);
      mocksByQ.set(qid, list);
    });
  });

  const changes: PendingAuditChange[] = [];
  const seenChangeIds = new Set<string>();
  let sourceKind: IncomingMaterialDiagnostic['sourceKind'] = 'json';
  let totalIncoming = 0;
  let matchedExistingCount = 0;
  let unmatchedCount = 0;
  let identicalCount = 0;

  const pushCandidate = (
    existing: Question,
    matchedBy: PendingAuditChange['matchedBy'],
    patch: Partial<Omit<Question, 'createdAt' | 'updatedAt'>>,
    sourceNote: string,
    shouldDelete = false,
  ) => {
    if (seenChangeIds.has(existing.id)) return;
    matchedExistingCount++;

    if (shouldDelete) {
      seenChangeIds.add(existing.id);
      changes.push({
        questionId: existing.id,
        existing,
        matchedBy,
        action: 'delete',
        selected: true,
        sourceNote: sourceNote || 'Marcada para exclusão no arquivo enviado',
        affectedMocks: mocksByQ.get(existing.id) || [],
        changes: [{ field: 'delete', label: 'Ação', before: 'Ativa no banco', after: 'REMOVER DO BANCO + SIMULADOS' }],
        updatedPayload: buildUpdatedQuestionPayload(existing, {}),
      });
      return;
    }

    const fieldDiffs: PendingAuditChange['changes'] = [];
    if (patch.correctOption && patch.correctOption !== existing.correctOption) {
      fieldDiffs.push({
        field: 'correctOption',
        label: 'Gabarito',
        before: existing.correctOption,
        after: patch.correctOption,
      });
    }
    if (typeof patch.published === 'boolean' && patch.published !== existing.published) {
      fieldDiffs.push({
        field: 'published',
        label: 'Visibilidade',
        before: existing.published ? 'Publicada' : 'Oculta (Rascunho)',
        after: patch.published ? 'Publicada' : 'Oculta (Rascunho)',
      });
    }
    if (patch.statement && patch.statement.trim() && patch.statement.trim() !== existing.statement.trim()) {
      fieldDiffs.push({
        field: 'statement',
        label: 'Enunciado',
        before: existing.statement.slice(0, 70) + '...',
        after: patch.statement.slice(0, 70) + '...',
      });
    }
    if (patch.alternatives && JSON.stringify(patch.alternatives) !== JSON.stringify(existing.alternatives)) {
      fieldDiffs.push({
        field: 'alternatives',
        label: 'Alternativas',
        before: 'Alternativas anteriores',
        after: 'Alternativas atualizadas',
      });
    }
    if (patch.explanation && patch.explanation.trim() && patch.explanation.trim() !== existing.explanation.trim()) {
      fieldDiffs.push({
        field: 'explanation',
        label: 'Comentário',
        before: (existing.explanation || '—').slice(0, 65),
        after: patch.explanation.slice(0, 65),
      });
    }
    if (patch.lawArticle && patch.lawArticle.trim() && patch.lawArticle.trim() !== (existing.lawArticle || '').trim()) {
      fieldDiffs.push({
        field: 'lawArticle',
        label: 'Artigo',
        before: existing.lawArticle || '—',
        after: patch.lawArticle.trim(),
      });
    }
    if (patch.legalBasis && patch.legalBasis.trim() && patch.legalBasis.trim() !== (existing.legalBasis || '').trim()) {
      fieldDiffs.push({
        field: 'legalBasis',
        label: 'Base Legal',
        before: existing.legalBasis || '—',
        after: patch.legalBasis.trim(),
      });
    }
    if (patch.discipline && patch.discipline.trim() && patch.discipline.trim() !== existing.discipline.trim()) {
      fieldDiffs.push({
        field: 'discipline',
        label: 'Disciplina',
        before: existing.discipline,
        after: patch.discipline.trim(),
      });
    }
    if (patch.subject && patch.subject.trim() && patch.subject.trim() !== existing.subject.trim()) {
      fieldDiffs.push({
        field: 'subject',
        label: 'Assunto',
        before: existing.subject,
        after: patch.subject.trim(),
      });
    }

    if (fieldDiffs.length === 0) {
      identicalCount++;
      return;
    }

    seenChangeIds.add(existing.id);
    changes.push({
      questionId: existing.id,
      existing,
      matchedBy,
      action: 'update',
      selected: true,
      sourceNote,
      affectedMocks: mocksByQ.get(existing.id) || [],
      changes: fieldDiffs,
      updatedPayload: buildUpdatedQuestionPayload(existing, patch),
    });
  };

  // --- STRATEGY 1: JSON (from IA Muse, Claude, ChatGPT, or edited JSON export) ---
  const jsonItems = tryExtractJsonArray(rawContent);
  if (jsonItems && jsonItems.length > 0) {
    sourceKind = 'json';
    totalIncoming = jsonItems.length;
    for (const row of jsonItems) {
      const rawId = typeof row.id === 'string' ? row.id.trim() : '';
      const rawStatement =
        typeof row.statement === 'string'
          ? row.statement
          : typeof row.enunciado === 'string'
          ? row.enunciado
          : '';
      let targets: Array<{ q: Question; by: PendingAuditChange['matchedBy'] }> = [];
      if (rawId && byId.has(rawId)) {
        targets = [{ q: byId.get(rawId)!, by: 'id' }];
      } else if (rawStatement.length >= 20) {
        const fp = normalizeQuestionFingerprint(rawStatement);
        const hits = byFingerprint.get(fp) || [];
        targets = hits.map((q) => ({ q, by: 'fingerprint' }));
      } else if (typeof row.numero === 'number' || typeof row.n === 'number') {
        const idx = Number(row.numero ?? row.n) - 1;
        if (idx >= 0 && idx < scopedQuestions.length) {
          targets = [{ q: scopedQuestions[idx], by: 'position' }];
        }
      }

      if (targets.length === 0) {
        unmatchedCount++;
        continue;
      }

      const opt = normalizeOption(row.correctOption ?? row.gabarito ?? row.gabaritoCorreto ?? row.resposta);
      const shouldDelete =
        parseBoolLoose(row.remover ?? row.delete ?? row.excluir, false) ||
        String(row.action || '').toLowerCase() === 'delete';
      const publishedVal =
        row.published !== undefined || row.publicada !== undefined
          ? parseBoolLoose(row.published ?? row.publicada, true)
          : undefined;
      const reason = String(row.motivo ?? row.reason ?? row.justificativa ?? '').trim();

      const altsRaw = Array.isArray(row.alternatives)
        ? (row.alternatives as Array<{ letter?: string; text?: string }>)
            .filter((a) => a && typeof a.letter === 'string' && typeof a.text === 'string')
            .map((a) => ({ letter: a.letter!.toUpperCase() as 'A' | 'B' | 'C' | 'D', text: a.text!.trim() }))
        : undefined;

      for (const t of targets) {
        pushCandidate(
          t.q,
          t.by,
          {
            correctOption: opt || undefined,
            published: publishedVal,
            reviewStatus:
              row.reviewStatus === 'pendente' || row.reviewStatus === 'atualizada' || row.reviewStatus === 'revisada'
                ? row.reviewStatus
                : 'revisada',
            statement: rawStatement.trim() || undefined,
            alternatives: altsRaw && altsRaw.length === 4 ? altsRaw : undefined,
            explanation:
              typeof row.explanation === 'string'
                ? row.explanation.trim()
                : typeof row.comentario === 'string'
                ? row.comentario.trim()
                : undefined,
            lawArticle:
              typeof row.lawArticle === 'string'
                ? row.lawArticle.trim()
                : typeof row.artigo === 'string'
                ? row.artigo.trim()
                : undefined,
            legalBasis:
              typeof row.legalBasis === 'string'
                ? row.legalBasis.trim()
                : typeof row.base_legal === 'string'
                ? row.base_legal.trim()
                : undefined,
            discipline:
              typeof row.discipline === 'string'
                ? row.discipline.trim()
                : typeof row.disciplina === 'string'
                ? row.disciplina.trim()
                : undefined,
            subject:
              typeof row.subject === 'string'
                ? row.subject.trim()
                : typeof row.assunto === 'string'
                ? row.assunto.trim()
                : undefined,
          },
          reason || 'Correção detectada via JSON / IA',
          shouldDelete,
        );
      }
    }
  } else if (
    fileName.toLowerCase().endsWith('.csv') ||
    (/^(?:\uFEFF)?id[;,]/i.test(rawContent.trim()) && rawContent.includes('\n'))
  ) {
    // --- STRATEGY 2: CSV Spreadsheet (Excel / Google Sheets) ---
    sourceKind = 'csv';
    const rows = parseCsvRows(rawContent);
    totalIncoming = rows.length;
    for (const row of rows) {
      const id = row.id || '';
      const stmt = row.enunciado || row.statement || '';
      let target: Question | undefined;
      let matchedBy: PendingAuditChange['matchedBy'] = 'id';

      if (id && byId.has(id)) {
        target = byId.get(id);
        matchedBy = 'id';
      } else if (stmt.length >= 20) {
        const hits = byFingerprint.get(normalizeQuestionFingerprint(stmt));
        if (hits && hits.length > 0) {
          target = hits[0];
          matchedBy = 'fingerprint';
        }
      }

      if (!target) {
        unmatchedCount++;
        continue;
      }

      const shouldDelete = parseBoolLoose(row.remover || row.excluir, false);
      const opt = normalizeOption(row.gabarito || row.correctoption || row.correct_option);
      const pub = row.publicada !== undefined && row.publicada !== '' ? parseBoolLoose(row.publicada, target.published) : undefined;

      const altA = row.alt_a || '';
      const altB = row.alt_b || '';
      const altC = row.alt_c || '';
      const altD = row.alt_d || '';
      const hasAllAlts = Boolean(altA && altB && altC && altD);

      pushCandidate(
        target,
        matchedBy,
        {
          correctOption: opt || undefined,
          published: pub,
          reviewStatus:
            row.status_revisao === 'pendente' ||
            row.status_revisao === 'atualizada' ||
            row.status_revisao === 'revisada'
              ? row.status_revisao
              : 'revisada',
          statement: stmt || undefined,
          alternatives: hasAllAlts
            ? [
                { letter: 'A', text: altA },
                { letter: 'B', text: altB },
                { letter: 'C', text: altC },
                { letter: 'D', text: altD },
              ]
            : undefined,
          explanation: row.comentario || row.explanation || undefined,
          lawArticle: row.artigo || row.lawarticle || undefined,
          legalBasis: row.base_legal || row.legalbasis || undefined,
          discipline: row.disciplina || row.discipline || undefined,
          subject: row.assunto || row.subject || undefined,
        },
        'Atualização detectada via Planilha CSV',
        shouldDelete,
      );
    }
  } else {
    // --- STRATEGY 3: Método LUPA material OR Repeated Exam PDF/Text OR Plain Official Gabarito Key ---
    const lupa = parseLupaMaterialFromText(rawContent, fileName);
    const hasAlternatives = /\n[ \t]*[A-D]\s*\)/i.test(rawContent) && /\n[ \t]*B\s*\)/i.test(rawContent);

    if (hasAlternatives) {
      // Repeated Exam PDF/text with enunciados + A/B/C/D! Match every question by statement fingerprint!
      sourceKind = 'exam_text';
      const parsedExam = parseOabQuestionsFromText(rawContent, { fileName });
      totalIncoming = parsedExam.questions.length;
      for (const pq of parsedExam.questions) {
        const fp = normalizeQuestionFingerprint(pq.statement);
        const hits = fp.length >= 20 ? byFingerprint.get(fp) || [] : [];
        if (hits.length === 0) {
          unmatchedCount++;
          continue;
        }
        for (const existing of hits) {
          const patch: Partial<Omit<Question, 'createdAt' | 'updatedAt'>> = {};
          if (pq.hasDetectedAnswer) {
            patch.correctOption = pq.correctOption;
          }
          // Only upgrade explanation if incoming explanation is richer (e.g. LUPA or detailed comment)
          if (
            pq.explanation &&
            !pq.explanation.includes('Selecione ou aplique o gabarito') &&
            (parseStructuredLupaExplanation(pq.explanation) || pq.explanation.length > (existing.explanation?.length || 0) + 40)
          ) {
            patch.explanation = pq.explanation;
            patch.lawArticle = pq.lawArticle;
            patch.legalBasis = pq.legalBasis;
            if (pq.memoryTip) patch.memoryTip = pq.memoryTip;
          }
          pushCandidate(
            existing,
            'fingerprint',
            patch,
            pq.hasDetectedAnswer
              ? `Questão repetida reconhecida no banco (Q${pq.questionNumber} do material recebido · Gabarito ${pq.correctOption})`
              : `Questão repetida reconhecida (Q${pq.questionNumber})`,
          );
        }
      }
    } else if (lupa.isLupaMaterial) {
      sourceKind = 'lupa';
      totalIncoming = lupa.items.length;
      scopedQuestions.forEach((existing, idx) => {
        const qNumFromRef = Number(existing.originReference?.match(/Q0*(\d+)/i)?.[1] || 0);
        const hit =
          (qNumFromRef > 0 ? lupa.byQuestionNumber.get(qNumFromRef) : undefined) ||
          lupa.byQuestionNumber.get(idx + 1);
        if (!hit) return;
        pushCandidate(
          existing,
          'position',
          {
            correctOption: hit.hasDetectedAnswer ? hit.correctOption : undefined,
            explanation: hit.formattedExplanation,
            lawArticle: hit.lawArticle,
            legalBasis: hit.legalBasis,
            subject: hit.theme ? hit.theme.slice(0, 140) : undefined,
            memoryTip: hit.memoryTip,
            discipline: hit.discipline,
          },
          `Gabarito LUPA Q${hit.questionNumber} (${lupa.title})`,
        );
      });
      unmatchedCount = Math.max(0, totalIncoming - matchedExistingCount);
    } else {
      // Plain Official Gabarito Key (e.g. "1-B 2-C 3-D..." or FGV table) matched against scopedQuestions
      sourceKind = 'gabarito_key';
      const gMap = parseGabaritoText(rawContent);
      totalIncoming = gMap.size;
      scopedQuestions.forEach((existing, idx) => {
        const qNumFromRef = Number(existing.originReference?.match(/Q0*(\d+)/i)?.[1] || 0);
        const hit = (qNumFromRef > 0 ? gMap.get(qNumFromRef) : undefined) || gMap.get(idx + 1);
        if (!hit) return;
        pushCandidate(
          existing,
          'position',
          { correctOption: hit },
          `Gabarito oficial colado (Q${idx + 1}: ${hit})`,
        );
      });
      unmatchedCount = Math.max(0, totalIncoming - matchedExistingCount);
    }
  }

  const gabaritoDiffCount = changes.filter(
    (c) => c.action === 'update' && c.changes.some((d) => d.field === 'correctOption'),
  ).length;
  const explanationDiffCount = changes.filter(
    (c) => c.action === 'update' && c.changes.some((d) => d.field === 'explanation'),
  ).length;
  const statusDiffCount = changes.filter(
    (c) => c.action === 'update' && c.changes.some((d) => d.field === 'published'),
  ).length;
  const deleteCount = changes.filter((c) => c.action === 'delete').length;
  const affectedMockNames = Array.from(new Set(changes.flatMap((c) => c.affectedMocks)));

  let summaryHeadline = '';
  if (changes.length === 0 && matchedExistingCount > 0) {
    summaryHeadline = `Todas as ${matchedExistingCount} questões conferidas já estão 100% corretas e idênticas no banco!`;
  } else if (gabaritoDiffCount > 0) {
    summaryHeadline = `${matchedExistingCount} questões já existentes conferidas: encontramos ${gabaritoDiffCount} questão(ões) com gabarito divergente${
      explanationDiffCount > 0 ? ` e ${explanationDiffCount} comentário(s) atualizados` : ''
    }. Deseja aplicar a correção agora no Banco e nos Simulados?`;
  } else if (changes.length > 0) {
    summaryHeadline = `${changes.length} atualização(ões) pronta(s) para sincronizar no Banco e Simulados (${identicalCount} já estavam idênticas).`;
  } else {
    summaryHeadline =
      'Nenhuma questão do arquivo/texto correspondeu ao banco atual. Verifique se manteve o campo "id", selecionou o Simulado correto no filtro ou enviou enunciados completos.';
  }

  return {
    sourceKind,
    totalIncoming,
    matchedExistingCount,
    unmatchedCount,
    gabaritoDiffCount,
    explanationDiffCount,
    statusDiffCount,
    deleteCount,
    identicalCount,
    affectedMockNames,
    summaryHeadline,
    changes,
  };
}
