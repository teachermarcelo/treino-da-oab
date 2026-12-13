export type LupaTokenKind = 'normal' | 'command' | 'trap' | 'priority' | 'noise';

export interface LupaSegment {
  text: string;
  kind: LupaTokenKind;
  tip?: string;
}

export interface LupaAnalysisSummary {
  commandSentence: string | null;
  commandType: 'correta' | 'incorreta' | 'neutro';
  trapsFound: string[];
  prioritiesFound: string[];
  noiseSentencesCount: number;
}

export interface LupaGuideStep {
  letter: 'L' | 'U' | 'P' | 'A';
  title: string;
  subtitle: string;
  description: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
}

export const LUPA_STEPS: LupaGuideStep[] = [
  {
    letter: 'L',
    title: 'Localize o comando',
    subtitle: 'Leia a última frase primeiro',
    description:
      'Antes de ler a história toda, vá direto para a pergunta final: "Assinale a correta" ou "a incorreta"? Isso define o alvo da sua leitura. Metade dos erros na 1ª Fase nasce de responder o contrário do que foi pedido.',
    accentBg: 'bg-blue-50',
    accentText: 'text-blue-900',
    accentBorder: 'border-blue-300',
  },
  {
    letter: 'U',
    title: 'Underline as armadilhas',
    subtitle: 'Circule palavras-armadilha',
    description:
      'Marque termos restritivos ou absolutos: sempre, nunca, somente, exceto, salvo, independentemente, obrigatoriamente, prescinde, defeso. A resposta mora nessas palavras — a FGV troca apenas uma e transforma a alternativa em falsa.',
    accentBg: 'bg-red-50',
    accentText: 'text-red-900',
    accentBorder: 'border-red-300',
  },
  {
    letter: 'P',
    title: 'Peneire o enunciado',
    subtitle: 'Risque o enfeite e fique com o fato jurídico',
    description:
      'Separe o fato que gera consequência jurídica do enfeite colocado para cansar e confundir. Nome próprio, cidade, profissão irrelevante, empresa fictícia e conversa informal quase nunca mudam o artigo aplicável.',
    accentBg: 'bg-slate-100',
    accentText: 'text-slate-800',
    accentBorder: 'border-slate-300',
  },
  {
    letter: 'A',
    title: 'Aplique a lei e elimine',
    subtitle: 'Qual artigo resolve isso?',
    description:
      'Com o fato jurídico limpo, pergunte: "qual artigo ou súmula resolve isso?" Primeiro elimine o absurdo evidente; depois risque as alternativas que contradizem a lei seca. A correta aparece por eliminação segura.',
    accentBg: 'bg-emerald-50',
    accentText: 'text-emerald-900',
    accentBorder: 'border-emerald-300',
  },
];

export const LUPA_TRAP_WORDS: Array<{ word: string; danger: string; example: string }> = [
  {
    word: 'Sempre / Nunca / Jamais',
    danger: 'Generalização absoluta — o Direito quase sempre tem exceção prevista em lei.',
    example: '"O advogado nunca poderá..." → verifique se existe exceção no EAOAB.',
  },
  {
    word: 'Somente / Apenas / Exclusivamente / Unicamente',
    danger: 'Restringe uma hipótese quando a lei prevê outros casos possíveis.',
    example: '"Somente o Ministério Público pode propor..." → desconfie se há outros legitimados.',
  },
  {
    word: 'Exceto / Salvo / Ressalvado',
    danger: 'Inverte o raciocínio no meio da frase ou pede a única alternativa fora da regra.',
    example: '"Todas são sanções disciplinares, EXCETO..." → você busca a falsa.',
  },
  {
    word: 'Independentemente / Obrigatoriamente',
    danger: 'A FGV retira ou cria um requisito legal que o artigo exige (ou dispensa).',
    example: '"Independentemente de autorização judicial..." → confira se a CF exige ordem judicial.',
  },
  {
    word: 'Prescinde vs. Imprescindível',
    danger: 'Pegadinha clássica de vocabulário: PRESCINDE = dispensa (não precisa). IMPRESCINDÍVEL = indispensável.',
    example: '"Prescinde de intimação" significa que NÃO precisa de intimação!',
  },
  {
    word: 'Defeso / Vedado',
    danger: 'DEFESO significa PROIBIDO (não significa "defendido" nem "permitido").',
    example: '"É defeso ao advogado..." = É PROIBIDO ao advogado.',
  },
  {
    word: 'Em qualquer hipótese / De forma absoluta',
    danger: 'Quase sempre falso em Constitucional, Administrativo e Processo.',
    example: '"A inviolabilidade do escritório é absoluta" → falso, há hipótese legal de quebra.',
  },
  {
    word: 'Não poderá / Não admite / É incabível',
    danger: 'Negações escondidas que invertem totalmente a afirmação na leitura rápida.',
    example: 'Leia devagar toda alternativa iniciada por "Não..." ou "Em nenhuma hipótese...".',
  },
];

export const LUPA_PRIORITY_WORDS: Array<{ category: string; terms: string; why: string }> = [
  {
    category: 'Comando da Questão',
    terms: 'assinale a correta · assinale a incorreta · NÃO se aplica · exceto · à luz da Lei',
    why: 'Define se você busca a certa ou a errada e qual diploma legal deve usar.',
  },
  {
    category: 'Prazos & Marcos Temporais',
    terms: 'dias úteis · dias corridos · 5 dias · 15 dias · 30 dias · 2 anos · 5 anos · prescrição · decadência',
    why: 'A FGV adora trocar prazo de recurso, prescrição ou decadência por poucos dias.',
  },
  {
    category: 'Competência & Legitimidade',
    terms: 'competência privativa · concorrente · STF · STJ · Justiça Federal · Justiça do Trabalho · legitimidade ativa',
    why: 'Mudar o órgão competente ou quem pode propor a ação invalida toda a alternativa.',
  },
  {
    category: 'Diplomas, Artigos & Súmulas',
    terms: 'Estatuto da OAB (Lei 8.906/94) · CF/88 · CPC · CPP · CLT · CDC · CTN · Súmula Vinculante',
    why: 'Mostra exatamente qual ramo do Direito e qual regra específica resolvem o caso.',
  },
  {
    category: 'Qualificadores Jurídicos',
    terms: 'em regra · excepcionalmente · dolo · culpa · boa-fé · subsidiária · solidária · objetiva · subjetiva',
    why: 'Diferenciam responsabilidade civil, penal, tributária e trabalhista em uma única palavra.',
  },
];

export const LUPA_NOISE_PATTERNS_GUIDE: Array<{ item: string; action: string }> = [
  {
    item: 'Nomes próprios, apelidos e parentesco irrelevante',
    action: 'Substitua mentalmente por "Autor", "Réu", "Advogado" ou "Empregado".',
  },
  {
    item: 'Cidades, bairros, cenários e conversas informais',
    action: 'Ex.: "conversa no departamento de uma empresa de aviação" → risque! Só importe-se com o local se definir competência territorial.',
  },
  {
    item: 'Profissão, idade ou história de vida sem efeito legal',
    action: 'Só preserve idade se influenciar ECA, inimputabilidade, idoso, previdenciário ou capacidade civil.',
  },
  {
    item: 'Adjetivos dramáticos e opiniões dos personagens',
    action: 'Ex.: "muito indignado", "após longa discussão", "em festa de aniversário" → zero efeito na lei seca.',
  },
];

export const LUPA_Q7_47_EXAMPLE = {
  title: 'Exemplo prático — Questão 7 do 47º Exame da OAB',
  statement:
    'Durante uma conversa informal no departamento jurídico de uma grande empresa de aviação em São Paulo, dois estagiários discutiam sobre as penalidades previstas no Estatuto da Advocacia. O primeiro afirmou que existe pena de aposentadoria compulsória para o advogado reincidente; o segundo afirmou que a pena de censura é sempre aplicada de forma pública. À luz do Estatuto da Advocacia (Lei nº 8.906/1994), assinale a afirmativa correta.',
  steps: [
    {
      letter: 'L' as const,
      label: 'Comando localizado',
      detail: '"assinale a afirmativa correta" (busca a alternativa 100% verdadeira segundo o EAOAB).',
    },
    {
      letter: 'U' as const,
      label: 'Armadilhas sublinhadas',
      detail: '"aposentadoria compulsória", "sempre" e "censura pública".',
    },
    {
      letter: 'P' as const,
      label: 'Ruído peneirado (riscado)',
      detail: 'Conversa informal no departamento jurídico de empresa de aviação em São Paulo → enfeite puro. Fato real: quais são as sanções disciplinares da OAB?',
    },
    {
      letter: 'A' as const,
      label: 'Lei aplicada + Eliminação',
      detail: 'EAOAB, art. 35: as sanções disciplinares são apenas censura, suspensão, exclusão e multa. Aposentadoria compulsória não existe na OAB e a censura nunca é pública → os dois erraram (Resposta B).',
    },
  ],
};

// Regex patterns for deterministic live highlighting
const COMMAND_REGEX =
  /(?:(?:assinale|marque|indique|aponte|escolha)\s+a\s+(?:afirmativa|alternativa|op[çc][ãa]o|assertiva|resposta)\s+(?:correta|incorreta|errada|falsa|verdadeira)[^.?!]*[.?!]?|(?:todas\s+as\s+alternativas[^.?!]*exceto[^.?!]*[.?!]?)|(?:com\s+base\s+no\s+(?:caso|enunciado|disposto)[^.?!]*(?:assinale|marque|indique)[^.?!]*[.?!]?)|(?:[àa]\s+luz\s+d[oa][^,.;:]*,\s*(?:assinale|marque|indique)[^.?!]*[.?!]?))/gi;

const TRAP_REGEX =
  /\b(?:sempre|nunca|jamais|somente|apenas|exclusivamente|unicamente|exceto|salvo|ressalvad[oa]s?|independentemente|obrigatoriamente|necessariamente|absolutamente|absolut[oa]|incondicionalmente|prescinde[mn]?|imprescind[íi]ve(?:l|is)|defes[oa]|vedad[oa]s?|proibid[oa]s?|incab[íi]ve(?:l|is)|em\s+qualquer\s+(?:hip[óo]tese|caso)|em\s+nenhuma\s+hip[óo]tese|n[ãa]o\s+(?:pode|poder[áa]|admite|cabe|caber[áa]|depende|exige)|em\s+regra|excepcionalmente)\b/gi;

const PRIORITY_REGEX =
  /(?:Lei\s+(?:Complementar\s+)?n[º°o.]?\s*[\d.]+(?:\/\d{2,4})?|Art(?:igo|\.)?\s*\d+[º°o]?(?:\s*,\s*(?:§\s*\d+[º°o]?|[IVXLCDM]+))?|S[úu]mula(?:\s+Vinculante)?\s+n?[º°o.]?\s*\d+|\b\d+\s*(?:dias(?:\s+[úu]teis|\s+corridos)?|meses|anos|horas)\b|\b(?:CF\/88|Constitui[çc][ãa]o\s+Federal|Estatuto\s+da\s+Advocacia|EAOAB|CPC|CPP|CLT|CDC|CTN|ECA|STF|STJ|TST|TSE|OAB|prazo|prescri[çc][ãa]o|decad[êe]ncia|compet[êe]ncia|legitimidade|nulidade|prerrogativa|inviolabilidade|honor[áa]rios|incompatibilidade|impedimento|san[çc][ãa]o|censura|suspens[ãa]o|exclus[ãa]o|multa|recurso|embargos|agravo|apela[çc][ãa]o|habeas\s+corpus|mandado\s+de\s+seguran[çc]a|tutela|pris[ãa]o|flagrante|dolo|culpa|justa\s+causa|rescis[ãa]o|responsabilidade\s+(?:objetiva|subjetiva|solid[áa]ria|subsidi[áa]ria))\b)/gi;

const NOISE_PHRASE_REGEX =
  /(?:durante\s+uma?\s+(?:conversa|jantar|almo[çc]o|viagem|reuni[ãa]o\s+informal|festa)[^,.;]*|na\s+cidade\s+de\s+[A-ZÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇ][^\.,;]{2,35}|residente\s+e\s+domiciliad[oa]\s+em\s+[^,.;]{2,40}|natural\s+de\s+[A-ZÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇ][^\.,;]{2,30}|aos\s+\d{1,2}\s+anos\s+de\s+idade|em\s+uma?\s+(?:grande\s+)?empresa\s+de\s+[^,.;]{3,40}|muito\s+(?:indignad[oa]|preocupad[oa]|nervos[oa]|chatead[oa])|ap[óo]s\s+longa\s+discuss[ãa]o)/gi;

export interface LupaHighlightOptions {
  showCommand?: boolean;
  showTraps?: boolean;
  showNoise?: boolean;
  showPriority?: boolean;
}

/**
 * Tokenizes a question statement or alternative into non-overlapping LUPA highlighted segments.
 */
export function highlightTextWithLupa(
  text: string,
  options: LupaHighlightOptions = {},
): LupaSegment[] {
  if (!text) return [];
  const {
    showCommand = true,
    showTraps = true,
    showNoise = true,
    showPriority = true,
  } = options;

  interface Span {
    start: number;
    end: number;
    kind: LupaTokenKind;
    priorityOrder: number;
    tip: string;
  }

  const spans: Span[] = [];

  const collect = (regex: RegExp, kind: LupaTokenKind, priorityOrder: number, tip: string) => {
    const re = new RegExp(regex.source, regex.flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      if (m[0].length === 0) break;
      spans.push({
        start: m.index,
        end: m.index + m[0].length,
        kind,
        priorityOrder,
        tip,
      });
    }
  };

  if (showTraps) {
    collect(TRAP_REGEX, 'trap', 4, 'U — Palavra-armadilha: verifique restrição, negação ou exceção');
  }
  if (showCommand) {
    collect(COMMAND_REGEX, 'command', 3, 'L — Comando da questão: define o que você deve assinalar');
  }
  if (showPriority) {
    collect(PRIORITY_REGEX, 'priority', 2, 'A — Núcleo jurídico prioritário (lei, prazo ou instituto)');
  }
  if (showNoise) {
    collect(NOISE_PHRASE_REGEX, 'noise', 1, 'P — Ruído/enfeite narrativo: pode riscar mentalmente');
  }

  // Sort by highest priority first, then earliest start, then longest span
  spans.sort((a, b) => {
    if (b.priorityOrder !== a.priorityOrder) return b.priorityOrder - a.priorityOrder;
    if (a.start !== b.start) return a.start - b.start;
    return b.end - a.end;
  });

  // Keep non-overlapping spans (higher priority wins)
  const accepted: Span[] = [];
  for (const sp of spans) {
    const overlaps = accepted.some((acc) => sp.start < acc.end && sp.end > acc.start);
    if (!overlaps) accepted.push(sp);
  }
  accepted.sort((a, b) => a.start - b.start);

  const segments: LupaSegment[] = [];
  let cursor = 0;
  for (const sp of accepted) {
    if (sp.start > cursor) {
      segments.push({ text: text.slice(cursor, sp.start), kind: 'normal' });
    }
    segments.push({ text: text.slice(sp.start, sp.end), kind: sp.kind, tip: sp.tip });
    cursor = sp.end;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), kind: 'normal' });
  }

  return segments;
}

/**
 * Summarizes LUPA findings for a full question (statement + optional alternatives)
 * to show a compact diagnostic bar above/below the question.
 */
export function analyzeQuestionWithLupa(
  statement: string,
  alternativesText: string[] = [],
): LupaAnalysisSummary {
  const fullText = `${statement} ${alternativesText.join(' ')}`;

  // Detect command sentence (prefer explicit match, otherwise last sentence of statement)
  const cmdMatches = statement.match(new RegExp(COMMAND_REGEX.source, COMMAND_REGEX.flags));
  let commandSentence: string | null = cmdMatches?.[cmdMatches.length - 1]?.trim() || null;
  if (!commandSentence) {
    const sentences = statement
      .split(/(?<=[.?!])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    commandSentence = sentences.length > 0 ? sentences[sentences.length - 1] : null;
  }

  const lowerCmd = (commandSentence || '').toLowerCase();
  const commandType: 'correta' | 'incorreta' | 'neutro' =
    lowerCmd.includes('incorreta') ||
    lowerCmd.includes('errada') ||
    lowerCmd.includes('falsa') ||
    lowerCmd.includes('exceto') ||
    /\bn[ãa]o\b/.test(lowerCmd)
      ? 'incorreta'
      : lowerCmd.includes('correta') || lowerCmd.includes('verdadeira')
      ? 'correta'
      : 'neutro';

  const trapMatches = fullText.match(new RegExp(TRAP_REGEX.source, TRAP_REGEX.flags)) || [];
  const trapsFound = Array.from(new Set(trapMatches.map((t) => t.trim().toLowerCase()))).slice(0, 8);

  const priorityMatches = statement.match(new RegExp(PRIORITY_REGEX.source, PRIORITY_REGEX.flags)) || [];
  const prioritiesFound = Array.from(new Set(priorityMatches.map((p) => p.trim()))).slice(0, 8);

  const noiseMatches = statement.match(new RegExp(NOISE_PHRASE_REGEX.source, NOISE_PHRASE_REGEX.flags)) || [];

  return {
    commandSentence,
    commandType,
    trapsFound,
    prioritiesFound,
    noiseSentencesCount: noiseMatches.length,
  };
}
