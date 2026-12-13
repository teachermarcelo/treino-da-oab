import { Buffer } from 'node:buffer';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

interface ApiReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ApiRes {
  status: (code: number) => ApiRes;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const ADMIN_EMAIL = 'marcellospropaganda@gmail.com';
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0776430449';
const adminAuth = getAuth(getApps().length ? getApp() : initializeApp({ projectId: PROJECT_ID }));

const OAB_STANDARD_DISCIPLINES = [
  'Ética Profissional',
  'Direito Constitucional',
  'Direito Civil',
  'Processo Civil',
  'Direito Penal',
  'Processo Penal',
  'Direito Administrativo',
  'Direito do Trabalho',
  'Processo do Trabalho',
  'Direito Tributário',
  'Direito Empresarial',
  'Direitos Humanos',
  'Direito Internacional',
  'Direito Ambiental',
  'Direito do Consumidor',
  'ECA',
  'Filosofia do Direito',
  'Direito Eleitoral',
  'Direito Previdenciário',
  'Direito Financeiro',
] as const;

function normalizeOabDiscipline(input: unknown): string {
  const raw = typeof input === 'string' ? input.trim() : '';
  if (!raw) return 'Direito Civil';
  const lower = raw.toLowerCase();
  const exact = OAB_STANDARD_DISCIPLINES.find((d) => d.toLowerCase() === lower);
  if (exact) return exact;
  if (lower.includes('ética') || lower.includes('etica') || lower.includes('estatuto')) return 'Ética Profissional';
  if (lower.includes('constituc')) return 'Direito Constitucional';
  if (lower.includes('processo civil') || lower.includes('processual civil') || lower.includes('cpc')) return 'Processo Civil';
  if (lower.includes('civil')) return 'Direito Civil';
  if (lower.includes('processo penal') || lower.includes('processual penal') || lower.includes('cpp')) return 'Processo Penal';
  if (lower.includes('penal')) return 'Direito Penal';
  if (lower.includes('administrat')) return 'Direito Administrativo';
  if (lower.includes('processo do trabalho') || lower.includes('processual do trabalho')) return 'Processo do Trabalho';
  if (lower.includes('trabalh')) return 'Direito do Trabalho';
  if (lower.includes('tribut')) return 'Direito Tributário';
  if (lower.includes('empresar') || lower.includes('comercial')) return 'Direito Empresarial';
  if (lower.includes('humanos')) return 'Direitos Humanos';
  if (lower.includes('internacional')) return 'Direito Internacional';
  if (lower.includes('ambiental')) return 'Direito Ambiental';
  if (lower.includes('consumidor') || lower.includes('cdc')) return 'Direito do Consumidor';
  if (lower.includes('eca') || lower.includes('criança') || lower.includes('adolescente')) return 'ECA';
  if (lower.includes('filosofia')) return 'Filosofia do Direito';
  if (lower.includes('eleitoral')) return 'Direito Eleitoral';
  if (lower.includes('previdenci')) return 'Direito Previdenciário';
  if (lower.includes('financeir')) return 'Direito Financeiro';
  return 'Direito Civil';
}

export default async function handler(req: ApiReq, res: ApiRes) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Método não permitido.' });
    return;
  }

  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autenticação obrigatória.' });
    return;
  }

  try {
    const user = await adminAuth.verifyIdToken(authHeader.slice(7).trim());
    if (user.email !== ADMIN_EMAIL || user.email_verified !== true) {
      res.status(403).json({ error: 'Acesso restrito ao Administrador Master.' });
      return;
    }
  } catch {
    res.status(401).json({ error: 'Sessão inválida ou expirada.' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    res.status(503).json({
      error: 'Configure GEMINI_API_KEY nas variáveis de ambiente da Vercel para importar PDFs com IA.',
    });
    return;
  }

  let body: Record<string, unknown> = {};
  try {
    body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}) as Record<string, unknown>;
  } catch {
    res.status(400).json({ error: 'Corpo JSON inválido.' });
    return;
  }

  const pdfBase64 = typeof body.pdfBase64 === 'string' ? body.pdfBase64 : '';
  const rawText = typeof body.rawText === 'string' ? body.rawText : '';
  const gabaritoText = typeof body.gabaritoText === 'string' ? body.gabaritoText.trim().slice(0, 12_000) : '';
  const requestedMax = Number(body.maxQuestions);
  const safeMax = Math.max(1, Math.min(80, requestedMax > 0 ? requestedMax : 60));
  const safeYear = Math.max(2000, Math.min(2035, Number(body.year) || 2025));
  const safeEdition = typeof body.examEdition === 'string' ? body.examEdition.trim().slice(0, 60) : '';
  const safeFileName = typeof body.fileName === 'string' ? body.fileName.trim().slice(0, 160) : 'prova-oab.pdf';
  const wantComments = body.generateComments !== false;

  const cleanBase64 = pdfBase64.replace(/^data:application\/pdf;base64,/i, '').replace(/\s+/g, '');
  const cleanText = rawText.trim().slice(0, 250_000);

  if (!cleanBase64 && cleanText.length < 30) {
    res.status(400).json({ error: 'Envie um arquivo PDF válido ou cole o texto das questões (mínimo 30 caracteres).' });
    return;
  }

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  if (cleanBase64) {
    const approxBytes = Math.floor((cleanBase64.length * 3) / 4);
    if (approxBytes > 3.5 * 1024 * 1024) {
      res.status(413).json({
        error: 'PDF escaneado acima de 3,5 MB na Vercel. Divida o PDF em partes menores ou use um PDF com texto selecionável.',
      });
      return;
    }
    const headerBuf = Buffer.from(cleanBase64.slice(0, 16), 'base64');
    if (!headerBuf.toString('ascii').startsWith('%PDF')) {
      res.status(400).json({ error: 'O arquivo enviado não possui cabeçalho PDF válido.' });
      return;
    }
    parts.push({ inlineData: { mimeType: 'application/pdf', data: cleanBase64 } });
  }

  const extractionPrompt = `Analise TODO o conteúdo ${cleanBase64 ? `do arquivo PDF "${safeFileName}"` : 'do texto jurídico abaixo'} e extraia TODAS as questões objetivas de múltipla escolha encontradas (até ${safeMax} neste lote, padrão OAB/FGV, 4 alternativas A, B, C e D), sem pular nenhuma questão válida.

INSTRUÇÕES OBRIGATÓRIAS:
1. Preserve o enunciado e as 4 alternativas (A, B, C, D) fielmente ao material original (se houver alternativa E em material misto, ignore apenas a E).
2. Classifique cada questão EXATAMENTE em uma das 20 disciplinas oficiais da OAB:
   ${OAB_STANDARD_DISCIPLINES.join(', ')}.
3. Identifique o gabarito correto (A, B, C ou D): priorize o gabarito fornecido/presente no documento; caso contrário, resolva juridicamente com base na legislação vigente.
4. ${wantComments ? 'Gere explicação jurídica objetiva e clara da resposta correta, análise breve das incorretas, fundamentação legal, artigo de lei principal e dica de memorização.' : 'Preencha explicação concisa, fundamentação legal e artigo aplicável.'}
5. NUNCA invente números de artigos ou súmulas inexistentes.
6. Metadados sugeridos: Edição="${safeEdition || 'identificar no material'}", Ano=${safeYear}.
${gabaritoText ? `\n--- GABARITO DE REFERÊNCIA ---\n${gabaritoText}\n` : ''}${cleanText ? `\n--- TEXTO DAS QUESTÕES ---\n${cleanText}` : ''}`;

  parts.push({ text: extractionPrompt });

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [{ role: 'user', parts }],
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'Você é um editor jurídico sênior especialista em Exame de Ordem da OAB (banca FGV). Extraia TODAS as questões de provas e PDFs jurídicos brasileiros em JSON estrito e didático, em português do Brasil, sem omitir questões.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            examTitle: { type: Type.STRING },
            examEdition: { type: Type.STRING },
            year: { type: Type.INTEGER },
            summary: { type: Type.STRING },
            gabaritoNotes: { type: Type.STRING },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  discipline: { type: Type.STRING },
                  subject: { type: Type.STRING },
                  board: { type: Type.STRING },
                  examNumber: { type: Type.STRING },
                  year: { type: Type.INTEGER },
                  difficulty: { type: Type.STRING },
                  statement: { type: Type.STRING },
                  optionA: { type: Type.STRING },
                  optionB: { type: Type.STRING },
                  optionC: { type: Type.STRING },
                  optionD: { type: Type.STRING },
                  correctOption: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  wrongAlternativesAnalysis: { type: Type.STRING },
                  legalBasis: { type: Type.STRING },
                  lawArticle: { type: Type.STRING },
                  jurisprudence: { type: Type.STRING },
                  memoryTip: { type: Type.STRING },
                  originReference: { type: Type.STRING },
                },
                required: [
                  'discipline',
                  'subject',
                  'statement',
                  'optionA',
                  'optionB',
                  'optionC',
                  'optionD',
                  'correctOption',
                  'explanation',
                  'legalBasis',
                  'lawArticle',
                ],
              },
            },
          },
          required: ['examTitle', 'questions'],
        },
      },
    });

    const rawJson = response.text?.trim() || '{}';
    const parsed = JSON.parse(rawJson) as {
      examTitle?: string;
      examEdition?: string;
      year?: number;
      summary?: string;
      gabaritoNotes?: string;
      questions?: Array<Record<string, unknown>>;
    };

    const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
    const sanitizedQuestions = rawQuestions
      .slice(0, safeMax)
      .map((q) => {
        const optA = String(q.optionA || '').trim().slice(0, 900);
        const optB = String(q.optionB || '').trim().slice(0, 900);
        const optC = String(q.optionC || '').trim().slice(0, 900);
        const optD = String(q.optionD || '').trim().slice(0, 900);
        const statement = String(q.statement || '').trim().slice(0, 3900);
        if (!statement || !optA || !optB || !optC || !optD) return null;

        const rawCorrect = String(q.correctOption || 'A').trim().toUpperCase().slice(0, 1);
        const correctOption: 'A' | 'B' | 'C' | 'D' =
          rawCorrect === 'A' || rawCorrect === 'B' || rawCorrect === 'C' || rawCorrect === 'D' ? rawCorrect : 'A';

        const rawDiff = String(q.difficulty || 'media').toLowerCase();
        const difficulty: 'facil' | 'media' | 'dificil' =
          rawDiff.includes('fac') || rawDiff.includes('fác')
            ? 'facil'
            : rawDiff.includes('dif')
            ? 'dificil'
            : 'media';

        const qYear = Number(q.year);
        const normalizedYear = Number.isFinite(qYear) && qYear >= 2000 && qYear <= 2035 ? Math.round(qYear) : safeYear;

        return {
          discipline: normalizeOabDiscipline(q.discipline),
          subject: (String(q.subject || 'Tema Geral OAB').trim() || 'Tema Geral OAB').slice(0, 140),
          board: (String(q.board || 'FGV').trim() || 'FGV').slice(0, 40),
          examNumber: String(q.examNumber || safeEdition || parsed.examEdition || 'Exame OAB').trim().slice(0, 40),
          year: normalizedYear,
          difficulty,
          statement,
          alternatives: [
            { letter: 'A' as const, text: optA },
            { letter: 'B' as const, text: optB },
            { letter: 'C' as const, text: optC },
            { letter: 'D' as const, text: optD },
          ],
          correctOption,
          explanation: (
            String(q.explanation || 'Comentário gerado a partir do PDF importado.').trim() ||
            'Comentário gerado a partir do PDF importado.'
          ).slice(0, 3900),
          wrongAlternativesAnalysis: String(q.wrongAlternativesAnalysis || '').trim().slice(0, 2900),
          legalBasis: (
            String(q.legalBasis || 'Legislação federal brasileira vigente.').trim() ||
            'Legislação federal brasileira vigente.'
          ).slice(0, 950),
          lawArticle: (
            String(q.lawArticle || 'Conforme legislação aplicável.').trim() ||
            'Conforme legislação aplicável.'
          ).slice(0, 290),
          jurisprudence: String(q.jurisprudence || '').trim().slice(0, 950),
          memoryTip: String(q.memoryTip || '').trim().slice(0, 750),
          originReference: String(q.originReference || `Importado de ${safeFileName}`).trim().slice(0, 190),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (sanitizedQuestions.length === 0) {
      res.status(422).json({
        error:
          'Não foram encontradas questões de múltipla escolha (A-D) legíveis neste PDF. Tente enviar um trecho menor ou colar o texto.',
      });
      return;
    }

    const detectedEdition = String(parsed.examEdition || safeEdition || 'Exame OAB').trim().slice(0, 60);
    const detectedTitle = String(
      parsed.examTitle || `Simulado — ${detectedEdition} (${safeFileName.replace(/\.pdf$/i, '')})`,
    )
      .trim()
      .slice(0, 180);

    res.status(200).json({
      examTitle: detectedTitle,
      examEdition: detectedEdition,
      year: Number(parsed.year) >= 2000 && Number(parsed.year) <= 2035 ? Number(parsed.year) : safeYear,
      summary: String(
        parsed.summary || `${sanitizedQuestions.length} questões extraídas e estruturadas automaticamente via IA.`,
      ).slice(0, 1900),
      gabaritoNotes: String(
        parsed.gabaritoNotes || sanitizedQuestions.map((q, i) => `Q${i + 1}: ${q.correctOption}`).join(' · '),
      ).slice(0, 3900),
      questions: sanitizedQuestions,
    });
  } catch (err) {
    console.error('Admin PDF import Vercel error:', err);
    res.status(502).json({
      error: 'Não foi possível processar o PDF com IA agora. Tente enviar um lote menor ou colar o texto.',
    });
  }
}
