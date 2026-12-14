import { OAB_DISCIPLINES } from '../data/oabSeedData';
import {
  parseLupaMaterialFromText,
  type ParsedLupaItem,
} from './lupaMaterialParser';

export interface ParsedLocalQuestion {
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
  hasDetectedAnswer: boolean;
  explanation: string;
  wrongAlternativesAnalysis: string;
  legalBasis: string;
  lawArticle: string;
  jurisprudence: string;
  memoryTip: string;
  originReference: string;
}

export interface LocalPdfParseResult {
  examTitle: string;
  examEdition: string;
  year: number;
  summary: string;
  gabaritoNotes: string;
  detectedAnswersCount: number;
  detectedBlocksCount: number;
  skippedQuestionNumbers: number[];
  duplicateInFileCount: number;
  lupaEnrichedCount?: number;
  questions: ParsedLocalQuestion[];
  rawTextPreview: string;
}

/**
 * Normalizes a question statement into a deterministic fingerprint for duplicate detection
 * across PDFs and the Firestore question bank (accent-, case-, punctuation-, and whitespace-insensitive).
 */
export function normalizeQuestionFingerprint(statement: string): string {
  return statement
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 180);
}

interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

function groupItemsIntoLines(items: PositionedTextItem[]): string[] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => {
    if (Math.abs(b.y - a.y) > 3.5) return b.y - a.y;
    return a.x - b.x;
  });

  const lines: Array<{ y: number; parts: PositionedTextItem[] }> = [];
  for (const item of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - item.y) <= 3.5) {
      last.parts.push(item);
    } else {
      lines.push({ y: item.y, parts: [item] });
    }
  }

  return lines
    .map((line) => {
      line.parts.sort((a, b) => a.x - b.x);
      let text = '';
      for (let i = 0; i < line.parts.length; i++) {
        const cur = line.parts[i];
        const prev = i > 0 ? line.parts[i - 1] : null;
        if (prev) {
          const gap = cur.x - (prev.x + prev.width);
          if (gap > 1.5 && !text.endsWith(' ') && !cur.str.startsWith(' ')) {
            text += ' ';
          }
        }
        text += cur.str;
      }
      return text.replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean);
}

/**
 * Extracts text from a PDF file completely locally in the browser using pdfjs-dist.
 * Automatically handles both 2-column official FGV/OAB exams and 1-column study guides.
 */
export async function extractTextFromPdfFile(
  file: File,
  onProgress?: (page: number, totalPages: number) => void,
): Promise<string> {
  const [pdfjsLib, workerModule] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);

  pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const pageTexts: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    onProgress?.(pageNum, pdf.numPages);
    // Yield periodically on very large PDFs (100+ pages) so browser UI stays responsive
    if (pageNum % 15 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    const pageWidth = viewport.width || 595;
    const pageHeight = viewport.height || 842;
    const midX = pageWidth / 2;

    const rawItems: PositionedTextItem[] = [];
    for (const raw of textContent.items) {
      if (!('str' in raw) || typeof raw.str !== 'string') continue;
      const trimmed = raw.str.trim();
      if (!trimmed) continue;
      const tx = raw.transform as number[];
      const x = tx[4] ?? 0;
      const y = tx[5] ?? 0;
      // Ignore only extreme top/bottom running edge marks (top 2% / bottom 2%) so compact PDFs never lose Alternative D
      if (y > pageHeight * 0.98 || y < pageHeight * 0.02) continue;
      rawItems.push({
        str: raw.str,
        x,
        y,
        width: raw.width || trimmed.length * 4.5,
        height: raw.height || 10,
      });
    }

    // Detect if this page uses a balanced 2-column layout (standard FGV/OAB Prova Objetiva)
    const leftItems = rawItems.filter((it) => it.x < midX - 18 && it.x + it.width <= midX + 24);
    const rightItems = rawItems.filter((it) => it.x >= midX - 18);
    const spanningItems = rawItems.filter((it) => it.x < midX - 18 && it.x + it.width > midX + 24);

    let isTwoColumn = false;
    if (leftItems.length >= 10 && rightItems.length >= 10 && spanningItems.length < rawItems.length * 0.25) {
      const leftYs = leftItems.map((i) => i.y);
      const rightYs = rightItems.map((i) => i.y);
      const leftMin = Math.min(...leftYs);
      const leftMax = Math.max(...leftYs);
      const rightMin = Math.min(...rightYs);
      const rightMax = Math.max(...rightYs);
      const verticalOverlap = Math.min(leftMax, rightMax) - Math.max(leftMin, rightMin);
      if (verticalOverlap > pageHeight * 0.18) {
        isTwoColumn = true;
      }
    }

    if (isTwoColumn) {
      // Preserve top spanning headers above columns, then left column, right column, and any bottom/mid spanning lines
      const topSpanning = spanningItems.filter((it) => it.y > pageHeight * 0.8);
      const bottomSpanning = spanningItems.filter((it) => it.y <= pageHeight * 0.8);
      const lines = [
        ...groupItemsIntoLines(topSpanning),
        ...groupItemsIntoLines(leftItems),
        ...groupItemsIntoLines(rightItems),
        ...groupItemsIntoLines(bottomSpanning),
      ];
      pageTexts.push(lines.join('\n'));
    } else {
      const lines = groupItemsIntoLines(rawItems);
      pageTexts.push(lines.join('\n'));
    }
  }

  return pageTexts.join('\n\n');
}

/**
 * Parses an OAB/FGV answer key (Gabarito) from text or extracted Gabarito PDF.
 * Supports:
 * - Paired formats: "1-A 2-C", "01. B", "1) D", "Questão 1: A"
 * - FGV two-row grid tables: row of numbers "1 2 3 4 5..." followed by row of letters "A C D B A..."
 * - Pure sequence of letters: "A B C D A..."
 */
export function parseGabaritoText(rawText: string): Map<number, 'A' | 'B' | 'C' | 'D'> {
  const map = new Map<number, 'A' | 'B' | 'C' | 'D'>();
  const text = rawText.replace(/\r\n/g, '\n').trim();
  if (!text) return map;

  // Strategy 1: Official FGV horizontal grid (line of numbers followed by line of letters)
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length - 1; i++) {
    // Ensure line i is mostly numbers (question numbers) and line i+1 is mostly answer letters
    const rowTokens = lines[i].split(/[\s,;|]+/).filter(Boolean);
    const nextTokens = lines[i + 1].split(/[\s,;|]+/).filter(Boolean);
    const nums = rowTokens.filter((t) => /^\d{1,5}$/.test(t));
    const letters = nextTokens.filter((t) => /^([ABCD\*]|ANULADA)$/i.test(t));
    if (
      nums.length >= 2 &&
      nums.length >= rowTokens.length * 0.7 &&
      letters.length >= 2 &&
      letters.length >= nextTokens.length * 0.7 &&
      Math.abs(nums.length - letters.length) <= 2
    ) {
      const count = Math.min(nums.length, letters.length);
      for (let j = 0; j < count; j++) {
        const n = Number(nums[j]);
        const ch = letters[j].toUpperCase();
        if (n >= 1 && n <= 99999 && (ch === 'A' || ch === 'B' || ch === 'C' || ch === 'D')) {
          map.set(n, ch);
        }
      }
      i++; // Skip consumed letters row
    }
  }
  if (map.size >= 2) return map;

  // Strategy 2: Explicit single-line pairs like "1-A", "01. B", "125) C", "Questão 340: D", "Q01 - A", "1 A"
  const pairRegex = /(?:quest[ãa]o[ \t]*|q[ \t]*)?\b(\d{1,5})[ \t]*(?:[-–—.):]|[ \t])[ \t]*\(?([ABCD])\)?(?=[ \t]|$|[,;|/\n])/gi;
  let match: RegExpExecArray | null;
  while ((match = pairRegex.exec(text)) !== null) {
    const num = Number(match[1]);
    const letter = match[2].toUpperCase() as 'A' | 'B' | 'C' | 'D';
    if (num >= 1 && num <= 99999 && !map.has(num)) {
      map.set(num, letter);
    }
  }
  if (map.size >= 1) return map;

  // Strategy 3: Pure sequence of single letters of unlimited length (e.g. "A B C D A C B...")
  const onlyLetters = text
    .toUpperCase()
    .replace(/[^A-D\s,;|\-]/g, ' ')
    .split(/[\s,;|\-]+/)
    .filter((tok): tok is 'A' | 'B' | 'C' | 'D' => tok === 'A' || tok === 'B' || tok === 'C' || tok === 'D');

  if (onlyLetters.length >= 2) {
    onlyLetters.forEach((letter, idx) => {
      map.set(idx + 1, letter);
    });
  }

  return map;
}

const NOISE_LINE_PATTERNS: RegExp[] = [
  /^exame\s+de\s+ordem\s+unificado/i,
  /^ordem\s+dos\s+advogados\s+do\s+brasil/i,
  /^conselho\s+federal\s+da\s+oab/i,
  /^fgv\s*(conhecimento|projetos)?$/i,
  /^tipo\s+[1-4]\s*[-–—]?\s*(branca|verde|amarela|azul)/i,
  /^prova\s+objetiva\s*[-–—]?\s*1[ªa]\s*fase/i,
  /^caderno\s+de\s+prova/i,
  /^p[áa]gina\s+\d+(\s+de\s+\d+)?$/i,
  /^folha\s+de\s+rascunho/i,
  /^leia\s+atentamente\s+as\s+instru/i,
];

function cleanExamText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => {
      if (!l) return true;
      return !NOISE_LINE_PATTERNS.some((re) => re.test(l));
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const DISCIPLINE_KEYWORDS: Array<{ name: string; keywords: Array<{ term: string; weight: number }> }> = [
  {
    name: 'Ética Profissional',
    keywords: [
      { term: 'estatuto da advocacia', weight: 6 },
      { term: '8.906', weight: 6 },
      { term: 'código de ética', weight: 5 },
      { term: 'conselho seccional', weight: 5 },
      { term: 'tribunal de ética', weight: 5 },
      { term: 'prerrogativa', weight: 4 },
      { term: 'honorários advocatícios', weight: 5 },
      { term: 'sociedade de advogados', weight: 5 },
      { term: 'sociedade unipessoal de advocacia', weight: 6 },
      { term: 'incompatibilidade', weight: 4 },
      { term: 'inscrição suplementar', weight: 5 },
      { term: 'sala de estado-maior', weight: 5 },
      { term: 'infração disciplinar', weight: 4 },
      { term: 'publicidade profissional', weight: 4 },
      { term: 'sigilo profissional', weight: 4 },
      { term: 'advogado', weight: 1.5 },
      { term: 'oab', weight: 2.5 },
    ],
  },
  {
    name: 'Filosofia do Direito',
    keywords: [
      { term: 'kelsen', weight: 6 },
      { term: 'dworkin', weight: 6 },
      { term: 'hart', weight: 5 },
      { term: 'rawls', weight: 6 },
      { term: 'aristóteles', weight: 6 },
      { term: 'kant', weight: 5 },
      { term: 'bobbi', weight: 5 },
      { term: 'alexy', weight: 6 },
      { term: 'jusnaturalismo', weight: 6 },
      { term: 'positivismo jurídico', weight: 6 },
      { term: 'filosofia do direito', weight: 6 },
      { term: 'teoria da justiça', weight: 5 },
      { term: 'norma fundamental', weight: 4 },
    ],
  },
  {
    name: 'Direito Constitucional',
    keywords: [
      { term: 'constituição federal', weight: 4 },
      { term: 'supremo tribunal federal', weight: 4 },
      { term: 'controle de constitucionalidade', weight: 6 },
      { term: 'adi ', weight: 5 },
      { term: 'adpf', weight: 6 },
      { term: 'mandado de injunção', weight: 6 },
      { term: 'mandado de segurança', weight: 4 },
      { term: 'habeas data', weight: 6 },
      { term: 'ação popular', weight: 5 },
      { term: 'medida provisória', weight: 5 },
      { term: 'emenda constitucional', weight: 5 },
      { term: 'cláusula pétrea', weight: 6 },
      { term: 'competência privativa da união', weight: 5 },
      { term: 'poder legislativo', weight: 4 },
      { term: 'congresso nacional', weight: 4 },
      { term: 'cpi', weight: 5 },
      { term: 'nacionalidade', weight: 4 },
      { term: 'direitos políticos', weight: 4 },
    ],
  },
  {
    name: 'Direitos Humanos',
    keywords: [
      { term: 'direitos humanos', weight: 6 },
      { term: 'pacto de san josé', weight: 6 },
      { term: 'convenção americana', weight: 6 },
      { term: 'corte interamericana', weight: 6 },
      { term: 'comissão interamericana', weight: 6 },
      { term: 'declaração universal', weight: 5 },
      { term: 'tratado internacional de direitos humanos', weight: 6 },
      { term: 'incidente de deslocamento de competência', weight: 5 },
      { term: 'controle de convencionalidade', weight: 6 },
    ],
  },
  {
    name: 'Direito Eleitoral',
    keywords: [
      { term: 'direito eleitoral', weight: 6 },
      { term: 'justiça eleitoral', weight: 6 },
      { term: 'tse', weight: 5 },
      { term: 'inelegibilidade', weight: 6 },
      { term: 'partido político', weight: 5 },
      { term: 'propaganda eleitoral', weight: 6 },
      { term: 'fidelidade partidária', weight: 6 },
      { term: 'candidatura', weight: 4 },
      { term: 'eleições', weight: 4 },
      { term: '9.504', weight: 5 },
    ],
  },
  {
    name: 'Direito Internacional',
    keywords: [
      { term: 'direito internacional', weight: 6 },
      { term: 'lei de migração', weight: 6 },
      { term: 'extradição', weight: 6 },
      { term: 'expulsão', weight: 5 },
      { term: 'deportação', weight: 6 },
      { term: 'imunidade de jurisdição', weight: 6 },
      { term: 'sentença estrangeira', weight: 6 },
      { term: 'homologação de decisão estrangeira', weight: 6 },
      { term: 'lindb', weight: 5 },
      { term: 'cônsul', weight: 5 },
      { term: 'embaixada', weight: 5 },
      { term: 'estrangeiro', weight: 3 },
    ],
  },
  {
    name: 'Direito Financeiro',
    keywords: [
      { term: 'direito financeiro', weight: 6 },
      { term: 'lei de responsabilidade fiscal', weight: 6 },
      { term: 'lrf', weight: 5 },
      { term: 'lei orçamentária', weight: 6 },
      { term: 'loa', weight: 5 },
      { term: 'ldo', weight: 5 },
      { term: 'ppa', weight: 4 },
      { term: 'crédito suplementar', weight: 6 },
      { term: 'precatório', weight: 5 },
      { term: 'orçamento público', weight: 6 },
      { term: 'despesa pública', weight: 5 },
    ],
  },
  {
    name: 'Direito Tributário',
    keywords: [
      { term: 'código tributário nacional', weight: 6 },
      { term: 'ctn', weight: 5 },
      { term: 'tributo', weight: 4 },
      { term: 'imposto', weight: 4 },
      { term: 'icms', weight: 6 },
      { term: 'iptu', weight: 6 },
      { term: 'iss', weight: 5 },
      { term: 'ipva', weight: 6 },
      { term: 'itbi', weight: 6 },
      { term: 'itcmd', weight: 6 },
      { term: 'imunidade tributária', weight: 6 },
      { term: 'anterioridade', weight: 5 },
      { term: 'lançamento tributário', weight: 6 },
      { term: 'crédito tributário', weight: 6 },
      { term: 'execução fiscal', weight: 5 },
      { term: 'contribuinte', weight: 4 },
      { term: 'isenção', weight: 4 },
    ],
  },
  {
    name: 'Direito Administrativo',
    keywords: [
      { term: '14.133', weight: 6 },
      { term: 'licitação', weight: 6 },
      { term: 'improbidade administrativa', weight: 6 },
      { term: '8.429', weight: 6 },
      { term: 'ato administrativo', weight: 6 },
      { term: 'servidor público', weight: 5 },
      { term: 'concurso público', weight: 5 },
      { term: 'autarquia', weight: 6 },
      { term: 'sociedade de economia mista', weight: 6 },
      { term: 'empresa pública', weight: 5 },
      { term: 'desapropriação', weight: 6 },
      { term: 'concessão de serviço público', weight: 6 },
      { term: 'poder de polícia', weight: 6 },
      { term: 'responsabilidade civil do estado', weight: 6 },
      { term: 'administração pública', weight: 4 },
    ],
  },
  {
    name: 'Direito Ambiental',
    keywords: [
      { term: 'meio ambiente', weight: 6 },
      { term: 'licenciamento ambiental', weight: 6 },
      { term: 'unidade de conservação', weight: 6 },
      { term: 'área de preservação permanente', weight: 6 },
      { term: 'reserva legal', weight: 6 },
      { term: 'código florestal', weight: 6 },
      { term: 'poluidor', weight: 5 },
      { term: 'dano ambiental', weight: 6 },
      { term: 'ibama', weight: 5 },
      { term: 'sisnama', weight: 6 },
    ],
  },
  {
    name: 'Direito Civil',
    keywords: [
      { term: 'código civil', weight: 5 },
      { term: 'usucapião', weight: 6 },
      { term: 'casamento', weight: 4 },
      { term: 'união estável', weight: 5 },
      { term: 'divórcio', weight: 4 },
      { term: 'herança', weight: 5 },
      { term: 'testamento', weight: 6 },
      { term: 'sucessão', weight: 5 },
      { term: 'condomínio', weight: 5 },
      { term: 'posse', weight: 4 },
      { term: 'propriedade', weight: 3 },
      { term: 'negócio jurídico', weight: 6 },
      { term: 'prescrição e decadência', weight: 6 },
      { term: 'fiança', weight: 5 },
      { term: 'locação', weight: 5 },
      { term: 'compra e venda', weight: 4 },
      { term: 'inadimplemento', weight: 5 },
      { term: 'direitos da personalidade', weight: 6 },
    ],
  },
  {
    name: 'ECA',
    keywords: [
      { term: 'estatuto da criança e do adolescente', weight: 6 },
      { term: '8.069', weight: 6 },
      { term: 'ato infracional', weight: 6 },
      { term: 'medida socioeducativa', weight: 6 },
      { term: 'conselho tutelar', weight: 6 },
      { term: 'adoção', weight: 5 },
      { term: 'adolescente', weight: 4 },
      { term: 'criança', weight: 3 },
      { term: 'guarda', weight: 3 },
    ],
  },
  {
    name: 'Direito do Consumidor',
    keywords: [
      { term: 'código de defesa do consumidor', weight: 6 },
      { term: '8.078', weight: 6 },
      { term: 'consumidor', weight: 5 },
      { term: 'fornecedor', weight: 5 },
      { term: 'vício do produto', weight: 6 },
      { term: 'fato do produto', weight: 6 },
      { term: 'prática abusiva', weight: 6 },
      { term: 'cláusula abusiva', weight: 6 },
      { term: 'direito de arrependimento', weight: 6 },
      { term: 'inversão do ônus da prova', weight: 5 },
    ],
  },
  {
    name: 'Direito Empresarial',
    keywords: [
      { term: 'recuperação judicial', weight: 6 },
      { term: 'falência', weight: 6 },
      { term: '11.101', weight: 6 },
      { term: 'sociedade limitada', weight: 6 },
      { term: 'sociedade anônima', weight: 6 },
      { term: 'título de crédito', weight: 6 },
      { term: 'duplicata', weight: 6 },
      { term: 'nota promissória', weight: 6 },
      { term: 'cheque', weight: 5 },
      { term: 'endosso', weight: 6 },
      { term: 'avalista', weight: 5 },
      { term: 'estabelecimento empresarial', weight: 6 },
      { term: 'trespasse', weight: 6 },
      { term: 'marca', weight: 4 },
      { term: 'patente', weight: 5 },
      { term: 'junta comercial', weight: 5 },
    ],
  },
  {
    name: 'Processo Civil',
    keywords: [
      { term: 'código de processo civil', weight: 6 },
      { term: 'cpc', weight: 5 },
      { term: 'agravo de instrumento', weight: 6 },
      { term: 'apelação', weight: 5 },
      { term: 'embargos de declaração', weight: 6 },
      { term: 'recurso especial', weight: 6 },
      { term: 'tutela provisória', weight: 6 },
      { term: 'tutela de urgência', weight: 6 },
      { term: 'litisconsórcio', weight: 6 },
      { term: 'chamamento ao processo', weight: 6 },
      { term: 'denunciação da lide', weight: 6 },
      { term: 'contestação', weight: 5 },
      { term: 'reconvenção', weight: 6 },
      { term: 'cumprimento de sentença', weight: 6 },
      { term: 'penhora', weight: 5 },
      { term: 'ação rescisória', weight: 6 },
      { term: 'juizado especial cível', weight: 6 },
    ],
  },
  {
    name: 'Direito Penal',
    keywords: [
      { term: 'código penal', weight: 6 },
      { term: 'crime', weight: 3.5 },
      { term: 'homicídio', weight: 6 },
      { term: 'furto', weight: 6 },
      { term: 'roubo', weight: 6 },
      { term: 'estelionato', weight: 6 },
      { term: 'peculato', weight: 6 },
      { term: 'corrupção passiva', weight: 6 },
      { term: 'legítima defesa', weight: 6 },
      { term: 'estado de necessidade', weight: 6 },
      { term: 'tentativa', weight: 4 },
      { term: 'arrependimento eficaz', weight: 6 },
      { term: 'desistência voluntária', weight: 6 },
      { term: 'erro de tipo', weight: 6 },
      { term: 'erro de proibição', weight: 6 },
      { term: 'dosimetria da pena', weight: 6 },
      { term: 'pena privativa de liberdade', weight: 5 },
      { term: 'crime hediondo', weight: 6 },
      { term: 'dolo', weight: 4 },
    ],
  },
  {
    name: 'Processo Penal',
    keywords: [
      { term: 'código de processo penal', weight: 6 },
      { term: 'cpp', weight: 5 },
      { term: 'inquérito policial', weight: 6 },
      { term: 'prisão preventiva', weight: 6 },
      { term: 'prisão em flagrante', weight: 6 },
      { term: 'prisão temporária', weight: 6 },
      { term: 'tribunal do júri', weight: 6 },
      { term: 'pronúncia', weight: 5 },
      { term: 'habeas corpus', weight: 5 },
      { term: 'recurso em sentido estrito', weight: 6 },
      { term: 'queixa-crime', weight: 6 },
      { term: 'ação penal privada', weight: 6 },
      { term: 'ação penal pública', weight: 6 },
      { term: 'acordo de não persecução penal', weight: 6 },
      { term: 'anpp', weight: 6 },
      { term: 'juiz das garantias', weight: 6 },
      { term: 'denúncia', weight: 4 },
    ],
  },
  {
    name: 'Direito Previdenciário',
    keywords: [
      { term: 'previdência social', weight: 6 },
      { term: 'inss', weight: 6 },
      { term: 'rgps', weight: 6 },
      { term: 'segurado obrigatório', weight: 6 },
      { term: 'aposentadoria', weight: 5 },
      { term: 'pensão por morte', weight: 6 },
      { term: 'auxílio-doença', weight: 6 },
      { term: 'incapacidade temporária', weight: 6 },
      { term: 'salário-maternidade', weight: 6 },
      { term: 'carência', weight: 4 },
      { term: '8.213', weight: 6 },
      { term: '8.212', weight: 6 },
    ],
  },
  {
    name: 'Direito do Trabalho',
    keywords: [
      { term: 'clt', weight: 5 },
      { term: 'empregado', weight: 4 },
      { term: 'empregador', weight: 4 },
      { term: 'contrato de trabalho', weight: 6 },
      { term: 'justa causa', weight: 6 },
      { term: 'aviso prévio', weight: 6 },
      { term: 'fgts', weight: 6 },
      { term: 'férias', weight: 4 },
      { term: 'hora extra', weight: 6 },
      { term: 'horas extras', weight: 6 },
      { term: 'adicional de insalubridade', weight: 6 },
      { term: 'adicional de periculosidade', weight: 6 },
      { term: 'estabilidade gestante', weight: 6 },
      { term: 'rescisão indireta', weight: 6 },
      { term: 'teletrabalho', weight: 6 },
      { term: 'sindicato', weight: 4 },
    ],
  },
  {
    name: 'Processo do Trabalho',
    keywords: [
      { term: 'reclamação trabalhista', weight: 6 },
      { term: 'justiça do trabalho', weight: 6 },
      { term: 'recurso ordinário', weight: 6 },
      { term: 'recurso de revista', weight: 6 },
      { term: 'tst', weight: 5 },
      { term: 'trt', weight: 5 },
      { term: 'rito sumaríssimo', weight: 6 },
      { term: 'depósito recursal', weight: 6 },
      { term: 'agravo de petição', weight: 6 },
      { term: 'audiência trabalhista', weight: 6 },
      { term: 'preposto', weight: 5 },
      { term: 'execução trabalhista', weight: 6 },
    ],
  },
];

// Official FGV/OAB Prova Tipo 1 (Branca) typical 80-question sequence used as tie-breaker
function getOfficialOabOrderDiscipline(qNum: number): string {
  if (qNum >= 1 && qNum <= 8) return 'Ética Profissional';
  if (qNum >= 9 && qNum <= 10) return 'Filosofia do Direito';
  if (qNum >= 11 && qNum <= 16) return 'Direito Constitucional';
  if (qNum >= 17 && qNum <= 18) return 'Direitos Humanos';
  if (qNum >= 19 && qNum <= 20) return 'Direito Eleitoral';
  if (qNum >= 21 && qNum <= 22) return 'Direito Internacional';
  if (qNum >= 23 && qNum <= 24) return 'Direito Financeiro';
  if (qNum >= 25 && qNum <= 29) return 'Direito Tributário';
  if (qNum >= 30 && qNum <= 34) return 'Direito Administrativo';
  if (qNum >= 35 && qNum <= 36) return 'Direito Ambiental';
  if (qNum >= 37 && qNum <= 42) return 'Direito Civil';
  if (qNum >= 43 && qNum <= 44) return 'ECA';
  if (qNum >= 45 && qNum <= 46) return 'Direito do Consumidor';
  if (qNum >= 47 && qNum <= 50) return 'Direito Empresarial';
  if (qNum >= 51 && qNum <= 56) return 'Processo Civil';
  if (qNum >= 57 && qNum <= 62) return 'Direito Penal';
  if (qNum >= 63 && qNum <= 68) return 'Processo Penal';
  if (qNum >= 69 && qNum <= 70) return 'Direito Previdenciário';
  if (qNum >= 71 && qNum <= 75) return 'Direito do Trabalho';
  if (qNum >= 76 && qNum <= 80) return 'Processo do Trabalho';
  return 'Direito Civil';
}

function classifyDiscipline(fullText: string, questionNumber: number, isFullExam: boolean): string {
  const lower = fullText.toLowerCase();
  let bestName = '';
  let bestScore = 0;

  for (const entry of DISCIPLINE_KEYWORDS) {
    let score = 0;
    for (const kw of entry.keywords) {
      if (lower.includes(kw.term)) score += kw.weight;
    }
    if (score > bestScore) {
      bestScore = score;
      bestName = entry.name;
    }
  }

  if (bestScore >= 4) return bestName;
  if (isFullExam && questionNumber >= 1 && questionNumber <= 80) {
    return getOfficialOabOrderDiscipline(questionNumber);
  }
  return bestName || getOfficialOabOrderDiscipline(questionNumber);
}

function extractLegalRefs(text: string, discipline: string): { legalBasis: string; lawArticle: string } {
  const foundLaws = text.match(/Lei\s+(?:Complementar\s+)?n[º°o.]?\s*[\d.]+(?:\/\d{2,4})?/gi) || [];
  const foundArts = text.match(/Art(?:igo|\.)?\s*\d+[º°o]?(?:\s*,\s*(?:§\s*\d+[º°o]?|inciso\s+[IVXLCDM]+|[IVXLCDM]+))?/gi) || [];
  const foundSumulas = text.match(/S[úu]mula(?:\s+Vinculante)?\s+n?[º°o.]?\s*\d+/gi) || [];

  const discBlueprint = OAB_DISCIPLINES.find((d) => d.name === discipline);
  const legalBasis =
    foundLaws.length > 0
      ? Array.from(new Set(foundLaws.map((s) => s.trim()))).slice(0, 2).join(' · ')
      : discBlueprint?.keyLegislation || 'Legislação federal brasileira vigente';

  const articleParts = [
    ...Array.from(new Set(foundArts.map((s) => s.trim()))).slice(0, 2),
    ...Array.from(new Set(foundSumulas.map((s) => s.trim()))).slice(0, 1),
  ];

  const lawArticle =
    articleParts.length > 0
      ? articleParts.join(' · ').slice(0, 280)
      : `Consultar ${legalBasis.slice(0, 180)}`;

  return {
    legalBasis: legalBasis.slice(0, 950),
    lawArticle: lawArticle.slice(0, 280),
  };
}

function inferSubject(statement: string, discipline: string): string {
  const lower = statement.toLowerCase();
  const discEntry = DISCIPLINE_KEYWORDS.find((d) => d.name === discipline);
  if (discEntry) {
    for (const kw of discEntry.keywords) {
      if (kw.weight >= 4 && lower.includes(kw.term)) {
        const formatted = kw.term.trim();
        return formatted.charAt(0).toUpperCase() + formatted.slice(1);
      }
    }
  }
  return `${discipline} — Questão Oficial`;
}

function extractAlternatives(blockText: string): {
  statement: string;
  alternatives: Array<{ letter: 'A' | 'B' | 'C' | 'D'; text: string }>;
  inlineAnswer?: 'A' | 'B' | 'C' | 'D';
  inlineComment?: string;
} | null {
  let working = blockText.trim();
  let inlineAnswer: 'A' | 'B' | 'C' | 'D' | undefined;
  let inlineComment: string | undefined;

  // Extract inline comment if present (commented PDF / apostila)
  const commentMatch = /\n\s*(?:coment[áa]rio|explica[çc][ãa]o|resolu[çc][ãa]o|justificativa)\s*[:\-–—]\s*([\s\S]+)$/i.exec(
    working,
  );
  if (commentMatch) {
    inlineComment = commentMatch[1].replace(/\s+/g, ' ').trim();
    working = working.slice(0, commentMatch.index).trim();
  }

  // Extract inline gabarito marker if present (supports Gabarito, Gab., Resposta, Correta, Alternativa correta)
  const ansMatch =
    /(?:^|\n)\s*(?:gabarito(?:\s+(?:oficial|preliminar|definitivo))?|gab\.?|resposta(?:\s+correta)?|resp\.?|alternativa\s+correta|correta)\s*[:\-–—]?\s*(?:letra\s*)?[\(\[]?([ABCD])[\)\]]?\b[^\n]*/i.exec(
      working,
    );
  if (ansMatch) {
    inlineAnswer = ansMatch[1].toUpperCase() as 'A' | 'B' | 'C' | 'D';
    working = (working.slice(0, ansMatch.index) + '\n' + working.slice(ansMatch.index + ansMatch[0].length)).trim();
  }

  // Find alternative markers A, B, C, D at line start (or inline fallback) across diverse Brazilian exam formats
  const markerPatterns = [
    // Line-start markers: A) / (A) / [A] / a) / • A) with optional space or newline after marker
    /(?:^|\n)[ \t]*(?:[•▪▸●\-][ \t]*)?[\(\[]?([A-Da-d])[\)\]][ \t\n]*/g,
    // Line-start markers with dot, dash, or colon: A. / A - / A: / a. (handles pdfjs newline right after "A.")
    /(?:^|\n)[ \t]*(?:[•▪▸●][ \t]*)?([A-Da-d])[ \t]*[.\-–—:][ \t\n]+/g,
    // Explicit "Letra A:" / "Alternativa A:" / "Opção A)"
    /(?:^|\n)[ \t]*(?:letra|alternativa|op[çc][ãa]o)[ \t]+([A-Da-d])[ \t]*[:.\-–—)][ \t\n]*/gi,
    // Inline fallback: " A) ... B) ... C) ... D) ..." or " (a) ... (b) ... (c) ... (d) ..."
    /(?:^|[\n\s])[\(\[]?([A-Da-d])[\)\]](?=[ \t]+\S)[ \t]+/g,
  ];

  for (const pattern of markerPatterns) {
    const hits: Array<{ letter: 'A' | 'B' | 'C' | 'D'; index: number; contentStart: number }> = [];
    let m: RegExpExecArray | null;
    while ((m = pattern.exec(working)) !== null) {
      const letter = m[1].toUpperCase() as 'A' | 'B' | 'C' | 'D';
      hits.push({
        letter,
        index: m.index,
        contentStart: m.index + m[0].length,
      });
    }

    // Find the last clean A -> B -> C -> D sequence in the block (avoids false positives like "A) ..." inside statement)
    let bestSeq: typeof hits | null = null;
    for (let i = 0; i < hits.length; i++) {
      if (hits[i].letter !== 'A') continue;
      const b = hits.find((h, idx) => idx > i && h.letter === 'B');
      if (!b) continue;
      const bIdx = hits.indexOf(b);
      const c = hits.find((h, idx) => idx > bIdx && h.letter === 'C');
      if (!c) continue;
      const cIdx = hits.indexOf(c);
      const d = hits.find((h, idx) => idx > cIdx && h.letter === 'D');
      if (!d) continue;
      bestSeq = [hits[i], b, c, d];
    }

    if (bestSeq) {
      const statement = working
        .slice(0, bestSeq[0].index)
        .replace(/^[\s\-–—.:]+/, '')
        .replace(/\n+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (statement.length < 12) continue;

      const alternatives = bestSeq.map((cur, idx) => {
        const end = idx < 3 ? bestSeq![idx + 1].index : working.length;
        let rawAlt = working.slice(cur.contentStart, end);
        // Strip stray 5th alternative "E)" / "(E)" / "E." if mixed concurso material is imported
        if (idx === 3) {
          const eMatch = /(?:^|\n)[ \t]*(?:[•▪▸●\-][ \t]*)?(?:[\(\[]?[Ee][\)\]]|[Ee][ \t]*[.\-–—:])[ \t\n]+/.exec(rawAlt);
          if (eMatch && eMatch.index >= 4) {
            rawAlt = rawAlt.slice(0, eMatch.index);
          }
        }
        const text = rawAlt
          .replace(/\n+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 900);
        return { letter: cur.letter, text };
      });

      if (alternatives.every((a) => a.text.length >= 2)) {
        return { statement: statement.slice(0, 3900), alternatives, inlineAnswer, inlineComment };
      }
    }
  }

  return null;
}

/**
 * Strategy C fallback: segments questions directly by detecting sequential A -> B -> C -> D
 * alternative clusters when a PDF lacks standard numbering or mixes unnumbered formats.
 */
function segmentByAlternativeClusters(bodyText: string): Array<{ num: number; content: string }> {
  const markerRegex =
    /(?:^|\n)[ \t]*(?:[•▪▸●\-][ \t]*)?(?:[\(\[]?([A-Da-d])[\)\]][ \t\n]*|([A-Da-d])[ \t]*[.\-–—:][ \t\n]+)/g;
  const hits: Array<{ letter: 'A' | 'B' | 'C' | 'D'; index: number; contentStart: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = markerRegex.exec(bodyText)) !== null) {
    const rawLetter = (m[1] || m[2] || '').toUpperCase();
    if (rawLetter === 'A' || rawLetter === 'B' || rawLetter === 'C' || rawLetter === 'D') {
      hits.push({ letter: rawLetter, index: m.index, contentStart: m.index + m[0].length });
    }
  }

  // Group non-overlapping sequential A -> B -> C -> D clusters
  const clusters: Array<{ a: number; dContentStart: number }> = [];
  let cursor = 0;
  while (cursor < hits.length) {
    if (hits[cursor].letter !== 'A') {
      cursor++;
      continue;
    }
    const aHit = hits[cursor];
    let bIdx = -1;
    for (let j = cursor + 1; j < hits.length && j <= cursor + 6; j++) {
      if (hits[j].letter === 'B') {
        bIdx = j;
        break;
      }
      if (hits[j].letter === 'A') break;
    }
    if (bIdx === -1) {
      cursor++;
      continue;
    }
    let cIdx = -1;
    for (let j = bIdx + 1; j < hits.length && j <= bIdx + 4; j++) {
      if (hits[j].letter === 'C') {
        cIdx = j;
        break;
      }
      if (hits[j].letter === 'A') break;
    }
    if (cIdx === -1) {
      cursor = bIdx + 1;
      continue;
    }
    let dIdx = -1;
    for (let j = cIdx + 1; j < hits.length && j <= cIdx + 4; j++) {
      if (hits[j].letter === 'D') {
        dIdx = j;
        break;
      }
      if (hits[j].letter === 'A') break;
    }
    if (dIdx === -1) {
      cursor = cIdx + 1;
      continue;
    }
    clusters.push({ a: aHit.index, dContentStart: hits[dIdx].contentStart });
    cursor = dIdx + 1;
  }

  if (clusters.length === 0) return [];

  const blocks: Array<{ num: number; content: string }> = [];
  let blockStart = 0;

  for (let i = 0; i < clusters.length; i++) {
    let blockEnd = bodyText.length;
    if (i + 1 < clusters.length) {
      const gapStart = clusters[i].dContentStart;
      const nextA = clusters[i + 1].a;
      const gap = bodyText.slice(gapStart, nextA);

      // Find the cleanest boundary between end of alternative D (plus optional gabarito) and start of next statement
      let splitOffset = -1;

      // Priority 1: explicit header for next question inside the gap
      const headerInGap =
        /\n[ \t]*(?:(?:QUEST[ÃA]O|EXERC[ÍI]CIO|PERGUNTA|ITEM|Q\.?)[ \t]*\d+|\d{1,5}[ \t]*[.)\-–—][ \t]+|\((?:FGV|OAB|CESPE|CEBRASPE|VUNESP|FCC|EXAME|\d{1,2}[º°o]))/i.exec(
          gap,
        );
      if (headerInGap && headerInGap.index >= 8) {
        splitOffset = headerInGap.index;
      }

      // Priority 2: double newline after an inline gabarito/comment or after D ends with terminal punctuation
      if (splitOffset === -1) {
        const blankBreaks = Array.from(gap.matchAll(/\n\s*\n/g));
        for (const br of blankBreaks) {
          const idx = br.index ?? 0;
          if (idx < 10) continue;
          const remaining = gap.slice(idx).trim();
          if (remaining.length >= 25) {
            splitOffset = idx;
            break;
          }
        }
      }

      // Priority 3: first line break after sentence punctuation (., ?, !, ;) where enough text remains for next statement
      if (splitOffset === -1) {
        const lineBreaks = Array.from(gap.matchAll(/[.?!;][ \t]*\n/g));
        for (const br of lineBreaks) {
          const idx = (br.index ?? 0) + 1;
          if (idx < 10) continue;
          const remaining = gap.slice(idx).trim();
          if (remaining.length >= 30) {
            splitOffset = idx;
            break;
          }
        }
      }

      blockEnd = splitOffset !== -1 ? gapStart + splitOffset : Math.max(gapStart + 10, nextA - Math.floor((nextA - gapStart) * 0.6));
    }

    const slice = bodyText.slice(blockStart, blockEnd).trim();
    if (slice.length >= 30) {
      blocks.push({ num: i + 1, content: slice });
    }
    blockStart = blockEnd;
  }

  return blocks;
}

/**
 * Splits large extracted PDF text into clean, question-safe chunks for sequential AI batch processing
 * (allowing unlimited pages & questions without hitting single-request size or timeout limits).
 */
export function splitTextIntoAiChunks(rawInput: string, maxCharsPerChunk = 18000): string[] {
  const cleaned = cleanExamText(rawInput);
  if (!cleaned) return [];
  if (cleaned.length <= maxCharsPerChunk) return [cleaned];

  // Collect likely question-start offsets so we cut cleanly between questions
  const cutPoints = new Set<number>([0]);
  const boundaryRegex =
    /(?:^|\n)[ \t]*(?:(?:QUEST[ÃA]O(?:\s+N[º°o.]?)?|EXERC[ÍI]CIO|PERGUNTA|ITEM|Q\.?|#)[ \t]*0*\d{1,5}\b|0*\d{1,5}[ªº°]\s+QUEST[ÃA]O|0*\d{1,5}(?:[ \t]*[.)\-–—][ \t]+|[ \t]*\n[ \t]*)(?=[(\[0-9"“'‘A-Za-zÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇ]))/gi;
  let m: RegExpExecArray | null;
  while ((m = boundaryRegex.exec(cleaned)) !== null) {
    if (m.index > 0) cutPoints.add(m.index);
  }

  const sortedCuts = Array.from(cutPoints).sort((a, b) => a - b);
  const chunks: string[] = [];
  let chunkStart = 0;

  while (chunkStart < cleaned.length) {
    const targetEnd = chunkStart + maxCharsPerChunk;
    if (targetEnd >= cleaned.length) {
      const tail = cleaned.slice(chunkStart).trim();
      if (tail.length >= 30) chunks.push(tail);
      break;
    }

    // Find the farthest clean question boundary <= targetEnd
    let chosenCut = -1;
    for (let i = sortedCuts.length - 1; i >= 0; i--) {
      const pos = sortedCuts[i];
      if (pos > chunkStart + Math.floor(maxCharsPerChunk * 0.35) && pos <= targetEnd) {
        chosenCut = pos;
        break;
      }
    }

    // Fallback to paragraph break (\n\n) or line break (\n) if no explicit header fell in range
    if (chosenCut === -1) {
      const paraCut = cleaned.lastIndexOf('\n\n', targetEnd);
      if (paraCut > chunkStart + Math.floor(maxCharsPerChunk * 0.35)) {
        chosenCut = paraCut;
      } else {
        const lineCut = cleaned.lastIndexOf('\n', targetEnd);
        chosenCut = lineCut > chunkStart + Math.floor(maxCharsPerChunk * 0.35) ? lineCut : targetEnd;
      }
    }

    const piece = cleaned.slice(chunkStart, chosenCut).trim();
    if (piece.length >= 30) {
      chunks.push(piece);
    }
    chunkStart = chosenCut;
  }

  return chunks;
}

/**
 * Deterministically parses OAB/FGV questions from extracted PDF or pasted text WITHOUT any AI API.
 */
export function parseOabQuestionsFromText(
  rawInput: string,
  options: {
    examEdition?: string;
    year?: number;
    fileName?: string;
    gabaritoText?: string;
    maxQuestions?: number;
  } = {},
): LocalPdfParseResult {
  const cleaned = cleanExamText(rawInput);

  // Detect exam edition & year automatically from PDF text if not provided
  const editionMatch = /(\d{1,2})\s*[º°o]\s*Exame\s+de\s+Ordem/i.exec(cleaned);
  const yearMatch = /\b(20[1-3]\d)\b/.exec(cleaned);
  const detectedEdition =
    options.examEdition?.trim() || (editionMatch ? `${editionMatch[1]}º Exame OAB` : 'Exame OAB');
  const detectedYear = options.year || (yearMatch ? Number(yearMatch[1]) : new Date().getFullYear());
  // 0 or undefined means UNLIMITED (extract every single question in the PDF)
  const safeMax =
    options.maxQuestions && options.maxQuestions > 0 ? options.maxQuestions : Number.POSITIVE_INFINITY;

  // Separate optional trailing GABARITO section if present inside the same PDF
  let bodyText = cleaned;
  let embeddedGabaritoText = '';
  const gabSectionMatch = /\n\s*gabarito(?:\s+(?:oficial|preliminar|definitivo))?\s*(?:\n|:)/i.exec(cleaned);
  if (gabSectionMatch && gabSectionMatch.index > cleaned.length * 0.45) {
    bodyText = cleaned.slice(0, gabSectionMatch.index).trim();
    embeddedGabaritoText = cleaned.slice(gabSectionMatch.index).trim();
  }

  const gabaritoMap = new Map<number, 'A' | 'B' | 'C' | 'D'>();
  const lupaMap = new Map<number, ParsedLupaItem>();

  if (embeddedGabaritoText) {
    parseGabaritoText(embeddedGabaritoText).forEach((v, k) => gabaritoMap.set(k, v));
    const embeddedLupa = parseLupaMaterialFromText(embeddedGabaritoText, options.fileName);
    if (embeddedLupa.isLupaMaterial) {
      embeddedLupa.quickGabarito.forEach((v, k) => gabaritoMap.set(k, v));
      embeddedLupa.byQuestionNumber.forEach((item, num) => {
        lupaMap.set(num, item);
        if (item.hasDetectedAnswer) gabaritoMap.set(num, item.correctOption);
      });
    }
  }
  if (options.gabaritoText?.trim()) {
    parseGabaritoText(options.gabaritoText).forEach((v, k) => gabaritoMap.set(k, v));
    const externalLupa = parseLupaMaterialFromText(options.gabaritoText);
    if (externalLupa.isLupaMaterial) {
      externalLupa.quickGabarito.forEach((v, k) => gabaritoMap.set(k, v));
      externalLupa.byQuestionNumber.forEach((item, num) => {
        lupaMap.set(num, item);
        if (item.hasDetectedAnswer) gabaritoMap.set(num, item.correctOption);
      });
    }
  }
  let lupaEnrichedCount = 0;

  // Split into question blocks using 3 complementary strategies and pick whichever yields MORE valid questions
  const buildBlocksFromMatches = (
    matches: Array<{ num: number; start: number; contentStart: number }>,
  ): Array<{ num: number; content: string }> => {
    const out: Array<{ num: number; content: string }> = [];
    for (let i = 0; i < matches.length; i++) {
      const cur = matches[i];
      const nextStart = i + 1 < matches.length ? matches[i + 1].start : bodyText.length;
      out.push({ num: cur.num, content: bodyText.slice(cur.contentStart, nextStart).trim() });
    }
    return out;
  };

  // Strategy A: Explicit headers ("QUESTÃO N", "Questão nº 12", "Q. 1", "EXERCÍCIO 1", "#01", "1ª QUESTÃO")
  const explicitRegex =
    /(?:^|\n)[ \t]*(?:(?:QUEST[ÃA]O(?:\s+N[º°o.]?)?|EXERC[ÍI]CIO|PERGUNTA|ITEM|Q\.?|#)[ \t]*0*(\d{1,5})|0*(\d{1,5})[ªº°][ \t]+QUEST[ÃA]O)\b[ \t]*[:.\-–—)]*[ \t]*/gi;
  const explicitMatches: Array<{ num: number; start: number; contentStart: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = explicitRegex.exec(bodyText)) !== null) {
    const num = Number(m[1] || m[2]);
    if (num >= 1 && num <= 99999) {
      explicitMatches.push({ num, start: m.index, contentStart: m.index + m[0].length });
    }
  }
  const explicitBlocks = buildBlocksFromMatches(explicitMatches);

  // Strategy B: Numbered lines ("1\n...", "1. (FGV/2024)...", "01) [OAB]...", "125 - ...") including "(", "[", digits
  const numberedRegex =
    /(?:^|\n)[ \t]*0*(\d{1,5})(?:[ \t]*[.)\-–—][ \t]+|[ \t]*\n[ \t]*)(?=[(\[0-9"“'‘A-Za-zÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇáàâãéèêíïóôõöúç])/g;
  const numMatches: Array<{ num: number; start: number; contentStart: number }> = [];
  while ((m = numberedRegex.exec(bodyText)) !== null) {
    const num = Number(m[1]);
    if (num >= 1 && num <= 99999) {
      const prev = numMatches[numMatches.length - 1];
      // Guard against standalone 4-digit years (1900..2099) unless strictly sequential after prev
      const looksLikeYear = num >= 1900 && num <= 2099 && (!prev || num !== prev.num + 1);
      if (looksLikeYear) continue;
      // Allow sequential numbering, moderate skips in filtered apostilas (+50), and clean restarts (1..5) for combined exams
      const isSequential = !prev || num === prev.num + 1 || (num > prev.num && num - prev.num <= 50);
      const isNewExamRestart = Boolean(prev && prev.num >= 5 && num >= 1 && num <= 5);
      if (isSequential || isNewExamRestart) {
        numMatches.push({ num, start: m.index, contentStart: m.index + m[0].length });
      }
    }
  }
  const numberedBlocks = buildBlocksFromMatches(numMatches);

  // Strategy C: Direct A -> B -> C -> D alternative-cluster segmentation (recovers unnumbered / irregular PDFs)
  const clusterBlocks = segmentByAlternativeClusters(bodyText);

  const countValid = (candidate: Array<{ num: number; content: string }>) =>
    candidate.reduce((acc, blk) => acc + (extractAlternatives(blk.content) ? 1 : 0), 0);

  const candidates = [
    { name: 'explicit', blocks: explicitBlocks, valid: countValid(explicitBlocks) },
    { name: 'numbered', blocks: numberedBlocks, valid: countValid(numberedBlocks) },
    { name: 'cluster', blocks: clusterBlocks, valid: countValid(clusterBlocks) },
  ];
  candidates.sort((a, b) => b.valid - a.valid);

  let blocks: Array<{ num: number; content: string }> = [];
  if (candidates[0].valid > 0) {
    blocks = candidates[0].blocks;
  } else if (bodyText.length > 60) {
    blocks = [{ num: 1, content: bodyText }];
  }

  const isFullExam = blocks.length >= 30;
  const parsedQuestions: ParsedLocalQuestion[] = [];
  const seenFingerprints = new Set<string>();
  const seenNumbers = new Set<number>();
  const skippedQuestionNumbers: number[] = [];
  let hasRestartedNumbering = false;
  let lastAcceptedNum = 0;
  let detectedAnswersCount = 0;
  let duplicateInFileCount = 0;

  for (const blk of blocks) {
    if (parsedQuestions.length >= safeMax) break;
    const ext = extractAlternatives(blk.content);
    if (!ext) {
      if (!seenNumbers.has(blk.num)) skippedQuestionNumbers.push(blk.num);
      continue;
    }

    // Deduplicate by normalized statement fingerprint so multi-exam PDFs (multiple Q1..Q80) keep ALL distinct questions
    const fingerprint = normalizeQuestionFingerprint(ext.statement);
    if (seenFingerprints.has(fingerprint)) {
      duplicateInFileCount++;
      continue;
    }
    seenFingerprints.add(fingerprint);

    if (lastAcceptedNum >= 5 && blk.num <= lastAcceptedNum) {
      hasRestartedNumbering = true;
    }
    lastAcceptedNum = blk.num;

    const sequentialNumber = hasRestartedNumbering ? parsedQuestions.length + 1 : blk.num;
    seenNumbers.add(sequentialNumber);

    const fullText = `${ext.statement} ${ext.alternatives.map((a) => a.text).join(' ')}`;
    // Tie-breaker order uses 1..80 modulo position when full official exam(s) are parsed
    const orderSlot = blk.num >= 1 && blk.num <= 80 ? blk.num : ((blk.num - 1) % 80) + 1;
    const matchedLupa = lupaMap.get(sequentialNumber) || lupaMap.get(blk.num);

    const discipline = matchedLupa?.discipline || classifyDiscipline(fullText, orderSlot, isFullExam);
    const subject = matchedLupa?.theme ? matchedLupa.theme : inferSubject(ext.statement, discipline);
    const extractedRefs = extractLegalRefs(
      `${fullText} ${ext.inlineComment || ''}`,
      discipline,
    );
    const legalBasis = matchedLupa?.legalBasis || extractedRefs.legalBasis;
    const lawArticle = matchedLupa?.lawArticle || extractedRefs.lawArticle;

    const gabaritoFromKey =
      (matchedLupa?.hasDetectedAnswer ? matchedLupa.correctOption : undefined) ||
      gabaritoMap.get(sequentialNumber) ||
      gabaritoMap.get(blk.num);
    const resolvedCorrect = ext.inlineAnswer || gabaritoFromKey;
    if (resolvedCorrect) detectedAnswersCount++;
    if (matchedLupa) lupaEnrichedCount++;

    const correctOption: 'A' | 'B' | 'C' | 'D' = resolvedCorrect || 'A';
    const explanation = matchedLupa
      ? matchedLupa.formattedExplanation
      : ext.inlineComment
      ? ext.inlineComment.slice(0, 3900)
      : resolvedCorrect
      ? `Gabarito oficial: Alternativa ${correctOption}. Referência principal: ${legalBasis} (${lawArticle}).`
      : `Questão extraída de ${detectedEdition} (${detectedYear}). Selecione ou aplique o gabarito oficial para completar o comentário.`;

    parsedQuestions.push({
      questionNumber: sequentialNumber,
      discipline,
      subject: subject.slice(0, 140),
      board: 'FGV',
      examNumber: detectedEdition.slice(0, 40),
      year: detectedYear,
      difficulty: ext.statement.length > 700 ? 'dificil' : ext.statement.length > 350 ? 'media' : 'facil',
      statement: ext.statement,
      alternatives: ext.alternatives,
      correctOption,
      hasDetectedAnswer: Boolean(resolvedCorrect),
      explanation,
      wrongAlternativesAnalysis: '',
      legalBasis,
      lawArticle,
      jurisprudence: '',
      memoryTip: matchedLupa?.memoryTip || '',
      originReference: `${detectedEdition} · Q${sequentialNumber}${options.fileName ? ` (${options.fileName})` : ''}`.slice(
        0,
        190,
      ),
    });
  }

  // Detect any numeric gaps inside single monotonic exam (e.g. if Q14 was missed between Q1..Q80)
  if (!hasRestartedNumbering && parsedQuestions.length >= 5) {
    const highestNum = parsedQuestions.reduce((mx, q) => Math.max(mx, q.questionNumber), 0);
    const upperBound = Number.isFinite(safeMax) ? Math.min(highestNum, safeMax) : highestNum;
    for (let n = 1; n <= upperBound; n++) {
      if (!seenNumbers.has(n) && !skippedQuestionNumbers.includes(n)) {
        skippedQuestionNumbers.push(n);
      }
    }
    skippedQuestionNumbers.sort((a, b) => a - b);
  }

  const examTitle = `Simulado Oficial — ${detectedEdition} (${detectedYear})`;
  const summary = `${parsedQuestions.length} questões extraídas diretamente do PDF (modo local, sem API) referentes ao ${detectedEdition}.`;
  const gabaritoNotes = parsedQuestions
    .map((q) => `Q${String(q.questionNumber).padStart(2, '0')}: ${q.correctOption}`)
    .join(' · ')
    .slice(0, 3900);

  return {
    examTitle: examTitle.slice(0, 180),
    examEdition: detectedEdition.slice(0, 60),
    year: detectedYear,
    summary: summary.slice(0, 1900),
    gabaritoNotes,
    detectedAnswersCount,
    detectedBlocksCount: Math.max(blocks.length, parsedQuestions.length + skippedQuestionNumbers.length),
    skippedQuestionNumbers,
    duplicateInFileCount,
    lupaEnrichedCount,
    questions: parsedQuestions,
    rawTextPreview: cleaned.slice(0, 4000),
  };
}
