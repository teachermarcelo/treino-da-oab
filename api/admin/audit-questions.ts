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

interface AuditQuestionInput {
  id: string;
  discipline: string;
  statement: string;
  alternatives: Array<{ letter: string; text: string }>;
  correctOption: 'A' | 'B' | 'C' | 'D';
  lawArticle?: string;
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

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      error:
        'GEMINI_API_KEY não configurada no servidor. Use o botão "Pacote para IA Muse / Externa" ao lado — ele gera lotes prontos para auditar 100% grátis em qualquer IA!',
    });
    return;
  }

  const body = (req.body || {}) as { questions?: AuditQuestionInput[] };
  const questions = Array.isArray(body.questions) ? body.questions.slice(0, 15) : [];
  if (questions.length === 0) {
    res.status(400).json({ error: 'Envie entre 1 e 15 questões por lote para auditoria.' });
    return;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const compact = questions.map((q) => ({
      id: q.id,
      disciplina: q.discipline,
      gabaritoAtual: q.correctOption,
      enunciado: q.statement.slice(0, 1800),
      alternativas: q.alternatives.map((a) => `${a.letter}) ${a.text.slice(0, 500)}`),
      artigoAtual: q.lawArticle || '',
    }));

    const prompt = `Você é um Auditor Jurídico Sênior especialista no Exame da OAB (banca FGV) e legislação brasileira vigente.
Analise RIGOROSAMENTE cada questão abaixo de forma independente.
Para cada questão:
1. Resolva a questão do zero conforme CF/88, EAOAB, Código de Ética, CC, CPC, CP, CPP, CLT, CTN, CDC, ECA, Lei 14.133/2021 e jurisprudência dominante do STF/STJ/TST.
2. Compare sua resposta com "gabaritoAtual".
3. Só marque isWrong=true se você tiver ALTA CERTEZA jurídica de que o gabaritoAtual está errado ou que a questão tem erro grave/lei revogada.
4. Retorne APENAS as questões onde isWrong=true (se todas estiverem corretas, retorne array vazio []).

Questões:
${JSON.stringify(compact)}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        temperature: 0.1,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            corrections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  correctOption: { type: Type.STRING, enum: ['A', 'B', 'C', 'D'] },
                  motivo: { type: Type.STRING },
                  lawArticle: { type: Type.STRING },
                  legalBasis: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                  shouldUnpublish: { type: Type.BOOLEAN },
                },
                required: ['id', 'correctOption', 'motivo', 'lawArticle', 'explanation'],
              },
            },
          },
          required: ['corrections'],
        },
      },
    });

    const rawText = response.text || '{"corrections":[]}';
    const parsed = JSON.parse(rawText) as {
      corrections?: Array<{
        id: string;
        correctOption: 'A' | 'B' | 'C' | 'D';
        motivo: string;
        lawArticle: string;
        legalBasis?: string;
        explanation: string;
        shouldUnpublish?: boolean;
      }>;
    };

    const validIds = new Set(questions.map((q) => q.id));
    const corrections = (parsed.corrections || [])
      .filter((c) => c && validIds.has(c.id))
      .map((c) => ({
        id: c.id,
        correctOption: c.correctOption,
        motivo: (c.motivo || '').slice(0, 500),
        lawArticle: (c.lawArticle || '').slice(0, 140),
        legalBasis: (c.legalBasis || 'Legislação Federal / OAB').slice(0, 160),
        explanation: (c.explanation || '').slice(0, 3500),
        published: c.shouldUnpublish ? false : true,
      }));

    res.status(200).json({ checked: questions.length, corrections });
  } catch (err: unknown) {
    console.error('Admin audit-questions error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Falha na auditoria por IA. Tente o modo Pacote IA Muse.',
    });
  }
}
