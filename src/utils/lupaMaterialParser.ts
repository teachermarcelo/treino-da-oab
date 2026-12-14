import { OAB_DISCIPLINES } from '../data/oabSeedData';

export interface StructuredLupaBlocks {
  theme?: string;
  L: string;
  U: string;
  P: string;
  A: string;
}

export interface ParsedLupaItem {
  questionNumber: number;
  discipline: string;
  correctOption: 'A' | 'B' | 'C' | 'D';
  hasDetectedAnswer: boolean;
  theme: string;
  lupa: StructuredLupaBlocks;
  lawArticle: string;
  legalBasis: string;
  memoryTip: string;
  formattedExplanation: string;
}

export interface ParsedLupaMaterial {
  isLupaMaterial: boolean;
  title: string;
  examEdition: string;
  year: number;
  quickGabarito: Map<number, 'A' | 'B' | 'C' | 'D'>;
  items: ParsedLupaItem[];
  byQuestionNumber: Map<number, ParsedLupaItem>;
}

const LUPA_MARKER_PREFIX = '[MÉTODO LUPA]';

function stripAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function mapDisciplineName(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return 'Ética Profissional';
  const norm = stripAccents(cleaned);

  // Exact or close match against official OAB_DISCIPLINES
  for (const d of OAB_DISCIPLINES) {
    const dNorm = stripAccents(d.name);
    if (dNorm === norm) return d.name;
  }
  for (const d of OAB_DISCIPLINES) {
    const dNorm = stripAccents(d.name);
    if (norm.includes(dNorm) || dNorm.includes(norm)) return d.name;
  }

  // Common short aliases used in OAB PDFs
  const aliases: Array<[RegExp, string]> = [
    [/etica|estatuto.*oab/, 'Ética Profissional'],
    [/filosofia/, 'Filosofia do Direito'],
    [/constitucional/, 'Direito Constitucional'],
    [/direitos humanos|humanos/, 'Direitos Humanos'],
    [/eleitoral/, 'Direito Eleitoral'],
    [/internacional/, 'Direito Internacional'],
    [/financeiro/, 'Direito Financeiro'],
    [/tributario/, 'Direito Tributário'],
    [/administrativo/, 'Direito Administrativo'],
    [/ambiental/, 'Direito Ambiental'],
    [/crianca|adolescente|eca/, 'ECA'],
    [/consumidor|cdc/, 'Direito do Consumidor'],
    [/empresarial/, 'Direito Empresarial'],
    [/processo\s+civil|processual\s+civil/, 'Processo Civil'],
    [/\bcivil\b/, 'Direito Civil'],
    [/processo\s+penal|processual\s+penal/, 'Processo Penal'],
    [/\bpenal\b/, 'Direito Penal'],
    [/previdenciario/, 'Direito Previdenciário'],
    [/processo\s+do\s+trabalho|processual\s+do\s+trabalho/, 'Processo do Trabalho'],
    [/trabalho/, 'Direito do Trabalho'],
  ];

  for (const [rx, name] of aliases) {
    if (rx.test(norm)) return name;
  }

  return OAB_DISCIPLINES[0]?.name || 'Ética Profissional';
}

function cleanPdfSpacing(text: string): string {
  return text
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Extracts legal citation & primary statute from the "A — Aplique a lei e elimine" text.
 */
export function extractLegalReferenceFromLupa(aText: string, discipline: string): {
  lawArticle: string;
  legalBasis: string;
} {
  const citationMatches = aText.match(
    /(?:(?:CF(?:\/88)?|CRFB|EAOAB|Código\s+de\s+Ética|CED|CC(?:\/02)?|CPC(?:\/15)?|CP|CPP|CLT|CTN|CDC|ECA|LRF|LEP|LINDB|Lei\s+(?:Complementar\s+)?(?:n[º°]?\s*)?[\d./]+|LC\s+[\d./]+|Código\s+Florestal|Lei\s+de\s+[A-ZÁÉÍÓÚ][a-zà-ú]+|Convenção\s+Americana|Pacto\s+de\s+São\s+José|Lei\s+Maria\s+da\s+Penha)\s*,?\s*(?:\([^)]+\)\s*,?\s*)?(?:arts?\.?\s*[\d.\-A-Za-zº°]+(?:\s*(?:a|e|,)\s*[\d.\-A-Za-zº°]+)*(?:\s*,?\s*§+\s*[\dº°]+)?(?:\s*,?\s*[IVXLCDM]+)?(?:\s*,?\s*[a-z]\b)?)|Súmula(?:\s+Vinculante)?\s+\d+(?:\s*[,/]\s*(?:STF|STJ|TST|TSE|[IVX]+(?:\s*e\s*[IVX]+)?))+(?:\s+do\s+(?:STF|STJ|TST|TSE))?|Tema\s+\d+(?:\s*\/\s*(?:STF|STJ))?)/gi,
  );

  if (citationMatches && citationMatches.length > 0) {
    const unique = Array.from(new Set(citationMatches.map((m) => cleanPdfSpacing(m))));
    const lawArticle = unique.slice(0, 2).join('; ').slice(0, 120);
    // Derive broader legalBasis from the first citation
    const first = unique[0];
    let legalBasis = first.split(',')[0].trim();
    if (legalBasis.length < 4) legalBasis = first.slice(0, 120);
    return {
      lawArticle,
      legalBasis: legalBasis.slice(0, 160),
    };
  }

  return {
    lawArticle: 'Fundamento legal indicado no Método LUPA',
    legalBasis: `Legislação aplicável — ${discipline}`,
  };
}

/**
 * Formats structured L-U-P-A blocks into a clean, Firestore-safe string stored inside `question.explanation`.
 * Preserves full readability as plain text AND allows 100% deterministic parsing back into the 4-color UI card.
 */
export function formatLupaExplanation(lupa: StructuredLupaBlocks): string {
  const parts: string[] = [LUPA_MARKER_PREFIX];
  if (lupa.theme && lupa.theme.trim()) {
    parts.push(`Tema: ${cleanPdfSpacing(lupa.theme)}`);
  }
  parts.push(`L — Localize o comando: ${cleanPdfSpacing(lupa.L)}`);
  parts.push(`U — Palavras-armadilha: ${cleanPdfSpacing(lupa.U)}`);
  parts.push(`P — Peneire fato x ruído: ${cleanPdfSpacing(lupa.P)}`);
  parts.push(`A — Aplique a lei e elimine: ${cleanPdfSpacing(lupa.A)}`);
  return parts.join('\n').slice(0, 3900);
}

/**
 * Detects and parses structured L-U-P-A blocks from any `question.explanation` string.
 * Returns `null` for regular (non-LUPA) explanations so existing questions keep rendering normally.
 */
export function parseStructuredLupaExplanation(explanation?: string | null): StructuredLupaBlocks | null {
  if (!explanation) return null;
  const text = explanation.replace(/\r\n/g, '\n').trim();
  if (!text) return null;

  const hasMarker = text.startsWith(LUPA_MARKER_PREFIX);
  const hasLabels =
    /(?:^|\n)\s*(?:L\s*[-–—:]\s*)?Localize\s+o\s+comando\s*:/i.test(text) &&
    /(?:^|\n)\s*(?:U\s*[-–—:]\s*)?(?:Palavras-armadilha|Underline\s+as\s+armadilhas)\s*:/i.test(text) &&
    /(?:^|\n)\s*(?:P\s*[-–—:]\s*)?(?:Peneire\s+(?:fato\s*x\s*ru[ií]do|o\s+enunciado))\s*:/i.test(text) &&
    /(?:^|\n)\s*(?:A\s*[-–—:]\s*)?Aplique\s+a\s+lei\s+e\s+elimine\s*:/i.test(text);

  if (!hasMarker && !hasLabels) return null;

  const themeMatch = text.match(/(?:^|\n)\s*Tema\s*:\s*([^\n]+)/i);
  const lMatch = text.match(
    /(?:^|\n)\s*(?:L\s*[-–—:]\s*)?Localize\s+o\s+comando\s*:\s*([\s\S]*?)(?=(?:\n\s*(?:U\s*[-–—:]\s*)?(?:Palavras-armadilha|Underline\s+as\s+armadilhas)\s*:)|$)/i,
  );
  const uMatch = text.match(
    /(?:^|\n)\s*(?:U\s*[-–—:]\s*)?(?:Palavras-armadilha|Underline\s+as\s+armadilhas)\s*:\s*([\s\S]*?)(?=(?:\n\s*(?:P\s*[-–—:]\s*)?(?:Peneire\s+(?:fato\s*x\s*ru[ií]do|o\s+enunciado))\s*:)|$)/i,
  );
  const pMatch = text.match(
    /(?:^|\n)\s*(?:P\s*[-–—:]\s*)?(?:Peneire\s+(?:fato\s*x\s*ru[ií]do|o\s+enunciado))\s*:\s*([\s\S]*?)(?=(?:\n\s*(?:A\s*[-–—:]\s*)?Aplique\s+a\s+lei\s+e\s+elimine\s*:)|$)/i,
  );
  const aMatch = text.match(/(?:^|\n)\s*(?:A\s*[-–—:]\s*)?Aplique\s+a\s+lei\s+e\s+elimine\s*:\s*([\s\S]*)$/i);

  const L = cleanPdfSpacing(lMatch?.[1] || '');
  const U = cleanPdfSpacing(uMatch?.[1] || '');
  const P = cleanPdfSpacing(pMatch?.[1] || '');
  const A = cleanPdfSpacing(aMatch?.[1] || '');

  if (!L && !U && !P && !A) return null;
  return {
    theme: themeMatch?.[1] ? cleanPdfSpacing(themeMatch[1]) : undefined,
    L,
    U,
    P,
    A,
  };
}

/**
 * Strips the vertically centered L / U / P / A colored-box badge letter that pdfjs-dist
 * sometimes inserts on line 2 of wrapped rows (e.g., "L\ninteresses." or "A ex-cliente...").
 */
function cleanLupaFieldText(raw: string, badgeLetter: 'L' | 'U' | 'P' | 'A'): string {
  const rawLines = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const cleanedLines: string[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    let line = rawLines[i];

    // Drop running PDF footers/headers if any leaked into the block
    if (/^(?:Treino\s+da\s+OAB\s*[·•-].*P[aá]gina\s+\d+|Bloco\s+\d+\s*[—–-]\s*Quest[õo]es\s+\d+)/i.test(line)) {
      continue;
    }

    // Standalone badge letter on its own line
    if (line === badgeLetter) {
      continue;
    }

    // Badge letter glued at the beginning of a wrapped continuation line
    const prevLine = cleanedLines[cleanedLines.length - 1] || '';
    // Semicolons and legal abbreviations like "art." / "arts." / "inc." do NOT start a new capitalized sentence
    const prevEndedTrueSentence =
      /[.!?]$/.test(prevLine) && !/\b(?:arts?|inc|par|fls|obs|ex|sr|sra|dr|dra|n)\.$/i.test(prevLine);

    if (badgeLetter === 'L' || badgeLetter === 'U' || badgeLetter === 'P') {
      // Portuguese has no standalone uppercase word "L", "U", or "P" at line start
      if (new RegExp(`^${badgeLetter}\\s+`).test(line)) {
        line = line.replace(new RegExp(`^${badgeLetter}\\s+`), '');
      }
    } else if (badgeLetter === 'A') {
      // For "A", strip when it's clearly a mid-sentence badge artifact:
      // previous line did NOT end a true sentence, and line starts with "A " followed by lowercase/digit/quote/paren
      if (cleanedLines.length > 0 && !prevEndedTrueSentence && /^A\s+[a-záàâãéêíóôõúç0-9"'(§]/.test(line)) {
        line = line.replace(/^A\s+/, '');
      } else if (cleanedLines.length > 0 && !prevEndedTrueSentence && /^A\s+[A-ZÁÉÍÓÚ]/.test(line)) {
        // Also handles cases like "editar o Código de\nA Ética" where previous line ended with a preposition/article
        if (/\b(?:de|do|da|dos|das|no|na|nos|nas|ao|à|em|por|para|com|e|ou|o|a|os|as|um|uma|que|se)\s*$/i.test(prevLine)) {
          line = line.replace(/^A\s+/, '');
        }
      }
    }

    if (line) cleanedLines.push(line);
  }

  return cleanPdfSpacing(cleanedLines.join(' '));
}

/**
 * Extracts the quick 2-row grid gabarito table (e.g., Page 2 "Gabarito rápido — 80 respostas").
 */
function extractQuickGabarito(text: string): Map<number, 'A' | 'B' | 'C' | 'D'> {
  const map = new Map<number, 'A' | 'B' | 'C' | 'D'>();
  const lines = text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length - 1; i++) {
    const rowTokens = lines[i].split(/[\s,;|]+/).filter(Boolean);
    const nextTokens = lines[i + 1].split(/[\s,;|]+/).filter(Boolean);
    const nums = rowTokens.filter((t) => /^\d{1,4}$/.test(t));
    const letters = nextTokens.filter((t) => /^[ABCD]$/i.test(t));
    if (
      nums.length >= 2 &&
      nums.length >= rowTokens.length * 0.7 &&
      letters.length >= 2 &&
      letters.length >= nextTokens.length * 0.7 &&
      Math.abs(nums.length - letters.length) <= 2
    ) {
      const count = Math.min(nums.length, letters.length);
      for (let j = 0; j < count; j++) {
        const num = Number(nums[j]);
        const letter = letters[j].toUpperCase() as 'A' | 'B' | 'C' | 'D';
        if (num >= 1 && num <= 9999) map.set(num, letter);
      }
      i++;
    }
  }
  return map;
}

/**
 * Quick heuristic check to tell if extracted PDF/pasted text is a Método LUPA material.
 */
export function isLupaMaterialText(rawText: string): boolean {
  if (!rawText || rawText.length < 80) return false;
  const localizeHits = (rawText.match(/Localize\s+o\s+comando\s*:/gi) || []).length;
  const armadilhaHits = (rawText.match(/(?:Palavras-armadilha|Underline\s+as\s+armadilhas)\s*:/gi) || []).length;
  const peneireHits = (rawText.match(/Peneire\s+(?:fato\s*x\s*ru[ií]do|o\s+enunciado)\s*:/gi) || []).length;
  const apliqueHits = (rawText.match(/Aplique\s+a\s+lei\s+e\s+elimine\s*:/gi) || []).length;

  const coreSignals = [localizeHits, armadilhaHits, peneireHits, apliqueHits].filter((n) => n >= 1).length;
  return coreSignals >= 3 && (localizeHits >= 1 || apliqueHits >= 1);
}

/**
 * Parses a full Método LUPA PDF or text document (such as "Simulado Autoral 02 — Gabarito comentado no Método LUPA")
 * into structured per-question L-U-P-A commentaries, answer keys, disciplines, themes, and legal citations.
 */
export function parseLupaMaterialFromText(rawText: string, fileName = ''): ParsedLupaMaterial {
  const emptyResult: ParsedLupaMaterial = {
    isLupaMaterial: false,
    title: '',
    examEdition: '',
    year: new Date().getFullYear(),
    quickGabarito: new Map(),
    items: [],
    byQuestionNumber: new Map(),
  };

  if (!isLupaMaterialText(rawText)) {
    return emptyResult;
  }

  const text = rawText.replace(/\r\n/g, '\n');
  const quickGabarito = extractQuickGabarito(text);

  // Detect document title / simulado edition / year from the first ~1500 chars or filename
  const headerSlice = text.slice(0, 1500);
  const simuladoMatch =
    headerSlice.match(/(Simulado\s+Autoral\s+\d{1,3}|Simulado\s+[^\n·]{2,50}|\d{1,2}[º°o]\s*Exame(?:\s+de\s+Ordem)?(?:\s+Unificado)?)/i) ||
    fileName.match(/(Simulado[-_\s]+Autoral[-_\s]+\d{1,3}|Simulado[-_\s]+[^._]{2,40}|\d{1,2}[º°o]?[-_\s]*Exame)/i);
  const detectedTitle = simuladoMatch
    ? simuladoMatch[1].replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
    : fileName.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ').trim() || 'Material Método LUPA';

  const yearMatch = headerSlice.match(/\b(202[0-9]|203[0-5])\b/);
  const detectedYear = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();

  // Match every question header in LUPA format:
  // Examples:
  //   "Q1 · Ética Profissional Gabarito: B"
  //   "Q01 - Direito Civil | Gabarito: C"
  //   "Questão 12 · Processo Penal — Gabarito: D"
  //   "Q7 do 47º" or "Questão 1 — Ética Profissional"
  const qHeaderRegex =
    /(?:^|\n)[ \t]*(?:Q|Quest[ãa]o)[ \t]*0*(\d{1,4})\b[ \t]*(?:[·•|—–\-:.][ \t]*([^\n]*?))?(?=[ \t]*\n|$)/gi;

  interface HeaderMatch {
    index: number;
    endIndex: number;
    qNum: number;
    headerRest: string;
  }

  const headers: HeaderMatch[] = [];
  let m: RegExpExecArray | null;
  while ((m = qHeaderRegex.exec(text)) !== null) {
    const qNum = Number(m[1]);
    const headerRest = (m[2] || '').trim();
    // Ignore TOC/legend mentions like "Azul: Q1–20" or "Q1-20"
    if (/^[–—-]\s*\d+/.test(headerRest)) continue;
    // Must be followed within the next ~1200 chars by at least 2 LUPA field labels
    const lookahead = text.slice(m.index, m.index + 1600);
    const hasLupaAhead =
      /Localize\s+o\s+comando\s*:/i.test(lookahead) &&
      (/Palavras-armadilha\s*:/i.test(lookahead) ||
        /Underline\s+as\s+armadilhas\s*:/i.test(lookahead) ||
        /Aplique\s+a\s+lei\s+e\s+elimine\s*:/i.test(lookahead));
    if (!hasLupaAhead) continue;

    headers.push({
      index: m.index,
      endIndex: m.index + m[0].length,
      qNum,
      headerRest,
    });
  }

  const items: ParsedLupaItem[] = [];
  const byQuestionNumber = new Map<number, ParsedLupaItem>();

  for (let i = 0; i < headers.length; i++) {
    const cur = headers[i];
    const nextStart = i + 1 < headers.length ? headers[i + 1].index : text.length;
    const block = text.slice(cur.endIndex, nextStart);

    // Parse Gabarito and Discipline from headerRest (or early lines of block)
    const gabInHeader =
      cur.headerRest.match(/Gabarito\s*[:\-–—]?\s*\(?([ABCD])\)?/i) ||
      block.slice(0, 220).match(/Gabarito\s*[:\-–—]?\s*\(?([ABCD])\)?/i);
    const quickAns = quickGabarito.get(cur.qNum);
    const detectedAnswer = (gabInHeader?.[1]?.toUpperCase() as 'A' | 'B' | 'C' | 'D' | undefined) || quickAns;

    const rawDiscipline = cur.headerRest
      .replace(/Gabarito\s*[:\-–—]?\s*\(?[ABCD]\)?/gi, '')
      .replace(/[·•|—–\-]+$/g, '')
      .trim();
    const discipline = mapDisciplineName(rawDiscipline);

    // Extract Tema (optional, may span 1–2 lines right before Localize o comando)
    const temaMatch = block.match(
      /Tema\s*:\s*([\s\S]*?)(?=(?:^|\n)[ \t]*(?:L[ \t]+)?(?:Localize\s+o\s+comando\s*:))/i,
    );
    const theme = temaMatch ? cleanLupaFieldText(temaMatch[1], 'L') : '';

    // Extract L, U, P, A sections cleanly (stopping before optional single-letter badge prefix of next row)
    const lMatch = block.match(
      /Localize\s+o\s+comando\s*:\s*([\s\S]*?)(?=(?:^|\n)[ \t]*(?:U[ \t]+)?(?:Palavras-armadilha|Underline\s+as\s+armadilhas)\s*:)/i,
    );
    const uMatch = block.match(
      /(?:Palavras-armadilha|Underline\s+as\s+armadilhas)\s*:\s*([\s\S]*?)(?=(?:^|\n)[ \t]*(?:P[ \t]+)?Peneire\s+(?:fato\s*x\s*ru[ií]do|o\s+enunciado)\s*:)/i,
    );
    const pMatch = block.match(
      /Peneire\s+(?:fato\s*x\s*ru[ií]do|o\s+enunciado)\s*:\s*([\s\S]*?)(?=(?:^|\n)[ \t]*(?:A[ \t]+)?Aplique\s+a\s+lei\s+e\s+elimine\s*:)/i,
    );
    const aMatch = block.match(/Aplique\s+a\s+lei\s+e\s+elimine\s*:\s*([\s\S]*)$/i);

    const L = cleanLupaFieldText(lMatch?.[1] || '', 'L');
    const U = cleanLupaFieldText(uMatch?.[1] || '', 'U');
    const P = cleanLupaFieldText(pMatch?.[1] || '', 'P');
    const A = cleanLupaFieldText(aMatch?.[1] || '', 'A');

    // Require at least 2 populated LUPA blocks to consider this a valid LUPA commentary item
    const populatedCount = [L, U, P, A].filter((s) => s.length >= 4).length;
    if (populatedCount < 2) continue;

    const lupa: StructuredLupaBlocks = {
      theme: theme || undefined,
      L: L || 'Leia a frase final do enunciado para identificar exatamente o que a banca pede.',
      U: U || 'Atenção aos termos absolutos, prazos e exceções legais.',
      P: P || 'Foque no fato jurídico decisivo e descarte os detalhes acessórios.',
      A: A || 'Aplique o dispositivo legal correspondente e elimine as alternativas contrárias.',
    };

    const { lawArticle, legalBasis } = extractLegalReferenceFromLupa(lupa.A, discipline);
    const formattedExplanation = formatLupaExplanation(lupa);
    const memoryTip = `Armadilha LUPA: ${lupa.U}`.slice(0, 480);

    const item: ParsedLupaItem = {
      questionNumber: cur.qNum,
      discipline,
      correctOption: detectedAnswer || 'A',
      hasDetectedAnswer: Boolean(detectedAnswer),
      theme: theme || `${discipline} — Questão ${cur.qNum}`,
      lupa,
      lawArticle,
      legalBasis,
      memoryTip,
      formattedExplanation,
    };

    items.push(item);
    byQuestionNumber.set(cur.qNum, item);
  }

  return {
    isLupaMaterial: items.length > 0,
    title: detectedTitle,
    examEdition: detectedTitle,
    year: detectedYear,
    quickGabarito,
    items,
    byQuestionNumber,
  };
}
